// 인스타그램 인플루언서 발굴 · 발송 (Cloudflare Worker · Node 공용, 외부 패키지 없음)
// - 링크/핸들 → 실제 계정 정보: 공개 링크 미리보기(og 메타)로 계정명·팔로워·게시물 수, 게시물 좋아요·댓글 수·캡션
// - 검색어 → 실제 인스타그램 링크: 인스타그램 해시태그 검색(Graph API) · 네이버 검색 API(블로그·웹문서) 중 설정된 것
// - 발송: 이메일(Brevo API) · 인스타그램 DM(Messenger Platform for Instagram, 이미 대화가 있는 계정만 — 인스타그램 정책)
import { get, meta, unent, BOT } from './rep.mjs';

const IG = 'https://www.instagram.com/';
const RESERVED = new Set(['p', 'reel', 'reels', 'tv', 'explore', 'stories', 'accounts', 'direct', 'about', 'developer', 'legal', 'web', 'api', 'graphql', 'tags', 'locations', 'popular']);
export const num = s => { const m = /([\d.,]+)\s*([KkMm만천]?)/.exec(String(s ?? '')); if (!m) return 0; return Math.round(parseFloat(m[1].replace(/,/g, '')) * ({ k: 1e3, K: 1e3, m: 1e6, M: 1e6, 만: 1e4, 천: 1e3 }[m[2]] || 1)); };

