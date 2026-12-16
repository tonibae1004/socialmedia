// 멀티 SNS 인플루언서 발굴 (인스타그램 · 유튜브 · 틱톡 · X · 스레드) — Cloudflare Worker · Node 공용, 외부 패키지 없음
// - 링크 → 실제 계정: 각 SNS의 공식 API(키가 있을 때) 또는 공식 oEmbed · 공개 링크 미리보기
// - 검색어 → 실제 계정: 유튜브 Data API · X API · Threads API(키가 있을 때) + 네이버 검색 API(블로그·웹문서의 SNS 링크)
// 비공식 내부 API·로그인 우회는 쓰지 않는다. 공개적으로 받을 수 없는 값(틱톡·X·스레드 팔로워 등)은 비워 두고 출처를 밝힌다.
import { get, meta, unent, BOT } from './rep.mjs';
import { igResolve, igDiscover, num } from './ig.mjs';

export const PF = { instagram: '인스타그램', youtube: '유튜브', tiktok: '틱톡', x: 'X', threads: '스레드' };
const X_RESERVED = new Set(['home', 'search', 'i', 'intent', 'share', 'hashtag', 'explore', 'settings', 'login', 'signup', 'messages', 'notifications', 'tos', 'privacy', 'compose']);
const H = { 'User-Agent': BOT, 'Accept-Language': 'en-US,en;q=0.8' };
const jget = async (url, h = H) => { const r = await get(url, { headers: h }); const t = await r.text(); try { return JSON.parse(t); } catch { throw new Error('응답 형식 오류 (' + r.status + ')'); } };

