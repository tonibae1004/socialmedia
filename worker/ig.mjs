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

// 링크·핸들 목록 → 계정별 실제 정보 (Worker 하위 요청 한도 때문에 최대 12개)
export async function igResolve(list, source = '링크', cap = 12) {
  const items = [], seen = new Set();
  for (const x of (list || []).map(parseIg).filter(Boolean)) { const k = x.kind + ':' + (x.code || x.user).toLowerCase(); if (!seen.has(k)) { seen.add(k); items.push(x); } }
  const errors = [], byUser = new Map(), add = (u, p, src) => { const k = u.toLowerCase(), e = byUser.get(k) || { user: u, posts: [], src }; if (p) e.posts.push(p); byUser.set(k, e); };
  const posts = await Promise.all(items.filter(x => x.kind === 'post').slice(0, cap).map(x => post(x.code).then(p => ({ p, x }), e => { errors.push({ input: x.input, error: e.message }); return null; })));
  for (const r of posts) if (r) r.p.user ? add(r.p.user, r.p, source) : errors.push({ input: r.x.input, error: '게시물 작성자를 확인하지 못했습니다' });
  for (const x of items) if (x.kind === 'profile') add(x.user, null, source);
  const rows = await Promise.all([...byUser.values()].slice(0, cap).map(async u => {
    const recent = u.posts.map(p => ({ url: p.url, likes: p.likes, comments: p.comments, cap: p.cap, at: p.at }));
    try {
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
export async function igSend(b, env) {
  const text = String(b.text || '').trim(); if (!text) throw new Error('보낼 내용이 없습니다');
  if (b.channel === 'email') {
    if (!env.BREVO_API_KEY || !env.MAIL_FROM) throw new Error('메일 발송 키가 없습니다 (서버 비밀값 BREVO_API_KEY · MAIL_FROM)');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email || '')) throw new Error('이메일 주소가 올바르지 않습니다');
    const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': env.BREVO_API_KEY, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ sender: { email: env.MAIL_FROM, name: env.MAIL_FROM_NAME || '위플랫폼' }, to: [{ email: b.email }], subject: String(b.subject || '협업 제안드립니다').slice(0, 200), textContent: text, ...(env.MAIL_REPLY_TO ? { replyTo: { email: env.MAIL_REPLY_TO } } : {}) }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error('메일 발송 실패: ' + (j.message || r.status));
    return { ok: true, channel: 'email', id: j.messageId || '' };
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
export const igCaps = env => ({ igdm: !!(env.META_PAGE_TOKEN && env.FB_PAGE_ID), mail: !!(env.BREVO_API_KEY && env.MAIL_FROM), naversearch: !!(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET), igpublic: true });

// ---------- 카테고리(업종)별 인스타그램 인플루언서 ----------
// 후보 모으기: 네이버 검색(「업종 인플루언서」 글 속 인스타그램 링크·@계정) + 인스타그램 해시태그 인기 게시물(Graph API)
// → 공개 프로필로 실제 팔로워 확인 → 최소 팔로워 이상만 팔로워순. 남은 후보는 queue로 돌려주고 「더 찾기」로 이어서 확인.
const NOT_HANDLE = new Set(['gmail.com', 'naver.com', 'instagram', 'insta', 'naver', 'gmail', 'daum.net', 'hanmail.net', 'kakao.com']);
export async function igCategory(b, env) {
  const cat = String(b.cat || '').trim(), tags = (b.tags || []).map(t => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 6), min = +b.min || 0, skip = new Set((b.skip || []).map(s => String(s).toLowerCase()));
  if (!cat) throw new Error('업종을 고르세요');
  const score = new Map(), used = [], notes = [], bump = (k, w) => { k = k.replace(/[?#].*$/, ''); score.set(k, (score.get(k) || 0) + w); };
  const harvest = (txt, w) => {
    txt = String(txt || '').replace(/<[^>]+>/g, ' ');
    (txt.match(IG_LINK) || []).forEach(l => { const p = parseIg(l); if (p) bump(p.kind === 'post' ? IG + 'p/' + p.code + '/' : '@' + p.user, w + 1); });
    for (const m of txt.matchAll(/(?:^|[^\w.@])@([A-Za-z0-9._]{3,30})/g)) { const u = m[1].replace(/\.+$/, ''); if (!NOT_HANDLE.has(u.toLowerCase()) && !/^\d+$/.test(u)) bump('@' + u, w); }
  };
  if (env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET) {
    const H = { 'X-Naver-Client-Id': env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': env.NAVER_CLIENT_SECRET };
    const qs = [['blog', cat + ' 인플루언서 인스타그램'], ['blog', cat + ' 인스타 인플루언서 추천'], ['webkr', cat + ' 인플루언서 인스타그램 팔로워'], ...tags.slice(0, 3).map(t => ['blog', t + ' 인스타그램 인플루언서'])];
    for (const [api, query] of qs) {
      try {
        const r = await fetch(`https://openapi.naver.com/v1/search/${api}.json?display=100&query=${encodeURIComponent(query)}`, { headers: H }), j = await r.json();
        if (!r.ok) throw new Error(j.errorCode === '024' ? '네이버 개발자센터 앱에 「검색」 API가 추가되지 않았습니다' : (j.errorMessage || r.status));
        for (const it of j.items || []) harvest((it.link || '') + ' ' + (it.title || '') + ' ' + (it.description || ''), 1);
        if (!used.includes('네이버 검색')) used.push('네이버 검색');
      } catch (e) { notes.push('네이버 검색 실패: ' + e.message); break; }
    }
  }
  if (env.META_ACCESS_TOKEN && env.IG_USER_ID && tags.length) {
    const v = env.META_API_VERSION || 'v21.0', H = { Authorization: 'Bearer ' + env.META_ACCESS_TOKEN };
    for (const t of tags.slice(0, 4)) {
      try {
        const j1 = await (await fetch(`https://graph.facebook.com/${v}/ig_hashtag_search?user_id=${env.IG_USER_ID}&q=${encodeURIComponent(t)}`, { headers: H })).json();
        if (!j1.data || !j1.data[0]) throw new Error((j1.error && j1.error.message) || '해시태그 없음');
        const j2 = await (await fetch(`https://graph.facebook.com/${v}/${j1.data[0].id}/top_media?user_id=${env.IG_USER_ID}&limit=50&fields=permalink,like_count`, { headers: H })).json();
        (j2.data || []).forEach(x => x.permalink && bump(x.permalink.replace(/[?#].*$/, ''), 2 + Math.log10((x.like_count || 0) + 1)));
        used.push('인기 게시물 #' + t);
      } catch (e) { notes.push('#' + t + ' 인기 게시물 조회 실패: ' + e.message); }
    }
  }
  const queue = [...(b.queue || []), ...[...score.entries()].sort((a, c) => c[1] - a[1]).map(e => e[0])].filter((k, i, a) => a.indexOf(k) === i && !skip.has(k.toLowerCase()));
  if (!used.length && !(b.queue || []).length) return { rows: [], queue: [], used, notes, need: true };
  // 하위 요청 한도: 프로필(@계정)은 1건, 게시물은 2건 → 이번에 확인할 몫만 꺼낸다
  const take = [], rest = []; let cost = 0;
  for (const k of queue) { const c = k.startsWith('@') ? 1 : 2; if (cost + c <= 24) { take.push(k); cost += c; } else rest.push(k); }
  const out = await igResolve(take, used.length ? used.join(' · ') : '후보 목록', 24);
  const rows = out.rows.filter(r => !r.error && (r.followers || 0) >= min).sort((a, c) => c.followers - a.followers);
  return { rows, queue: rest.slice(0, 400), checked: take, below: out.rows.filter(r => !r.error && (r.followers || 0) < min).length, failed: out.rows.filter(r => r.error).length + out.errors.length, used, notes, found: score.size };
}