// 링크·핸들 판별: { kind: 'post', code, user? } | { kind: 'profile', user }
export function parseIg(raw) {
  const s = String(raw || '').trim();
  let m = /instagram\.com\/(?:([A-Za-z0-9._]+)\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i.exec(s);
  if (m) return { kind: 'post', code: m[3], user: m[1] && !RESERVED.has(m[1].toLowerCase()) ? m[1] : null, input: s };
  m = /instagram\.com\/([A-Za-z0-9._]+)/i.exec(s); if (m) return RESERVED.has(m[1].toLowerCase()) ? null : { kind: 'profile', user: m[1], input: s };
  m = /^@?([A-Za-z0-9._]{2,30})$/.exec(s); return m ? { kind: 'profile', user: m[1], input: s } : null;
}
async function page(url) {
  const html = await (await get(url, { headers: { 'User-Agent': BOT, 'Accept-Language': 'en-US,en;q=0.8' } })).text();
  return { title: meta(html, 'og:title'), desc: meta(html, 'og:description') || meta(html, 'description'), url: meta(html, 'og:url'), image: meta(html, 'og:image') };
}
async function post(code) {
  const p = await page(IG + 'p/' + code + '/');
  if (!p.desc && !p.title) throw new Error('게시물 공개 정보를 받지 못했습니다 (비공개·삭제된 게시물)');
  const user = (/instagram\.com\/([A-Za-z0-9._]+)\/(?:p|reel|tv)\//.exec(p.url) || [])[1] || (/(?:^|- )([A-Za-z0-9._]+) on [A-Z][a-z]+ \d/.exec(p.desc) || [])[1];
  const lm = /^([\d.,]+[KkMm]?)\s*likes?,\s*([\d.,]+[KkMm]?)\s*comments?/i.exec(p.desc);
  const date = (/ on ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(p.desc) || [])[1], cap = (/\d{4}:\s*["“]?([\s\S]*?)["”]?\.?\s*$/.exec(p.desc) || [])[1] || '';
  return { user, url: p.url || IG + 'p/' + code + '/', likes: lm ? num(lm[1]) : null, comments: lm ? num(lm[2]) : null, cap: cap.replace(/\s+/g, ' ').slice(0, 200), at: date ? new Date(date + ' 12:00 UTC').toISOString().slice(0, 10) : '' };
}
async function profile(user) {
  const p = await page(IG + user + '/');
  if (!p.title) throw new Error('@' + user + ' 계정 정보를 받지 못했습니다 (없는 계정이거나 제한된 계정)');
  const m = /([\d.,]+[KkMm]?)\s*Followers,\s*([\d.,]+[KkMm]?)\s*Following,\s*([\d.,]+[KkMm]?)\s*Posts/i.exec(p.desc);
  return { username: user, name: (/^(.*?)\s*\(@/.exec(unent(p.title)) || [])[1] || '', followers: m ? num(m[1]) : 0, follows: m ? num(m[2]) : 0, mediaCount: m ? num(m[3]) : 0, avatar: p.image || '', url: IG + user + '/' };
}

// ---------- Meta Graph API (인스타그램 비즈니스 계정 · Facebook 로그인 방식) ----------
export const naverOn = env => !!(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET);
const NO_SOURCE = '후보를 찾을 출처가 없습니다 — 관리 › API 연동 › 네이버 검색 API를 연결하세요 (무료, 5분)';
function naverErr(j, st) { const c = j.errorCode; return c === '024' ? '네이버 개발자센터 앱에 「검색」 API가 추가되지 않았습니다' : c === '010' || c === '012' ? '네이버 검색 하루 호출 한도를 넘었습니다' : st === 401 ? 'Client ID 또는 Client Secret이 올바르지 않습니다' : (j.errorMessage || ('HTTP ' + st)); }
export async function naverVerify(id, secret) {
  id = String(id || '').trim(); secret = String(secret || '').trim();
  if (!/^[A-Za-z0-9_-]{10,40}$/.test(id) || !/^[A-Za-z0-9_-]{6,40}$/.test(secret)) return { ok: false, error: 'Client ID·Client Secret 형식이 올바르지 않습니다 (복사할 때 앞뒤가 잘렸는지 확인하세요)' };
  try { const r = await fetch('https://openapi.naver.com/v1/search/blog.json?display=1&query=' + encodeURIComponent('인스타그램 인플루언서'), { headers: { 'X-Naver-Client-Id': id, 'X-Naver-Client-Secret': secret } }), j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: naverErr(j, r.status) };
    return { ok: true, total: j.total || 0 }; } catch (e) { return { ok: false, error: e.message }; }
}
export const metaOn = env => !!(env.META_ACCESS_TOKEN && env.IG_USER_ID);
const GV = env => env.META_API_VERSION || 'v24.0';
function metaErr(e = {}) {
  const m = e.error_user_msg || e.message || 'Meta API 오류';
  if (e.code === 190) return '토큰이 만료되었거나 잘못되었습니다 — META_ACCESS_TOKEN을 다시 발급해 넣으세요 (' + m + ')';
  if (e.code === 4 || e.code === 17 || e.code === 32 || e.code === 613) return 'Meta API 호출 한도를 넘었습니다. 잠시 후 다시 시도하세요';
  if (/hashtag/i.test(m) && /30|limit|maximum/i.test(m)) return '해시태그 검색 한도(7일 30개)를 넘었습니다 — 이미 쓴 해시태그로 다시 찾거나 며칠 뒤 시도하세요';
  if (/requires instagram_basic/i.test(m)) return '토큰에 instagram_basic 권한이 빠져 있습니다 — 토큰을 다시 만들 때 필요한 권한 6개를 모두 선택하세요 (관리 › API 연동 › 설정 방법)';
  if (e.code === 10 && /oEmbed/i.test(m)) return 'Meta 앱 검수 필요 — 「Meta oEmbed Read」 기능이 승인되지 않아 게시물 작성자를 확인할 수 없습니다';
  if (e.code === 10 && /does not have permission/i.test(m)) return '토큰 권한 부족 — 계정 조회(Business Discovery)에는 instagram_manage_insights 와 ads_read 권한이 포함된 토큰이 필요합니다';
  if (e.code === 10 || e.code === 200 || e.code === 100 && /permission/i.test(m)) return '권한이 부족합니다 (instagram_basic · Instagram Public Content Access 필요): ' + m;
  return m;
}
async function graph(path, env) {
  const r = await fetch(`https://graph.facebook.com/${GV(env)}/${path}`, { headers: { Authorization: 'Bearer ' + env.META_ACCESS_TOKEN } }), j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error(metaErr(j.error)), { meta: j.error || {} });
  return j;
}
// 다른 비즈니스·크리에이터 계정의 공식 프로필·최근 게시물 (개인 계정은 조회 불가 → 공개 프로필로 대체)
export async function bizDiscovery(user, env) {
  const f = `business_discovery.username(${user}){username,name,biography,followers_count,follows_count,media_count,profile_picture_url,media.limit(12){like_count,comments_count,timestamp,permalink,caption}}`;
  const bd = (await graph(`${env.IG_USER_ID}?fields=${encodeURIComponent(f)}`, env)).business_discovery, media = (bd.media && bd.media.data) || [], fl = bd.followers_count || 0;
  const recent = media.map(x => ({ url: x.permalink, likes: x.like_count ?? null, comments: x.comments_count ?? null, cap: String(x.caption || '').replace(/\s+/g, ' ').slice(0, 200), at: String(x.timestamp || '').slice(0, 10) }));
  const sp = recent.filter(p => p.likes != null), eng = sp.length ? sp.reduce((a, p) => a + p.likes + (p.comments || 0), 0) / sp.length : 0;
  return { username: bd.username, name: bd.name || '', bio: String(bd.biography || '').slice(0, 300), email: (String(bd.biography || '').match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0], followers: fl, follows: bd.follows_count || 0, mediaCount: bd.media_count || 0, avatar: bd.profile_picture_url || '', url: IG + bd.username + '/', er: fl && sp.length ? eng / fl : 0, recent, official: true };
}
// 게시물 작성자(공식 oEmbed). 앱 토큰(앱ID|클라이언트 토큰)이 있으면 그것을, 없으면 META_ACCESS_TOKEN을 쓴다
export async function oembedAuthor(url, env) {
  const tok = env.META_OEMBED_TOKEN || env.META_ACCESS_TOKEN;
  const r = await fetch(`https://graph.facebook.com/${GV(env)}/instagram_oembed?url=${encodeURIComponent(url)}&omitscript=true&access_token=${encodeURIComponent(tok)}`), j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error('작성자 확인(oEmbed) 실패: ' + metaErr(j.error)), { meta: j.error || {} });
  const u = j.author_name || (/instagram\.com\/([A-Za-z0-9._]+)/.exec(j.author_url || '') || [])[1];
  if (!u) throw new Error('oEmbed가 작성자를 알려 주지 않았습니다');
  return u;
}
async function hashtagTop(tag, env, ids) {
  let id = ids[tag];
  if (!id) { const j = await graph(`ig_hashtag_search?user_id=${env.IG_USER_ID}&q=${encodeURIComponent(tag)}`, env); id = j.data && j.data[0] && j.data[0].id; if (!id) throw new Error('해시태그를 찾지 못했습니다'); ids[tag] = id; }
  return (await graph(`${id}/top_media?user_id=${env.IG_USER_ID}&limit=50&fields=permalink,like_count,comments_count,timestamp,caption`, env)).data || [];
}
// 관리 화면에서 넣은 토큰 확인: IG_USER_ID가 없으면 토큰이 볼 수 있는 페이지에 연결된 인스타 비즈니스 계정을 찾는다
export const META_SCOPES = ['instagram_basic', 'instagram_manage_insights', 'pages_show_list', 'pages_read_engagement', 'business_management', 'ads_read'], META_SCOPES_HARD = ['instagram_basic', 'pages_show_list', 'pages_read_engagement'];
export async function metaVerify(token, igUserId, env = {}) {
  token = String(token || '').trim(); igUserId = String(igUserId || '').trim();
  if (!/^[A-Za-z0-9_\-.|]{40,}$/.test(token)) return { ok: false, error: '토큰 형식이 올바르지 않습니다 (복사할 때 앞뒤가 잘렸는지 확인하세요)' };
  if (igUserId && !/^\d{5,25}$/.test(igUserId)) return { ok: false, error: '인스타그램 계정 ID는 숫자입니다' };
  const e2 = { ...env, META_ACCESS_TOKEN: token, IG_USER_ID: igUserId };
  // 토큰에 든 권한 확인: 필수가 빠지면 저장하지 않고, 계정 조회용 권한이 빠지면 경고
  let missing = [];
  try { const d = await (await fetch(`https://graph.facebook.com/${GV(env)}/debug_token?input_token=${encodeURIComponent(token)}&access_token=${encodeURIComponent(token)}`)).json(), sc = (d.data && d.data.scopes) || null;
    if (sc) { missing = META_SCOPES.filter(x => !sc.includes(x));
      const hard = missing.filter(x => META_SCOPES_HARD.includes(x));
      if (hard.length) return { ok: false, error: '토큰에 필요한 권한이 빠져 있습니다: ' + missing.join(', ') + ' — 시스템 사용자 토큰을 다시 만들 때 ' + META_SCOPES.join(' · ') + ' 를 모두 선택하세요' }; } } catch { }
  if (!igUserId) {
    try { const j = await graph('me/accounts?fields=name,instagram_business_account{id,username}&limit=50', e2);
      const hit = (j.data || []).find(p => p.instagram_business_account);
      if (!hit) return { ok: false, error: '이 토큰으로 볼 수 있는 페이지에 연결된 인스타그램 비즈니스 계정이 없습니다. 인스타그램 계정 ID를 직접 넣어 주세요.' };
      e2.IG_USER_ID = hit.instagram_business_account.id; }
    catch (e) { return { ok: false, error: e.message }; }
  }
  const r = await metaCheck(e2); return r.ok ? { ...r, igUserId: e2.IG_USER_ID, missing } : r;
}
export async function metaCheck(env) {
  if (!metaOn(env)) return { ok: false, error: '서버 비밀값 META_ACCESS_TOKEN · IG_USER_ID가 없습니다' };
  try { const j = await graph(`${env.IG_USER_ID}?fields=username,name,followers_count,media_count,media.limit(1){permalink}`, env), out = { ok: true, username: j.username, name: j.name || '', followers: j.followers_count || 0, mediaCount: j.media_count || 0, version: GV(env) };
    const pl = j.media && j.media.data && j.media.data[0] && j.media.data[0].permalink;
    if (pl) { try { out.oembed = (await oembedAuthor(pl, env)) ? 'ok' : 'no'; } catch (e) { out.oembed = e.message; } } else out.oembed = '확인할 게시물이 없음';
    try { await bizDiscovery(j.username, env); out.bd = 'ok'; } catch (e) { out.bd = e.message; }
    return out; }
  catch (e) { return { ok: false, error: e.message }; }
}