// 링크 → { pf, kind: 'profile'|'post', user?, id?, input }
export function parseSns(raw) {
  const s = String(raw || '').trim().replace(/[)\]>"'.,]+$/, ''); let m;
  if ((m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i.exec(s))) return { pf: 'youtube', kind: 'post', id: m[1], input: s };
  if ((m = /youtube\.com\/(@[A-Za-z0-9._-]+|channel\/UC[A-Za-z0-9_-]{22}|c\/[^/?#]+|user\/[^/?#]+)/i.exec(s))) return { pf: 'youtube', kind: 'profile', user: decodeURIComponent(m[1]), input: s };
  if ((m = /tiktok\.com\/@([A-Za-z0-9._]+)(?:\/(?:video|photo)\/(\d+))?/i.exec(s))) return { pf: 'tiktok', kind: m[2] ? 'post' : 'profile', user: m[1], id: m[2], input: s };
  if ((m = /threads\.(?:net|com)\/@([A-Za-z0-9._]+)(?:\/post\/([A-Za-z0-9_-]+))?/i.exec(s))) return { pf: 'threads', kind: m[2] ? 'post' : 'profile', user: m[1], id: m[2], input: s };
  if ((m = /(?:^|\/\/|\.)(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/status\/(\d+))?/i.exec(s)) && !X_RESERVED.has(m[1].toLowerCase())) return { pf: 'x', kind: m[2] ? 'post' : 'profile', user: m[1], id: m[2], input: s };
  if (/instagram\.com/i.test(s) || /^@?[A-Za-z0-9._]{2,30}$/.test(s)) return { pf: 'instagram', input: s };
  return null;
}
export const profileUrl = (pf, u) => ({ instagram: 'https://www.instagram.com/' + u + '/', youtube: 'https://www.youtube.com/' + (/^(UC|channel\/)/.test(u) ? 'channel/' + u.replace(/^channel\//, '') : u.startsWith('@') ? u : '@' + u), tiktok: 'https://www.tiktok.com/@' + u, x: 'https://x.com/' + u, threads: 'https://www.threads.com/@' + u })[pf];
const sum = a => a.reduce((s, x) => s + x, 0);
const erOf = (recent, followers) => { const sp = recent.filter(p => p.likes != null); return followers && sp.length ? sum(sp.map(p => p.likes + (p.comments || 0))) / sp.length / followers : 0; };

// ---------- 유튜브 ----------
const YT = 'https://www.googleapis.com/youtube/v3/';
async function ytApiChannels(ids, env) { // 채널 ID → 구독자·영상 수
  if (!ids.length) return [];
  const j = await jget(`${YT}channels?part=snippet,statistics&maxResults=50&id=${ids.join(',')}&key=${env.YOUTUBE_API_KEY}`, {});
  if (j.error) throw new Error('유튜브 API: ' + j.error.message);
  return (j.items || []).map(c => ({ pf: 'youtube', username: c.snippet.customUrl || c.id, channelId: c.id, name: c.snippet.title, followers: +c.statistics.subscriberCount || 0, hidden: !!c.statistics.hiddenSubscriberCount, mediaCount: +c.statistics.videoCount || 0, avatar: ((c.snippet.thumbnails || {}).default || {}).url || '', url: 'https://www.youtube.com/' + (c.snippet.customUrl || 'channel/' + c.id) }));
}
async function ytApiVideos(ids, env) {
  if (!ids.length) return [];
  const j = await jget(`${YT}videos?part=snippet,statistics&maxResults=50&id=${ids.join(',')}&key=${env.YOUTUBE_API_KEY}`, {});
  if (j.error) throw new Error('유튜브 API: ' + j.error.message);
  return (j.items || []).map(v => ({ channelId: v.snippet.channelId, url: 'https://www.youtube.com/watch?v=' + v.id, views: +v.statistics.viewCount || 0, likes: v.statistics.likeCount != null ? +v.statistics.likeCount : null, comments: v.statistics.commentCount != null ? +v.statistics.commentCount : null, cap: v.snippet.title, at: v.snippet.publishedAt.slice(0, 10) }));
}
async function ytPage(user) { // 키 없을 때: 채널 공개 페이지에서 이름·구독자·영상 수
  const path = /^UC/.test(user) ? 'channel/' + user : user.startsWith('@') || /^(channel|c|user)\//.test(user) ? user : '@' + user;
  const html = await (await get('https://www.youtube.com/' + path, { headers: H })).text();
  const title = unent(meta(html, 'og:title')); if (!title) throw new Error('유튜브 채널 정보를 받지 못했습니다');
  const vanity = (/"vanityChannelUrl":"https?:\/\/www\.youtube\.com\/(@[^"]+)"/.exec(html) || [])[1], cid = (/"externalId":"(UC[A-Za-z0-9_-]{22})"/.exec(html) || [])[1];
  // 채널 자신의 머리글(핸들 바로 뒤)에서만 읽는다 — 페이지의 추천 채널 숫자를 잘못 읽지 않도록
  const W = { thousand: 1e3, million: 1e6, billion: 1e9 }, wnum = (n, w) => Math.round(parseFloat(n.replace(/,/g, '')) * (W[w] || 1));
  const h = vanity || (path.startsWith('@') ? path : ''), at = h ? html.indexOf('"content":"' + h + '"') : -1, seg = at >= 0 ? html.slice(at, at + 3000) : '';
  let subs = 0, vids = 0, m;
  if ((m = /"content":"([\d.,]+[KMB]?)\s+subscribers?"/.exec(seg))) subs = num(m[1].replace(/B$/, '000M'));
  if ((m = /"content":"([\d.,]+[KMB]?)\s+videos?"/.exec(seg))) vids = num(m[1]);
  if ((m = /"accessibilityLabel":"([\d.,]+)\s*(thousand|million|billion)?\s+subscribers?, ([\d.,]+)\s*(thousand|million)?\s+videos?"/.exec(html))) { subs ||= wnum(m[1], m[2]); vids ||= wnum(m[3], m[4]); }
  if (!subs) throw new Error('유튜브 구독자 수를 읽지 못했습니다 (YOUTUBE_API_KEY 연동 시 정확히 표시)');
  return { pf: 'youtube', username: vanity || (path.startsWith('@') ? path : cid || user), channelId: cid, name: title, followers: subs, mediaCount: vids, avatar: meta(html, 'og:image'), url: 'https://www.youtube.com/' + (vanity || path) };
}
async function ytResolve(items, env, source) {
  const errors = [], rows = [];
  if (env.YOUTUBE_API_KEY) {
    const vids = await ytApiVideos(items.filter(x => x.kind === 'post').map(x => x.id).slice(0, 50), env).catch(e => (errors.push({ input: '유튜브', error: e.message }), []));
    const cids = new Set(vids.map(v => v.channelId)), handles = [];
    for (const x of items.filter(x => x.kind === 'profile')) /^channel\//.test(x.user) ? cids.add(x.user.slice(8)) : handles.push(x);
    for (const x of handles.slice(0, 8)) { // 핸들 → 채널 ID (1개씩)
      const q = x.user.startsWith('@') ? 'forHandle=' + encodeURIComponent(x.user) : 'forUsername=' + encodeURIComponent(x.user.replace(/^(c|user)\//, ''));
      const j = await jget(`${YT}channels?part=id&${q}&key=${env.YOUTUBE_API_KEY}`, {}).catch(() => ({}));
      j.items && j.items[0] ? cids.add(j.items[0].id) : errors.push({ input: x.input, error: '유튜브 채널을 찾지 못했습니다' });
    }
    const chs = await ytApiChannels([...cids].slice(0, 50), env).catch(e => (errors.push({ input: '유튜브', error: e.message }), []));
    for (const c of chs) { const recent = vids.filter(v => v.channelId === c.channelId).map(({ channelId, ...v }) => v); rows.push({ ...c, er: erOf(recent, c.followers), recent, source }); }
    return { rows, errors };
  }
  const by = new Map(); // 키 없음: oEmbed(영상 → 채널) + 채널 공개 페이지
  await Promise.all(items.filter(x => x.kind === 'post').slice(0, 10).map(async x => {
    try { const j = await jget('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + x.id)); const u = (/youtube\.com\/(@[^/?#]+|channel\/[^/?#]+|c\/[^/?#]+|user\/[^/?#]+)/.exec(j.author_url || '') || [])[1]; if (!u) throw new Error('채널 확인 불가');
      const e = by.get(u) || { user: u, recent: [] }; e.recent.push({ url: 'https://www.youtube.com/watch?v=' + x.id, likes: null, comments: null, cap: j.title || '', at: '' }); by.set(u, e); }
    catch (e) { errors.push({ input: x.input, error: '유튜브 영상 정보를 받지 못했습니다 (비공개·삭제)' }); }
  }));
  for (const x of items.filter(x => x.kind === 'profile')) if (!by.has(x.user)) by.set(x.user, { user: x.user, recent: [] });
  const list = [...by.values()].slice(0, 6); // 채널 페이지가 커서 요청당 6개까지
  for (const e of list) { try { const c = await ytPage(e.user); rows.push({ ...c, er: 0, recent: e.recent, source, note: '조회수·좋아요는 YOUTUBE_API_KEY 연동 시 표시' }); } catch (er) { rows.push({ pf: 'youtube', username: e.user, url: profileUrl('youtube', e.user), error: er.message, recent: e.recent, source }); } }
  if (by.size > list.length) errors.push({ input: '유튜브', error: `채널 ${by.size - list.length}개는 한 번에 처리할 수 있는 양을 넘어 생략했습니다 (YOUTUBE_API_KEY 연동 시 제한 없음)` });
  return { rows, errors };
}

// ---------- 틱톡 (공식 oEmbed: 계정명·이름·영상 캡션. 팔로워는 공개 API가 없어 비움) ----------
async function ttResolve(items, source) {
  const by = new Map(), errors = [];
  await Promise.all(items.slice(0, 12).map(async x => {
    const url = x.kind === 'post' ? `https://www.tiktok.com/@${x.user}/video/${x.id}` : 'https://www.tiktok.com/@' + x.user;
    try { const j = await jget('https://www.tiktok.com/oembed?url=' + encodeURIComponent(url)); if (j.code || j.status_msg) throw new Error(j.status_msg || '없음');
      const u = j.author_unique_id || x.user, e = by.get(u.toLowerCase()) || { pf: 'tiktok', username: u, name: j.author_name || '', followers: null, mediaCount: null, avatar: '', url: 'https://www.tiktok.com/@' + u, recent: [], source, er: 0, note: '팔로워 수는 틱톡이 공개하지 않음 → 프로필에서 확인' };
      if (j.author_name) e.name = j.author_name; if (x.kind === 'post') { e.recent.push({ url, likes: null, comments: null, cap: String(j.title || '').slice(0, 200), at: '' }); if (j.thumbnail_url && !e.avatar) e.avatar = j.thumbnail_url; }
      by.set(u.toLowerCase(), e); }
    catch (e) { errors.push({ input: x.input, error: '틱톡 정보를 받지 못했습니다 (비공개·삭제된 계정/영상)' }); }
  }));
  return { rows: [...by.values()], errors };
}

// ---------- X (API 키 있으면 팔로워·게시물 수, 없으면 공개 링크 미리보기로 이름·소개) ----------
async function xResolve(items, env, source) {
  const users = [...new Map(items.map(x => [x.user.toLowerCase(), x])).values()].slice(0, 12), errors = [], rows = [];
  const posts = u => items.filter(x => x.kind === 'post' && x.user.toLowerCase() === u.toLowerCase()).map(x => ({ url: `https://x.com/${x.user}/status/${x.id}`, likes: null, comments: null, cap: '', at: '' }));
  if (env.X_BEARER_TOKEN) {
    const j = await jget(`https://api.x.com/2/users/by?usernames=${users.map(x => x.user).join(',')}&user.fields=public_metrics,profile_image_url,name`, { Authorization: 'Bearer ' + env.X_BEARER_TOKEN }).catch(e => ({ errors: [{ detail: e.message }] }));
    for (const u of j.data || []) rows.push({ pf: 'x', username: u.username, name: u.name, followers: u.public_metrics.followers_count, mediaCount: u.public_metrics.tweet_count, avatar: u.profile_image_url || '', url: 'https://x.com/' + u.username, er: 0, recent: posts(u.username), source });
    (j.errors || []).forEach(e => errors.push({ input: e.value || 'X', error: 'X API: ' + (e.detail || e.title || '오류') }));
    return { rows, errors };
  }
  await Promise.all(users.map(async x => {
    try { const html = await (await get('https://x.com/' + x.user, { headers: H })).text(), t = unent(meta(html, 'og:title'));
      if (!t) throw new Error('X 계정 정보를 받지 못했습니다');
      rows.push({ pf: 'x', username: x.user, name: (/^(.*?)\s*\(@/.exec(t) || [])[1] || t.replace(/ on X$/, ''), bio: unent(meta(html, 'og:description')), followers: null, mediaCount: null, avatar: meta(html, 'og:image'), url: 'https://x.com/' + x.user, er: 0, recent: posts(x.user), source, note: '팔로워 수는 X_BEARER_TOKEN 연동 시 표시' }); }
    catch (e) { rows.push({ pf: 'x', username: x.user, url: 'https://x.com/' + x.user, recent: posts(x.user), source, error: e.message }); }
  }));
  return { rows, errors };
}

// ---------- 스레드 (THREADS_ACCESS_TOKEN 있으면 공식 프로필 조회로 팔로워, 없으면 링크의 계정명) ----------
const TH = 'https://graph.threads.net/v1.0/';
async function thResolve(items, env, source) {
  const by = new Map();
  for (const x of items) { const e = by.get(x.user.toLowerCase()) || { pf: 'threads', username: x.user, name: '', followers: null, mediaCount: null, avatar: '', url: 'https://www.threads.com/@' + x.user, er: 0, recent: [], source }; if (x.kind === 'post') e.recent.push({ url: `https://www.threads.com/@${x.user}/post/${x.id}`, likes: x.likes ?? null, comments: x.comments ?? null, cap: x.cap || '', at: x.at || '' }); by.set(x.user.toLowerCase(), e); }
  const rows = [...by.values()].slice(0, 12), errors = [];
  if (env.THREADS_ACCESS_TOKEN) await Promise.all(rows.map(async r => {
    try { const j = await jget(`${TH}profile_lookup?username=${encodeURIComponent(r.username)}&fields=username,name,profile_picture_url,follower_count&access_token=${encodeURIComponent(env.THREADS_ACCESS_TOKEN)}`, {});
      if (j.error) throw new Error(j.error.message); Object.assign(r, { name: j.name || '', followers: j.follower_count ?? null, avatar: j.profile_picture_url || '' }); r.er = erOf(r.recent, r.followers); }
    catch (e) { r.note = '스레드 프로필 조회 실패: ' + e.message; }
  })); else rows.forEach(r => r.note = '팔로워 수는 THREADS_ACCESS_TOKEN(threads_profile_discovery 권한) 연동 시 표시');
  return { rows, errors };
}

// 링크 목록 → 플랫폼별 실제 계정 정보
export async function snsResolve(list, env = {}, source = '링크') {
  const groups = { instagram: [], youtube: [], tiktok: [], x: [], threads: [] }, errors = [];
  for (const raw of list || []) { const p = parseSns(raw); p ? groups[p.pf].push(p) : String(raw || '').trim() && errors.push({ input: String(raw).slice(0, 120), error: '지원하지 않는 링크입니다 (인스타그램·유튜브·틱톡·X·스레드)' }); }
  const parts = await Promise.all([
    groups.instagram.length ? igResolve(groups.instagram.map(x => x.input), source).then(o => ({ rows: o.rows.map(r => ({ pf: 'instagram', ...r })), errors: o.errors })) : null,
    groups.youtube.length ? ytResolve(groups.youtube, env, source) : null,
    groups.tiktok.length ? ttResolve(groups.tiktok, source) : null,
    groups.x.length ? xResolve(groups.x, env, source) : null,
    groups.threads.length ? thResolve(groups.threads, env, source) : null]);
  const rows = parts.filter(Boolean).flatMap(p => p.rows).sort((a, b) => (b.followers || 0) - (a.followers || 0));
  return { rows, errors: errors.concat(parts.filter(Boolean).flatMap(p => p.errors)) };
}

// ---------- 검색어 → 실제 계정 (채널별 1요청: Worker 하위 요청 한도 안에서 동작) ----------
const LINK = { youtube: /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=[\w-]{11}|shorts\/[\w-]{11}|@[\w.-]+|channel\/UC[\w-]{22})|youtu\.be\/[\w-]{11})/gi, tiktok: /https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[\w.]+(?:\/video\/\d+)?/gi, x: /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/\w{1,15}(?:\/status\/\d+)?/gi, threads: /https?:\/\/(?:www\.)?threads\.(?:net|com)\/@[\w.]+(?:\/post\/[\w-]+)?/gi };
const NAVER_KW = { youtube: ['유튜브', 'youtube'], tiktok: ['틱톡', 'tiktok'], x: ['트위터', 'x.com'], threads: ['스레드', 'threads'] };
async function naverLinks(q, pf, env, notes) {
  const out = [], Hn = { 'X-Naver-Client-Id': env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': env.NAVER_CLIENT_SECRET };
  for (const [api, kw] of [['webkr', NAVER_KW[pf][0]], ['blog', NAVER_KW[pf][0]], ['webkr', NAVER_KW[pf][1]]]) {
    const r = await fetch(`https://openapi.naver.com/v1/search/${api}.json?display=100&query=${encodeURIComponent(q + ' ' + kw)}`, { headers: Hn }), j = await r.json().catch(() => ({}));
    if (!r.ok) { notes.push('네이버 검색 실패: ' + (j.errorCode === '024' ? '네이버 개발자센터 앱에 「검색」 API가 추가되지 않았습니다' : (j.errorMessage || r.status))); return null; }
    for (const it of j.items || []) for (const s of [it.link, it.description, it.title]) (String(s || '').replace(/<[^>]+>/g, '').match(LINK[pf]) || []).forEach(l => out.push(l));
  }
  return out;
}
export async function snsDiscover(q, pf, env) {
  q = String(q || '').trim(); if (!q) throw new Error('검색어를 입력하세요'); if (!PF[pf]) throw new Error('알 수 없는 채널');
  if (pf === 'instagram') { const o = await igDiscover(q, env); return { ...o, rows: o.rows.map(r => ({ pf, ...r })), pf }; }
  const used = [], notes = [], links = [];
  if (pf === 'youtube' && env.YOUTUBE_API_KEY) { // 검색어로 올라온 영상 → 채널, 구독자순
    try { const j = await jget(`${YT}search?part=snippet&type=video&maxResults=50&regionCode=KR&relevanceLanguage=ko&q=${encodeURIComponent(q)}&key=${env.YOUTUBE_API_KEY}`, {});
      if (j.error) throw new Error(j.error.message); (j.items || []).forEach(v => links.push('https://www.youtube.com/watch?v=' + v.id.videoId)); used.push('유튜브 검색 API'); }
    catch (e) { notes.push('유튜브 검색 실패: ' + e.message); }
  }
  if (pf === 'x' && env.X_BEARER_TOKEN) {
    try { const j = await jget(`https://api.x.com/2/tweets/search/recent?max_results=50&query=${encodeURIComponent(q + ' -is:retweet')}&expansions=author_id&user.fields=username`, { Authorization: 'Bearer ' + env.X_BEARER_TOKEN });
      if (j.errors && !j.data) throw new Error(j.errors[0].detail || j.errors[0].message || j.title); const un = Object.fromEntries(((j.includes || {}).users || []).map(u => [u.id, u.username]));
      (j.data || []).forEach(t => un[t.author_id] && links.push(`https://x.com/${un[t.author_id]}/status/${t.id}`)); used.push('X 검색 API'); }
    catch (e) { notes.push('X 검색 실패: ' + e.message + ' (최근 검색은 X API 유료 요금제 필요)'); }
  }
  if (pf === 'threads' && env.THREADS_ACCESS_TOKEN) {
    try { const j = await jget(`${TH}keyword_search?q=${encodeURIComponent(q)}&search_type=TOP&fields=id,permalink,username,text,timestamp&access_token=${encodeURIComponent(env.THREADS_ACCESS_TOKEN)}`, {});
      if (j.error) throw new Error(j.error.message); (j.data || []).forEach(t => t.permalink && links.push(t.permalink)); used.push('스레드 키워드 검색 API'); }
    catch (e) { notes.push('스레드 검색 실패: ' + e.message); }
  }
  if (!used.length && env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET) { const l = await naverLinks(q, pf, env, notes); if (l) { links.push(...l); used.push('네이버 검색'); } }
  if (!used.length) return { rows: [], errors: [], used, notes, need: true, pf };
  const uniq = [...new Set(links.map(l => l.replace(/[?#&](?!v=).*$/, '').replace(/\/$/, '')))];
  const pick = uniq.filter(l => parseSns(l) && parseSns(l).kind === 'post').concat(uniq.filter(l => parseSns(l) && parseSns(l).kind === 'profile')).slice(0, pf === 'youtube' && env.YOUTUBE_API_KEY ? 50 : 12);
  const out = await snsResolve(pick, env, used.join(' · '));
  return { ...out, used, notes, total: uniq.length, pf };
}
export const snsCaps = env => ({ youtube: !!env.YOUTUBE_API_KEY, xapi: !!env.X_BEARER_TOKEN, threads: !!env.THREADS_ACCESS_TOKEN });
