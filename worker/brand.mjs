// 브랜드 관리: 브랜드 키워드 → 채널별 언급 수집 (네이버 블로그·카페·뉴스·웹/커뮤니티, 구글 뉴스, 유튜브, 인스타그램, X, 스레드)
// 각 언급은 리뷰 모니터링 항목과 같은 모양(S.rep)으로 돌려주며 감성 판정을 붙인다. 주제 분류는 화면에서 한다.
import { sentiment, UA, unent } from './rep.mjs';

export const CH = {
  naver_blog: '네이버 블로그', naver_cafe: '네이버 카페', naver_news: '네이버 뉴스', community: '커뮤니티', web: '웹문서',
  google_news: '구글 뉴스', youtube: '유튜브', instagram: '인스타그램', x: 'X', threads: '스레드',
};
// 웹문서 중 커뮤니티로 볼 도메인
const COMMUNITY = /(^|\.)(dcinside\.com|theqoo\.net|clien\.net|ppomppu\.co\.kr|fmkorea\.com|ruliweb\.com|instiz\.net|mlbpark\.donga\.com|bobaedream\.co\.kr|82cook\.com|todayhumor\.co\.kr|natepann\.com|pann\.nate\.com|humoruniv\.com|etoland\.co\.kr|slrclub\.com|quasarzone\.com|dogdrip\.net|inven\.co\.kr|damoang\.net|zod\.kr|cafe\.daum\.net|blind\.com|teamblind\.com|everytime\.kr|reddit\.com)$/i;

const clean = s => unent(String(s || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const naverOn = env => !!(env.NAVER_CLIENT_ID && env.NAVER_CLIENT_SECRET);
const metaOn = env => !!(env.META_ACCESS_TOKEN && env.IG_USER_ID);
const iso = d => { const t = Date.parse(d); return isNaN(t) ? '' : new Date(t).toISOString(); };
const ymd8 = s => /^\d{8}$/.test(s || '') ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z` : '';

function row(ch, { url, title, text, author, date, extra }) {
  const body = sentiment([title, text].filter(Boolean).join('\n')), s = { label: body.label, score: body.score, pos: body.pos, neg: body.neg };
  return { source: ch, sourceName: CH[ch], url, input: url, title: String(title || '').slice(0, 200), author: author || '', date: date || '', image: '', text: String(text || '').slice(0, 300),
    body: s, comments: [], counts: { 긍정: 0, 부정: 0, 중립: 0 }, overall: { label: s.label, score: s.score }, via: 'search', ...(extra ? { extra } : {}) };
}

// 유튜브 상대 시각("3일 전", "2 weeks ago") → ISO
function relTime(t) {
  const m = /(\d+)\s*(초|분|시간|일|주|개월|달|년|second|minute|hour|day|week|month|year)/i.exec(String(t || '')); if (!m) return '';
  const n = +m[1], u = m[2].toLowerCase(), ms = { 초: 1e3, second: 1e3, 분: 6e4, minute: 6e4, 시간: 36e5, hour: 36e5, 일: 864e5, day: 864e5, 주: 6048e5, week: 6048e5, 개월: 2592e6, 달: 2592e6, month: 2592e6, 년: 31536e6, year: 31536e6 }[u] || 0;
  return ms ? new Date(Date.now() - n * ms).toISOString() : '';
}
const runs = s => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };

async function naver(kw, env, out, st) {
  const H = { 'X-Naver-Client-Id': env.NAVER_CLIENT_ID, 'X-Naver-Client-Secret': env.NAVER_CLIENT_SECRET };
  const jobs = [['blog', 'naver_blog'], ['cafearticle', 'naver_cafe'], ['news', 'naver_news'], ['webkr', 'web']];
  await Promise.all(jobs.map(async ([api, ch]) => {
    try {
      const r = await fetch(`https://openapi.naver.com/v1/search/${api}.json?display=100&sort=${api === 'webkr' ? 'sim' : 'date'}&query=${encodeURIComponent(kw)}`, { headers: H }), j = await r.json();
      if (!r.ok) throw new Error(j.errorCode === '024' ? '네이버 앱에 「검색」 API 추가 필요' : r.status === 401 ? '네이버 키가 올바르지 않음' : (j.errorMessage || 'HTTP ' + r.status));
      for (const it of j.items || []) {
        const url = it.originallink || it.link; if (!url) continue;
        let c = ch; if (api === 'webkr') { try { c = COMMUNITY.test(new URL(url).hostname) ? 'community' : 'web'; } catch { } }
        out.push(row(c, { url, title: clean(it.title), text: clean(it.description), author: clean(it.bloggername || it.cafename || ''), date: api === 'news' ? iso(it.pubDate) : ymd8(it.postdate) }));
      }
    } catch (e) { (api === 'webkr' ? ['web', 'community'] : [ch]).forEach(k => st[k] = '실패: ' + e.message); }
  }));
  for (const k of ['naver_blog', 'naver_cafe', 'naver_news', 'community', 'web']) if (st[k] === undefined) st[k] = out.filter(x => x.source === k).length;
}