// 링크·핸들 목록 → 계정별 실제 정보 (Worker 하위 요청 한도 때문에 최대 12개)
export async function igResolve(list, source = '링크', cap = 12, env = {}) {
  const items = [], seen = new Set();
  for (const x of (list || []).map(parseIg).filter(Boolean)) { const k = x.kind + ':' + (x.code || x.user).toLowerCase(); if (!seen.has(k)) { seen.add(k); items.push(x); } }
  const errors = [], byUser = new Map(), add = (u, p, src) => { const k = u.toLowerCase(), e = byUser.get(k) || { user: u, posts: [], src }; if (p) e.posts.push(p); byUser.set(k, e); };
  const postOf = async x => { if (metaOn(env)) { const url = IG + 'p/' + x.code + '/'; try { return { user: x.user || await oembedAuthor(url, env), url, likes: null, comments: null, cap: '', at: '' }; } catch (e) { if (x.user) return { user: x.user, url, likes: null, comments: null, cap: '', at: '' }; try { return await post(x.code); } catch { throw e; } } } return post(x.code); };
  const posts = await Promise.all(items.filter(x => x.kind === 'post').slice(0, cap).map(x => postOf(x).then(p => ({ p, x }), e => { errors.push({ input: x.input, error: e.message }); return null; })));
  for (const r of posts) if (r) r.p.user ? add(r.p.user, r.p, source) : errors.push({ input: r.x.input, error: '게시물 작성자를 확인하지 못했습니다' });
  for (const x of items) if (x.kind === 'profile') add(x.user, null, source);
  const rows = await Promise.all([...byUser.values()].slice(0, cap).map(async u => {
    const recent = u.posts.map(p => ({ url: p.url, likes: p.likes, comments: p.comments, cap: p.cap, at: p.at }));
    try {
      let bdErr = null;
      if (metaOn(env)) { const bd = await bizDiscovery(u.user, env).catch(e => { bdErr = e; return null; }); if (bd) return { ...bd, recent: recent.concat(bd.recent.filter(p => !recent.some(q => q.url === p.url))).slice(0, 12), source: u.src }; }
      if (bdErr) throw bdErr.meta && bdErr.meta.code === 110 ? new Error('비즈니스·크리에이터 계정이 아니거나 없는 계정') : bdErr; // Meta 연동 중에는 막힌 공개 프로필 조회로 넘어가지 않음
      const pr = await profile(u.user), sp = u.posts.filter(p => p.likes != null), eng = sp.length ? sp.reduce((s, p) => s + p.likes + p.comments, 0) / sp.length : 0;
      return { ...pr, er: pr.followers && sp.length ? eng / pr.followers : 0, recent, source: u.src };
    } catch (e) { return { username: u.user, url: IG + u.user + '/', error: e.message, recent, source: u.src }; }
  }));
  return { rows, errors };
}

const IG_LINK = /https?:\/\/(?:www\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:(?:p|reel|tv)\/[A-Za-z0-9_-]+|[A-Za-z0-9._]+)\/?/gi;
// 검색어 → 실제 인스타그램 링크 → 계정 정보
export async function igDiscover(q, env) {
  q = String(q || '').trim(); if (!q) throw new Error('검색어를 입력하세요');
  const found = [], used = [], notes = [], tag = q.replace(/^#/, '').replace(/\s+/g, '');
  if (env.META_ACCESS_TOKEN && env.IG_USER_ID) {
    try {
      const v = env.META_API_VERSION || 'v21.0', H = { Authorization: 'Bearer ' + env.META_ACCESS_TOKEN };
      const j1 = await (await fetch(`https://graph.facebook.com/${v}/ig_hashtag_search?user_id=${env.IG_USER_ID}&q=${encodeURIComponent(tag)}`, { headers: H })).json();
      if (!j1.data || !j1.data[0]) throw new Error((j1.error && j1.error.message) || '해시태그 없음');
      for (const edge of ['top_media', 'recent_media']) {
        const j2 = await (await fetch(`https://graph.facebook.com/${v}/${j1.data[0].id}/${edge}?user_id=${env.IG_USER_ID}&limit=25&fields=permalink`, { headers: H })).json();
        (j2.data || []).forEach(x => x.permalink && found.push(x.permalink));
      }
      used.push('인스타그램 해시태그 #' + tag);
    } catch (e) { notes.push('인스타그램 해시태그 검색 실패: ' + e.message); }
  }
  if (env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET) {
    const H = { 'X-Naver-Client-Id': env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': env.NAVER_CLIENT_SECRET };
    for (const [api, query] of [['webkr', q + ' 인스타그램'], ['blog', q + ' 인스타그램'], ['webkr', q + ' instagram']]) {
      try {
        const r = await fetch(`https://openapi.naver.com/v1/search/${api}.json?display=100&query=${encodeURIComponent(query)}`, { headers: H }), j = await r.json();
        if (!r.ok) throw new Error(j.errorCode === '024' ? '네이버 개발자센터 앱에 「검색」 API가 추가되지 않았습니다' : (j.errorMessage || r.status));
        for (const it of j.items || []) for (const s of [it.link, it.description, it.title]) (String(s || '').replace(/<[^>]+>/g, '').match(IG_LINK) || []).forEach(l => found.push(l));
        if (!used.includes('네이버 검색')) used.push('네이버 검색');
      } catch (e) { notes.push('네이버 검색 실패: ' + e.message); break; }
    }
  }
  if (!used.length) return { rows: [], errors: [], used, notes, need: true };
  // 게시물 링크 우선(작성자=실제 활동 계정), 중복 제거 후 최대 12개
  const uniq = [...new Set(found.map(l => l.replace(/[?#].*$/, '').replace(/\/?$/, '/')))].filter(l => parseIg(l));
  const pick = uniq.filter(l => /\/(p|reel|tv)\//.test(l)).concat(uniq.filter(l => !/\/(p|reel|tv)\//.test(l))).slice(0, 12);
  const out = await igResolve(pick, used.join(' · '));
  return { ...out, used, notes, total: uniq.length };
}

// 발송: channel 'email' | 'dm'
// ---------- 이메일 발송 ----------
// ① Brevo API (BREVO_API_KEY + MAIL_FROM)  ② 없으면 메일 사이트와 같은 Gmail 중계 Worker(weplatform-mail-relay)로 SMTP 발송
//    (GMAIL_USER + GMAIL_APP_PASSWORD + MAIL_RELAY_SECRET, 중계는 서비스 바인딩 RELAY 또는 MAIL_RELAY_URL)
const EMAIL_RE = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;
export const mailVia = env => env.BREVO_API_KEY && env.MAIL_FROM ? 'brevo'
  : env.GMAIL_USER && env.GMAIL_APP_PASSWORD && env.MAIL_RELAY_SECRET && (env.RELAY || env.MAIL_RELAY_URL) ? 'gmail' : '';
const b64 = s => { const u = typeof s === 'string' ? new TextEncoder().encode(s) : s; let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(bin); };
// 헤더용 RFC 2047 인코딩 — 한 조각(encoded-word)이 75자를 넘지 않게 글자 단위로 나눈다
const encWord = s => { s = String(s).replace(/[\r\n]+/g, ' '); if (/^[\x20-\x7e]*$/.test(s)) return s;
  const out = []; let cur = '', n = 0; for (const ch of s) { const k = new TextEncoder().encode(ch).length; if (n + k > 42) { out.push(cur); cur = ''; n = 0; } cur += ch; n += k; } if (cur) out.push(cur);
  return out.map(p => '=?UTF-8?B?' + b64(p) + '?=').join('\r\n '); };
export function buildMime({ from, fromName, to, replyTo, subject, text }) {
  const dom = from.split('@')[1] || 'localhost';
  const body = b64(String(text).replace(/\r?\n/g, '\r\n')).replace(/.{1,76}/g, '$&\r\n');
  return [`From: ${encWord(fromName)} <${from}>`, `To: <${to}>`, ...(replyTo ? [`Reply-To: <${replyTo}>`] : []), `Subject: ${encWord(subject)}`,
    `Date: ${new Date().toUTCString()}`, `Message-ID: <${crypto.randomUUID()}@${dom}>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body].join('\r\n');
}
async function sendMail(env, to, subject, text) {
  const via = mailVia(env), name = env.MAIL_FROM_NAME || '위플랫폼', reply = (env.MAIL_REPLY_TO || '').trim();
  if (!via) throw new Error('메일 발송이 연결되지 않았습니다 — studio/worker 폴더에서 connect-mail.ps1 을 실행하세요 (Gmail 중계) 또는 BREVO_API_KEY · MAIL_FROM 설정');
  if (via === 'brevo') {
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender: { email: env.MAIL_FROM, name }, to: [{ email: to }], subject, textContent: text, ...(reply ? { replyTo: { email: reply } } : {}) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error('메일 발송 실패(Brevo): ' + (j.message || r.status));
    return { via, id: j.messageId || '' };
  }
  const user = String(env.GMAIL_USER).trim(), raw = buildMime({ from: user, fromName: name, to, replyTo: reply && reply !== user ? reply : '', subject, text });
  const init = { method: 'POST', body: raw, headers: { Authorization: 'Bearer ' + String(env.MAIL_RELAY_SECRET).trim(), 'Content-Type': 'application/octet-stream',
    'X-Smtp-Host': 'smtp.gmail.com', 'X-Smtp-Port': '465', 'X-Smtp-User': b64(user), 'X-Smtp-Pass': b64(String(env.GMAIL_APP_PASSWORD).replace(/\s+/g, '')), 'X-Mail-From': user, 'X-Rcpt-To': to } };
  let r; try { r = env.RELAY ? await env.RELAY.fetch('https://relay/send', init) : await fetch(String(env.MAIL_RELAY_URL).trim().replace(/\/+$/, '') + '/send', init); }
  catch (e) { throw new Error('메일 중계 서버에 연결하지 못했습니다: ' + e.message); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error('메일 발송 실패(Gmail): ' + (r.status === 401 ? '중계 비밀값이 맞지 않습니다 — connect-mail.ps1 을 다시 실행하세요' : /auth|535|534/i.test((j.stage || '') + ' ' + (j.code || '') + ' ' + (j.error || '')) ? 'Gmail 로그인 실패 — 앱 비밀번호를 확인하세요 (' + (j.error || r.status) + ')' : (j.error || r.status)));
  return { via, id: '' };
}

export async function igSend(b, env) {
  const text = String(b.text || '').trim(); if (!text) throw new Error('보낼 내용이 없습니다');
  if (b.channel === 'email') {
    const to = String(b.email || '').trim();
    if (!EMAIL_RE.test(to)) throw new Error('이메일 주소가 올바르지 않습니다');
    const subject = String(b.subject || '협업 제안드립니다').replace(/[\r\n]+/g, ' ').slice(0, 200);
    const r = await sendMail(env, to, subject, text);
    return { ok: true, channel: 'email', via: r.via, id: r.id };
  }
  if (b.channel === 'dm') {
    const token = env.META_PAGE_TOKEN, pg = env.FB_PAGE_ID, v = env.META_API_VERSION || 'v21.0', user = String(b.username || '').replace(/^@/, '').toLowerCase();
    if (!token || !pg) throw new Error('인스타그램 DM 연동 값이 없습니다 (서버 비밀값 META_PAGE_TOKEN · FB_PAGE_ID, 권한 instagram_manage_messages)');
    let next = `https://graph.facebook.com/${v}/${pg}/conversations?platform=instagram&fields=participants&limit=100&access_token=${encodeURIComponent(token)}`, igsid = null;
    for (let i = 0; i < 5 && next && !igsid; i++) {
      const j = await (await fetch(next)).json(); if (j.error) throw new Error('대화 목록 조회 실패: ' + j.error.message);
      for (const c of j.data || []) { const p = ((c.participants && c.participants.data) || []).find(x => String(x.username || '').toLowerCase() === user); if (p) { igsid = p.id; break; } }
      next = j.paging && j.paging.next;
    }
    if (!igsid) throw new Error('@' + user + '와 주고받은 대화가 없어 API로 먼저 보낼 수 없습니다. 인스타그램 정책상 API DM은 상대가 먼저 메시지를 보낸 계정에만 24시간 안에 가능합니다 → 「DM 창 열기」로 보내세요.');
    const r = await fetch(`https://graph.facebook.com/${v}/${pg}/messages?access_token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient: { id: igsid }, message: { text: text.slice(0, 1000) } }) });
    const j = await r.json().catch(() => ({})); if (!r.ok || j.error) throw new Error('DM 발송 실패: ' + ((j.error && j.error.message) || r.status) + ' (마지막 메시지 후 24시간이 지났을 수 있습니다)');
    return { ok: true, channel: 'dm', id: j.message_id || '' };
  }
  throw new Error('알 수 없는 발송 방식');
}
export const igCaps = env => ({ igmeta: metaOn(env), igdm: !!(env.META_PAGE_TOKEN && env.FB_PAGE_ID), mail: !!mailVia(env), mailVia: mailVia(env), naversearch: !!(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET), igpublic: true });

// ---------- 주제 카테고리별 인스타그램 인플루언서 ----------
// 후보 모으기: ① 인스타그램 해시태그 인기 게시물(Meta Graph API, 주 출처) ② 네이버 검색(선택, 업종 인플루언서 소개 글 속 계정)
// → 계정 확인: 비즈니스·크리에이터 계정은 Business Discovery(공식), 그 외는 공개 프로필 → 팔로워순
// Worker 하위 요청 한도(50) 안에서 동작하도록 한 번에 확인할 양을 나누고, 남은 후보는 queue로 돌려준다.
const NOT_HANDLE = new Set(['gmail.com', 'naver.com', 'instagram', 'insta', 'naver', 'gmail', 'daum.net', 'hanmail.net', 'kakao.com']);
export async function igCategory(b, env) {
  const cat = String(b.cat || '').trim(), tags = (b.tags || []).map(t => String(t).replace(/^#/, '').replace(/\s+/g, '')).filter(Boolean).slice(0, 2), skip = new Set((b.skip || []).map(x => String(x).toLowerCase())), tagIds = { ...(b.tagIds || {}) };
  if (!cat) throw new Error('카테고리를 고르세요');
  const score = new Map(), used = [], notes = [], usedTags = []; let calls = 0;
  const bump = (k, w) => { k = k.replace(/[?#].*$/, ''); score.set(k, (score.get(k) || 0) + w); };
  if (metaOn(env)) for (const t of tags) {
    try { calls += tagIds[t] ? 1 : 2; const data = await hashtagTop(t, env, tagIds); usedTags.push(t);
      data.forEach(x => { const w = Math.log10((x.like_count || 0) + (x.comments_count || 0) + 1), p = x.permalink && parseIg(x.permalink); if (p && p.kind === 'post') bump(IG + 'p/' + p.code + '/', 2 + w);
        for (const mm of String(x.caption || '').matchAll(/(?:^|[^\w.@])@([A-Za-z0-9._]{3,30})/g)) { const u = mm[1].replace(/\.+$/, ''); if (!NOT_HANDLE.has(u.toLowerCase()) && !/^\d+$/.test(u)) bump('@' + u, 1.5 + w); } });
      used.push('#' + t + ' 인기 게시물'); }
    catch (e) { notes.push('#' + t + ': ' + e.message); if (e.meta && e.meta.code === 190) break; }
  }
  let np = Math.max(0, +b.np || 0);
  if (naverOn(env) && b.naver !== false) {
    const H = { 'X-Naver-Client-Id': env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': env.NAVER_CLIENT_SECRET }, cn = cat.replace(/[·・/]/g, ' ');
    const harvest = txt => { txt = String(txt || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ');
      (txt.match(IG_LINK) || []).forEach(l => { const p = parseIg(l); if (p) bump(p.kind === 'post' ? IG + 'p/' + p.code + '/' : '@' + p.user, 2); });
      const hit = u => { u = u.replace(/\.+$/, ''); if (u.length >= 3 && !NOT_HANDLE.has(u.toLowerCase()) && !/^\d+$/.test(u) && /[a-z]/i.test(u)) bump('@' + u, 1); };
      for (const m of txt.matchAll(/(?:^|[^\w.@])@([A-Za-z0-9._]{3,30})/g)) hit(m[1]);
      for (const m of txt.matchAll(/(?:인스타그램|인스타|instagram|insta)\s*(?:아이디|계정|id)?\s*[:：]\s*@?([A-Za-z0-9._]{3,30})/gi)) hit(m[1]); };
    // 검색어 목록(카테고리 이름 + 해시태그)을 돌아가며, 한 바퀴 돌면 다음 100건으로
    const Q = [[ 'blog', cn + ' 인플루언서 인스타그램' ], [ 'blog', cn + ' 인스타 인플루언서 추천' ], [ 'webkr', cn + ' 인플루언서 인스타그램 팔로워' ]]
      .concat((b.ntags || []).slice(0, 12).map(t => [ 'blog', String(t).replace(/^#/, '') + ' 인스타그램 인플루언서' ]));
    for (let k = 0; k < 3; k++, np++) {
      const [api, query] = Q[np % Q.length], start = 1 + 100 * Math.floor(np / Q.length);
      if (start > 1000) { np = 0; break; }
      try { calls++; const r = await fetch(`https://openapi.naver.com/v1/search/${api}.json?display=100&start=${start}&query=${encodeURIComponent(query)}`, { headers: H }), j = await r.json();
        if (!r.ok) throw new Error(naverErr(j, r.status));
        (j.items || []).forEach(it => harvest((it.link || '') + ' ' + (it.title || '') + ' ' + (it.description || ''))); if (!used.includes('네이버 검색')) used.push('네이버 검색'); }
      catch (e) { notes.push('네이버 검색 실패: ' + e.message); break; }
    }
  }
  const prior = (b.queue || []).filter(k => !skip.has(String(k).toLowerCase()));
  const fresh = [...score.entries()].sort((a, c) => c[1] - a[1]).map(e => e[0]).filter(k => !skip.has(k.toLowerCase()) && !prior.includes(k));
  const queue = prior.concat(fresh);
  if (!queue.length) { if (b.oeOff && metaOn(env) && !naverOn(env)) notes.push(NO_SOURCE); return { rows: [], queue: [], checked: [], used, notes, usedTags, tagIds, np, need: !metaOn(env) && !used.length, meta: metaOn(env), oeOff: !!b.oeOff }; }
  // 이번에 확인할 몫: 게시물 2건(작성자 확인 + 프로필), @계정 1건
  let oeOff = false; const firstPost = metaOn(env) && queue.find(k => !k.startsWith('@'));
  if (firstPost) { calls++; try { await oembedAuthor(firstPost, env); } catch (e) { if (e.meta && e.meta.code === 10) { oeOff = true; notes.push(e.message.replace('작성자 확인(oEmbed) 실패: ', '') + (naverOn(env) ? ' → 승인 전까지는 네이버 검색으로 찾은 @계정을 확인합니다' : ' → ' + NO_SOURCE)); } } }
  const take = [], rest = []; let cost = 0; const budget = Math.max(10, 44 - calls);
  for (const k of queue) { if (oeOff && !k.startsWith('@')) { rest.push(k); continue; } const c = k.startsWith('@') ? 1 : 2; if (take.length < 24 && cost + c <= budget) { take.push(k); cost += c; } else rest.push(k); }
  const out = await igResolve(take, used.length ? used.join(' · ') : '이전 후보', 24, env);
  const rows = out.rows.filter(r => !r.error).sort((a, c) => (c.followers || 0) - (a.followers || 0));
  const why = [...new Set(out.rows.filter(r => r.error).map(r => r.error).concat(out.errors.map(e => e.error)))];
  if (!rows.length && why.length) notes.push('계정 ' + take.length + '개를 확인했지만 실패: ' + why.slice(0, 2).join(' / '));
  return { rows, np, oeOff, queue: rest.slice(0, 400), checked: take, failed: out.rows.filter(r => r.error).length + out.errors.length, used, notes, usedTags, tagIds, found: score.size, meta: metaOn(env) };
}