async function googleNews(kw, out, st) {
  try {
    const r = await fetch(`https://news.google.com/rss/search?q=${encodeURIComponent(kw)}&hl=ko&gl=KR&ceid=KR:ko`, { headers: { 'User-Agent': UA } }), x = await r.text();
    if (!r.ok || !x.includes('<rss')) throw new Error('구글 뉴스 응답 오류 HTTP ' + r.status + ' ' + x.slice(0, 80).replace(/\s+/g, ' '));
    const g = (s, t) => ((new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')).exec(s) || [])[1] || '';
    const items = [...x.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 60);
    for (const [, it] of items) { const t = clean(g(it, 'title')), src = clean(g(it, 'source')); out.push(row('google_news', { url: clean(g(it, 'link')), title: t, text: '', author: src || t.split(' - ').pop(), date: iso(g(it, 'pubDate')) })); }
    st.google_news = items.length;
  } catch (e) { st.google_news = '실패: ' + e.message; }
}

// 유튜브 검색 결과 페이지 (키 없이). CPU를 아끼려고 JSON 전체를 파싱하지 않고 필요한 조각만 뽑는다
async function youtube(kw, env, out, st) {
  try {
    const h = await (await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(kw)}&hl=ko&gl=KR`, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9', Cookie: 'CONSENT=YES+1' } })).text();
    const blocks = h.split('"videoRenderer":{"videoId":"').slice(1, 31); let n = 0;
    for (const b of blocks) {
      const id = b.slice(0, 11); if (!/^[A-Za-z0-9_-]{11}$/.test(id)) continue;
      const seg = b.slice(0, 6000), pick = re => (re.exec(seg) || [])[1] || '';
      const title = runs(pick(/"title":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/)), owner = runs(pick(/"ownerText":\{"runs":\[\{"text":"((?:[^"\\]|\\.)*)"/));
      const desc = [...seg.matchAll(/"detailedMetadataSnippets":\[\{"snippetText":\{"runs":(\[[^\]]*\])/g)].map(m => { try { return JSON.parse(m[1]).map(x => x.text).join(''); } catch { return ''; } }).join(' ');
      const when = runs(pick(/"publishedTimeText":\{"simpleText":"((?:[^"\\]|\\.)*)"/)), views = runs(pick(/"viewCountText":\{"simpleText":"((?:[^"\\]|\\.)*)"/));
      out.push(row('youtube', { url: 'https://www.youtube.com/watch?v=' + id, title, text: desc, author: owner, date: relTime(when), extra: views ? { views } : undefined })); n++;
    }
    st.youtube = n || (/consent|unusual traffic|captcha/i.test(h.slice(0, 20000)) ? '실패: 유튜브가 서버 요청을 막음' : 0);
  } catch (e) { st.youtube = '실패: ' + e.message; }
}

// 인스타그램 해시태그(브랜드명) 인기·최근 게시물 캡션 — 작성자는 Meta가 숨김
async function instagram(kw, env, out, st, tagIds) {
  if (!metaOn(env)) { st.instagram = 'off'; return; }
  const tag = kw.replace(/[\s#]/g, ''), V = env.META_API_VERSION || 'v24.0', H = { Authorization: 'Bearer ' + env.META_ACCESS_TOKEN };
  const g = async p => { const r = await fetch(`https://graph.facebook.com/${V}/${p}`, { headers: H }), j = await r.json(); if (j.error) throw new Error(j.error.message); return j; };
  try {
    let id = tagIds[tag]; if (!id) { const j = await g(`ig_hashtag_search?user_id=${env.IG_USER_ID}&q=${encodeURIComponent(tag)}`); id = j.data && j.data[0] && j.data[0].id; if (!id) throw new Error('해시태그 없음'); tagIds[tag] = id; }
    const seen = new Set(); let n = 0;
    for (const edge of ['top_media', 'recent_media']) {
      const j = await g(`${id}/${edge}?user_id=${env.IG_USER_ID}&limit=50&fields=permalink,caption,like_count,comments_count,timestamp`);
      for (const x of j.data || []) { if (!x.permalink || seen.has(x.permalink)) continue; seen.add(x.permalink); out.push(row('instagram', { url: x.permalink, title: '#' + tag, text: clean(x.caption), author: '', date: x.timestamp || '', extra: { likes: x.like_count, commentCount: x.comments_count } })); n++; }
    }
    st.instagram = n;
  } catch (e) { st.instagram = '실패: ' + e.message; }
}

async function xSearch(kw, env, out, st) {
  if (!env.X_BEARER_TOKEN) { st.x = 'off'; return; }
  try {
    const r = await fetch(`https://api.x.com/2/tweets/search/recent?max_results=50&tweet.fields=created_at&expansions=author_id&user.fields=username&query=${encodeURIComponent(kw + ' -is:retweet')}`, { headers: { Authorization: 'Bearer ' + env.X_BEARER_TOKEN } }), j = await r.json();
    if (!r.ok) throw new Error((j.title || j.detail || 'HTTP ' + r.status));
    const users = Object.fromEntries(((j.includes || {}).users || []).map(u => [u.id, u.username]));
    for (const t of j.data || []) { const u = users[t.author_id] || 'i'; out.push(row('x', { url: `https://x.com/${u}/status/${t.id}`, title: '', text: t.text, author: users[t.author_id] ? '@' + u : '', date: t.created_at || '' })); }
    st.x = (j.data || []).length;
  } catch (e) { st.x = '실패: ' + e.message; }
}

async function threads(kw, env, out, st) {
  if (!env.THREADS_ACCESS_TOKEN) { st.threads = 'off'; return; }
  try {
    const r = await fetch(`https://graph.threads.net/v1.0/keyword_search?search_type=RECENT&fields=id,text,permalink,timestamp,username&q=${encodeURIComponent(kw)}&access_token=${encodeURIComponent(env.THREADS_ACCESS_TOKEN)}`), j = await r.json();
    if (j.error) throw new Error(j.error.message);
    for (const t of j.data || []) out.push(row('threads', { url: t.permalink, title: '', text: t.text, author: t.username ? '@' + t.username : '', date: t.timestamp || '' }));
    st.threads = (j.data || []).length;
  } catch (e) { st.threads = '실패: ' + e.message; }
}

export const brandCaps = env => ({ naver_blog: naverOn(env), naver_cafe: naverOn(env), naver_news: naverOn(env), community: naverOn(env), web: naverOn(env), google_news: true, youtube: true, instagram: metaOn(env), x: !!env.X_BEARER_TOKEN, threads: !!env.THREADS_ACCESS_TOKEN });

export async function brandSearch(b, env) {
  const kw = String(b.kw || '').replace(/\s+/g, ' ').trim().slice(0, 50); if (!kw) throw new Error('검색할 브랜드 키워드를 입력하세요');
  const out = [], st = {}, tagIds = { ...(b.tagIds || {}) };
  if (!naverOn(env)) for (const k of ['naver_blog', 'naver_cafe', 'naver_news', 'community', 'web']) st[k] = 'off';
  await Promise.all([naverOn(env) ? naver(kw, env, out, st) : null, googleNews(kw, out, st), youtube(kw, env, out, st), b.ig === false ? (st.instagram = '건너뜀') : instagram(kw, env, out, st, tagIds), xSearch(kw, env, out, st), threads(kw, env, out, st)]);
  // 같은 주소 중복 제거, 키워드 표시
  const seen = new Set(), rows = out.filter(r => r.url && !seen.has(r.url) && seen.add(r.url)).map(r => ({ ...r, kw }));
  return { kw, rows, status: st, tagIds };
}
