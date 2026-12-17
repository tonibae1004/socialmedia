// 평판·리뷰 실데이터 수집 + 감성 분석 (Cloudflare Worker · Node 공용, 외부 패키지 없음)
// 지원: 네이버 블로그(본문+댓글) · 네이버 카페(공개글 본문+댓글) · 네이버 쇼핑라이브(방송+채팅/댓글) · 인스타그램(공개 미리보기, Graph API 연동 시 캡션·댓글) · 그 밖의 웹페이지(OG+본문)

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const BOT = 'WePlatformStudio-LinkPreview/1.0'; // 인스타그램 등 링크 미리보기용(스스로 밝히는 UA)
const MAX_COMMENTS = 300, MAX_BODY = 4000, MAX_C = 400;

// ---------- 유틸 ----------
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const unent = s => String(s || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : +e.slice(1)) : (ENT[e.toLowerCase()] ?? m));
const strip = h => unent(String(h || '').replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t​]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim();
const cut = (s, n) => (s = String(s || '').trim()).length > n ? s.slice(0, n) + '…' : s;
function meta(html, key) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, 'i'), m = re.exec(html); if (!m) return '';
  const c = /content=["']([^"']*)["']/i.exec(m[0]); return c ? unent(c[1]).trim() : '';
}
async function get(url, opt = {}) {
  const r = await fetch(url, { redirect: 'follow', ...opt, headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9', ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(`${new URL(url).host} 응답 ${r.status}`);
  return r;
}
const getJson = async (url, opt) => (await get(url, opt)).json();
const iso = d => { const t = d instanceof Date ? d : new Date(d); return isNaN(t) ? '' : t.toISOString(); };
const kdate = s => { const m = /(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*(\d{1,2})?:?(\d{2})?/.exec(s || ''); return m ? iso(new Date(`${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}T${(m[4] || '0').padStart(2, '0')}:${m[5] || '00'}:00+09:00`)) : ''; };

// ---------- 감성 분석 (한국어 감성 사전 + 부정어·역접 처리) ----------
const POS = { '좋아': 1, '좋았': 1, '좋은': 1, '좋네': 1, '좋습': 1, '좋고': 1, '좋다': 1, '좋더': 1, '좋음': 1, '좋지': 1, '좋진': 1, '좋던': 1, '잘 쓰': 1, '잘쓰': 1, '만족': 1.5, '최고': 1.5, '추천': 1.2, '강추': 2, '훌륭': 1.5, '감동': 1.5, '예쁘': 1, '예쁠': .8, '이쁠': .8, '풍성': 1, '럭키': 1, '반했': 1.2, '예뻐': 1, '이쁘': 1, '이뻐': 1, '멋지': 1, '멋있': 1, '멋져': 1, '깔끔': 1, '편하': 1, '편해': 1, '편리': 1, '빠르': .8, '빨라': .8, '친절': 1.2, '고급': 1, '대박': 1.2, '짱': 1, '사랑': 1, '행복': 1, '굿': 1, '감사': .8, '고마': .8, '마음에 들': 1.5, '맘에 들': 1.5, '마음에 쏙': 1.5, '재구매': 1.5, '완벽': 1.5, '선명': 1, '풍부': 1, '웅장': 1, '득템': 1.2, '가성비': 1, '신기': .6, '탁월': 1.5, '우수': 1, '든든': 1, '기대': .6, '설레': .8, '부드럽': .8, '튼튼': 1, '쾌적': 1, '잘 샀': 1.5, '잘샀': 1.5, '잘 산': 1.2, '갓성비': 1.5, '미쳤': .8, '미친': .5, '꿀템': 1.5, '인생템': 2, '존예': 1.2, '문제없': 1.2, '문제 없': 1.2, '걱정없': 1, '걱정 없': 1, '즐거': 1, '재밌': 1, '재미있': 1, '유용': 1, '저렴': .8, '착한 가격': 1, '혜자': 1.2, '깨끗': .8, '쓸만': .8, '괜찮': .8, '👍': 1, '😍': 1.2, '❤': 1, '♥': .8, '🥰': 1.2, 'ㅎㅎ': .3 };
const NEG = { '불만족': 2, '기대 이하': 2, '별로': 1.2, '실망': 1.5, '최악': 2, '불만': 1.5, '불편': 1.2, '불친절': 1.8, '느리': 1, '느려': 1, '늦게': 1, '늦어': 1, '지연': 1.2, '고장': 1.5, '결함': 1.8, '불량': 1.8, '하자': 1.5, '환불': 1.2, '반품': 1, '교환': .6, '비싸': 1, '비싼': .8, '아쉽': 1, '아쉬': 1, '짜증': 1.5, '화나': 1.5, '화가': 1.2, '후회': 1.5, '문제': .8, '끊김': 1.2, '끊겨': 1.2, '끊기': 1.2, '노이즈': 1, '잡음': 1, '소음': 1, '품절': .6, '비추': 2, '싫': 1, '나쁘': 1.2, '나빠': 1.2, '엉망': 1.5, '허접': 1.5, '사기': 1.5, '답답': 1.2, '실패': 1.2, '에러': 1, '오류': 1, '걱정': .6, '부담': .8, '거품': 1, '먹통': 1.5, '안 돼': 1, '안돼': 1, '안 되': .8, '안되': .8, '깨졌': 1.2, '찍혀': 1, '스크래치': 1, '파손': 1.5, '누락': 1.2, '오배송': 1.5, '응대': .5, '무성의': 1.5, '불쾌': 1.5, '어이없': 1.5, '황당': 1.2, '애매': .6, '그닥': 1, '그다지': .8, '글쎄': .6, '귀찮': .8, '복잡': .6, '박살': 1, '손해': 1.2, '뒷통수': 1.5, '소비자원': 2, '😡': 1.5, '😤': 1.2, '😞': 1, '👎': 1.5, 'ㅠㅠ': .4, 'ㅜㅜ': .4 };
const NEGATE_AFTER = /^\s?(않|못)|^[^\s.!?]{0,3}\s?(지\s?않|진\s?않|지\s?못|진\s?못|지는\s?않|지가\s?않|지도\s?않)/; // 좋지 않다, 나쁘지 않다
const NEGATE_BEFORE = /(불|안|못|별로\s?안|전혀\s?안|안\s?그렇게)\s?$/;
function scoreClause(t) {
  let s = 0; const pos = [], neg = [];
  const scan = (dict, sign, bag) => {
    for (const [w, v] of Object.entries(dict)) {
      let i = t.indexOf(w);
      while (i >= 0) {
        const after = t.slice(i + w.length, i + w.length + 8), before = t.slice(Math.max(0, i - 6), i);
        const flip = NEGATE_AFTER.test(after) || (sign > 0 && NEGATE_BEFORE.test(before));
        if (flip) { s -= sign * v * (sign > 0 ? 1 : .6); (sign > 0 ? neg : pos).push((sign > 0 ? '안 ' : '') + w + (sign > 0 ? '' : '지 않음')); }
        else { s += sign * v; bag.push(w); }
        i = t.indexOf(w, i + w.length);
      }
    }
  };
  scan(POS, 1, pos); scan(NEG, -1, neg);
  return { s, pos, neg };
}
// 텍스트 1건 → { label: '긍정'|'부정'|'중립', score(-1~1), pos[], neg[] }
export function sentiment(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t) return { label: '중립', score: 0, pos: [], neg: [] };
  // 역접(지만/는데/그런데/하지만) 뒤 절에 가중치
  const parts = t.split(/(?:지만|는데|그런데|하지만|그러나|근데)\s/);
  let s = 0; const pos = [], neg = [];
  parts.forEach((p, i) => { const r = scoreClause(p), w = parts.length > 1 && i === parts.length - 1 ? 1.5 : 1; s += r.s * w; pos.push(...r.pos); neg.push(...r.neg); });
  const n = Math.tanh(s / 2.5), label = n >= .2 ? '긍정' : n <= -.2 ? '부정' : '중립';
  return { label, score: +n.toFixed(2), pos: [...new Set(pos)].slice(0, 8), neg: [...new Set(neg)].slice(0, 8) };
}
const withS = c => ({ ...c, ...pick3(sentiment(c.text)) });
const pick3 = r => ({ label: r.label, score: r.score, pos: r.pos, neg: r.neg });

// ---------- 링크 종류 판별 ----------
export function detect(raw) {
  let u; try { u = new URL(String(raw).trim()); } catch { return { type: 'invalid' }; }
  const h = u.hostname.replace(/^www\./, ''), p = u.pathname, q = u.searchParams;
  if (/(^|\.)blog\.naver\.com$/.test(h)) {
    const blogId = q.get('blogId') || (p.match(/^\/([A-Za-z0-9_-]+)\/\d+/) || [])[1], logNo = q.get('logNo') || (p.match(/^\/[A-Za-z0-9_-]+\/(\d+)/) || [])[1];
    return blogId && logNo ? { type: 'naver_blog', blogId, logNo } : { type: 'web' };
  }
  if (/(^|\.)cafe\.naver\.com$/.test(h)) {
    let m = p.match(/\/cafes\/([^/]+)\/articles\/(\d+)/); if (m) return { type: 'naver_cafe', club: m[1], articleId: m[2] };
    const ifr = q.get('iframe_url') || q.get('iframe_url_utf8'); if (ifr) { const d = decodeURIComponent(ifr), a = /articleid=(\d+)/i.exec(d), c = /clubid=(\d+)/i.exec(d); if (a) return { type: 'naver_cafe', club: c ? c[1] : p.split('/')[1], articleId: a[1] }; }
    if (q.get('articleid')) return { type: 'naver_cafe', club: q.get('clubid'), articleId: q.get('articleid') };
    m = p.match(/^\/([A-Za-z0-9_-]+)\/(\d+)/); if (m) return { type: 'naver_cafe', club: m[1], articleId: m[2] };
    return { type: 'web' };
  }
  if (/shoppinglive\.naver\.com$/.test(h)) { const m = p.match(/\/(lives|replays)\/(\d+)/); return m ? { type: 'naver_live', id: m[2] } : { type: 'web' }; }
  if (/(^|\.)instagram\.com$/.test(h)) { const m = p.match(/^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/); return m ? { type: 'instagram', code: m[2] } : { type: 'instagram_profile' }; }
  if (h === 'naver.me' || h === 'm.site.naver.com') return { type: 'short' };
  { const m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/i.exec(String(raw)); if (m) return { type: 'youtube', id: m[1] }; }
  return { type: 'web' };
}
export const SOURCE_NAME = { naver_blog: '네이버 블로그', naver_cafe: '네이버 카페', naver_live: '네이버 쇼핑라이브', youtube: '유튜브', instagram: '인스타그램', instagram_profile: '인스타그램', web: '웹페이지' };

// ---------- 소스별 수집기 ----------
// 유튜브 영상: 제목·채널·게시일·설명·조회수 + 댓글 (YOUTUBE_API_KEY가 있으면 공식 API, 없으면 공개 페이지의 댓글 목록)
const jstr = s => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };
const YQ = '((?:[^"\\\\]|\\\\.)*)';
async function youtube({ id }, env) {
  const H = { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9', Cookie: 'CONSENT=YES+1' };
  const html = await (await fetch('https://www.youtube.com/watch?v=' + id + '&hl=ko&gl=KR', { headers: H })).text();
  const vd = (html.split('"videoDetails":{')[1] || '').slice(0, 12000), pk = (src, k) => jstr(((new RegExp('"' + k + '":"' + YQ + '"')).exec(src) || [])[1] || '');
  const title = pk(vd, 'title'); if (!title) throw new Error('유튜브 영상 정보를 가져오지 못했습니다 (비공개·삭제된 영상이거나 유튜브가 서버 요청을 막음)');
  const out = { url: 'https://www.youtube.com/watch?v=' + id, title, author: pk(vd, 'author'), text: cut(pk(vd, 'shortDescription'), MAX_BODY), date: iso(pk(html, 'publishDate') || pk(html, 'uploadDate')), image: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', extra: { views: (/"viewCount":"(\d+)"/.exec(vd) || [])[1] || null }, comments: [] };
  try {
    if (env && env.YOUTUBE_API_KEY) {
      const j = await (await fetch(`https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&maxResults=100&order=relevance&textFormat=plainText&videoId=${id}&key=${env.YOUTUBE_API_KEY}`)).json();
      if (j.error) throw new Error(j.error.message);
      out.comments = (j.items || []).map(x => x.snippet.topLevelComment.snippet).map(c => ({ text: cut(c.textDisplay, MAX_C), author: c.authorDisplayName, date: c.publishedAt, likes: c.likeCount }));
    } else {
      const ver = (/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/.exec(html) || [])[1] || '2.20250101.00.00';
      const tokens = h => [...h.matchAll(/"continuationCommand":\{"token":"([^"]+)","request":"CONTINUATION_REQUEST_TYPE_WATCH_NEXT"/g)].map(m => m[1]);
      let ct = tokens(html).pop();
      for (let p = 0; p < 3 && ct && out.comments.length < MAX_COMMENTS; p++) {
        const r = await fetch('https://www.youtube.com/youtubei/v1/next?prettyPrint=false', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: ver, hl: 'ko', gl: 'KR' } }, continuation: ct }) }), t = await r.text();
        for (const ch of t.split('"commentEntityPayload":').slice(1)) { const seg = ch.slice(0, 5000), txt = jstr((new RegExp('"content":\\{"content":"' + YQ + '"')).exec(seg)?.[1] || ''); if (!txt) continue;
          out.comments.push({ text: cut(txt, MAX_C), author: jstr((new RegExp('"displayName":"' + YQ + '"')).exec(seg)?.[1] || ''), date: relTime(jstr((new RegExp('"publishedTime":"' + YQ + '"')).exec(seg)?.[1] || '')) }); }
        ct = tokens(t).pop();
      }
      if (!out.comments.length) out.limited = '댓글을 가져오지 못했습니다 (댓글 사용 중지 또는 유튜브가 서버 요청을 막음) — 관리자에게 YOUTUBE_API_KEY 연결을 요청하세요';
    }
  } catch (e) { out.limited = '댓글 수집 실패: ' + e.message; }
  return out;
}
function relTime(t) {
  const m = /(\d+)\s*(초|분|시간|일|주|개월|달|년|second|minute|hour|day|week|month|year)/i.exec(String(t || '')); if (!m) return '';
  const ms = { 초: 1e3, second: 1e3, 분: 6e4, minute: 6e4, 시간: 36e5, hour: 36e5, 일: 864e5, day: 864e5, 주: 6048e5, week: 6048e5, 개월: 2592e6, 달: 2592e6, month: 2592e6, 년: 31536e6, year: 31536e6 }[m[2].toLowerCase()] || 0;
  return ms ? new Date(Date.now() - +m[1] * ms).toISOString() : '';
}

async function naverBlog({ blogId, logNo }) {
  const page = `https://m.blog.naver.com/PostView.naver?blogId=${blogId}&logNo=${logNo}`, html = await (await get(page)).text();
  const paras = [...html.matchAll(/<p class="se-text-paragraph[^"]*"[^>]*>([\s\S]*?)<\/p>/g)].map(m => strip(m[1])).filter(Boolean);
  let body = paras.join('\n'); if (!body) { const i = html.indexOf('se-main-container'); body = strip(i >= 0 ? html.slice(i, i + 60000) : (/<div[^>]+id="viewTypeSelector"[\s\S]*?<\/div>/.exec(html) || [''])[0]); }
  const author = strip((/class="blog_author">[\s\S]*?<strong[^>]*>([\s\S]*?)<\/strong>/.exec(html) || [])[1]);
  const date = kdate(strip((/class="blog_date">([\s\S]*?)<\/p>/.exec(html) || [])[1]));
  const blogNo = (/blogNo\s*=\s*'?(\d+)/.exec(html) || [])[1];
  const comments = [];
  if (blogNo) {
    try {
      for (let pg = 1; pg <= 6 && comments.length < MAX_COMMENTS; pg++) {
        const t = await (await get(`https://apis.naver.com/commentBox/cbox/web_naver_list_jsonp.json?ticket=blog&templateId=default&pool=blogid&lang=ko&country=KR&objectId=${blogNo}_201_${logNo}&pageSize=50&indexSize=10&page=${pg}&sort=NEW&_callback=cb`, { headers: { Referer: page } })).text();
        const j = JSON.parse(t.slice(t.indexOf('(') + 1, t.lastIndexOf(')'))), list = (j.result && j.result.commentList) || [];
        for (const c of list) if (!c.deleted && c.contents) comments.push({ author: c.userName || '', text: cut(unent(c.contents), MAX_C), date: iso(c.modTime || c.regTime) });
        const pi = j.result && j.result.pageModel; if (!list.length || !pi || pg >= (pi.lastPage || pi.totalPages || 1)) break;
      }
    } catch { /* 댓글 비공개·차단 시 본문만 */ }
  }
  return { title: meta(html, 'og:title'), author, date, image: meta(html, 'og:image'), text: cut(body || meta(html, 'og:description'), MAX_BODY), comments, url: `https://blog.naver.com/${blogId}/${logNo}` };
}
async function naverCafe({ club, articleId }) {
  let cafeId = /^\d+$/.test(String(club)) ? club : null, cafeName = '';
  if (!cafeId) { const g = await getJson(`https://apis.naver.com/cafe-web/cafe2/CafeGateInfo.json?cluburl=${encodeURIComponent(club)}`); const v = g.message.result.cafeInfoView; cafeId = v.cafeId; cafeName = v.cafeName; }
  const url = /^\d+$/.test(String(club)) ? `https://cafe.naver.com/f-e/cafes/${cafeId}/articles/${articleId}` : `https://cafe.naver.com/${club}/${articleId}`;
  const r = await fetch(`https://apis.naver.com/cafe-web/cafe-articleapi/v2.1/cafes/${cafeId}/articles/${articleId}?useCafeId=true&requestFrom=A`, { headers: { 'User-Agent': UA, Referer: url } });
  const j = await r.json().catch(() => ({})), res = j.result || {};
  if (res.errorCode || !res.article) {
    return { title: (res.more && res.more.cafeName) || cafeName || '네이버 카페 글', author: '', date: '', image: '', text: '', comments: [], url, limited: res.reason ? `${res.reason} — 카페 회원 전용 글이라 본문·댓글을 가져올 수 없습니다. 공개 글 링크를 넣거나 내용을 직접 붙여넣으세요.` : '카페 글을 찾을 수 없습니다.' };
  }
  const a = res.article, items = ((res.comments && res.comments.items) || []).filter(c => !c.isDeleted && c.content);
  return { title: a.subject, author: (a.writer && a.writer.nick) || '', date: iso(a.writeDate), image: '', text: cut(strip(a.contentHtml), MAX_BODY), comments: items.slice(0, MAX_COMMENTS).map(c => ({ author: (c.writer && c.writer.nick) || '', text: cut(c.content, MAX_C), date: iso(c.updateDate) })), url, extra: { cafe: (res.cafe && res.cafe.name) || cafeName, views: a.readCount, commentCount: a.commentCount } };
}
async function naverLive({ id }) {
  const b = await getJson(`https://apis.naver.com/live_commerce_web/viewer_api_web/v1/broadcast/${id}`), comments = [];
  try {
    let last = '';
    for (let i = 0; i < 5 && comments.length < MAX_COMMENTS; i++) {
      const j = await getJson(`https://apis.naver.com/live_commerce_web/viewer_api_web/v1/broadcast/${id}/replays/comments?size=100${last ? '&lastCommentNo=' + last : ''}`);
      for (const c of j.comments || []) if (c.message && c.commentType !== 'NOTICE') comments.push({ author: c.nickname || '', text: cut(c.message, MAX_C), date: iso(c.createdAt ? c.createdAt + '+09:00' : '') });
      if (!j.hasNext || !j.lastCommentNo || String(j.lastCommentNo) === last) break; last = String(j.lastCommentNo);
    }
  } catch { /* 진행 중 라이브 등 채팅 다시보기가 없는 경우 */ }
  const products = (b.shoppingProducts || []).slice(0, 5).map(p => p.name).filter(Boolean);
  return { title: b.title, author: b.nickname || '', date: iso((b.startDate || b.expectedStartDate) + '+09:00'), image: b.standByImage || '', text: cut([b.description, products.length ? '판매 상품: ' + products.join(', ') : ''].filter(Boolean).join('\n'), MAX_BODY), comments: comments.filter(c => !/^#\S+$/.test(c.text)), url: `https://view.shoppinglive.naver.com/replays/${id}`, extra: { status: b.status } };
}
async function instagram({ code }, raw, env) {
  const url = `https://www.instagram.com/p/${code}/`;
  // 1) 공식 Graph API: 우리 비즈니스 계정의 게시물이면 캡션·댓글 전체
  if (env && env.META_ACCESS_TOKEN && env.IG_USER_ID) {
    try {
      const v = env.META_API_VERSION || 'v21.0', H = { Authorization: 'Bearer ' + env.META_ACCESS_TOKEN };
      let next = `https://graph.facebook.com/${v}/${env.IG_USER_ID}/media?fields=id,permalink&limit=100`, mid = null;
      for (let i = 0; i < 5 && next && !mid; i++) { const j = await (await fetch(next, { headers: H })).json(); mid = ((j.data || []).find(m => (m.permalink || '').includes('/' + code)) || {}).id; next = j.paging && j.paging.next; }
      if (mid) {
        const m = await (await fetch(`https://graph.facebook.com/${v}/${mid}?fields=${encodeURIComponent('caption,username,timestamp,like_count,comments_count,media_url,thumbnail_url,permalink,comments.limit(100){text,username,timestamp}')}`, { headers: H })).json();
        if (!m.error) return { title: '@' + m.username + ' 인스타그램 게시물', author: m.username, date: iso(m.timestamp), image: m.thumbnail_url || m.media_url || '', text: cut(m.caption, MAX_BODY), comments: ((m.comments && m.comments.data) || []).map(c => ({ author: c.username, text: cut(c.text, MAX_C), date: iso(c.timestamp) })), url: m.permalink || url, extra: { likes: m.like_count, commentCount: m.comments_count, via: 'Graph API' } };
      }
    } catch { /* 미리보기로 대체 */ }
  }
  // 2) 공개 링크 미리보기(og 메타): 캡션 · 좋아요 · 댓글 수
  const html = await (await get(url, { headers: { 'User-Agent': BOT } })).text();
  const desc = meta(html, 'og:description') || meta(html, 'description'), title = meta(html, 'og:title');
  if (!desc && !title) throw new Error('인스타그램이 이 게시물의 공개 정보를 주지 않았습니다 (비공개·삭제·로그인 필요). 관리 › 인스타그램 연동(Graph API) 후 다시 수집하세요.');
  const m = /^([\d,.]+[KkMm]?)\s*likes?,\s*([\d,.]+[KkMm]?)\s*comments?\s*-\s*([^\s]+)\s+on\s+([^:]+):\s*["“]?([\s\S]*?)["”]?\.?$/.exec(desc) || /좋아요\s*([\d,.]+)\D+댓글\s*([\d,.]+)[^-]*-\s*([^\s]+)[^:]*:\s*["“]?([\s\S]*?)["”]?$/.exec(desc);
  const caption = m ? m[m.length - 1] : (/[:：]\s*["“]([\s\S]*)["”]/.exec(title) || [])[1] || desc;
  return { title: title || '인스타그램 게시물', author: m ? m[3] : (/^(.+?)\s+on Instagram/.exec(title) || [])[1] || '', date: m && m.length === 6 ? iso(m[4]) : '', image: meta(html, 'og:image'), text: cut(caption, MAX_BODY), comments: [], url, extra: m ? { likes: m[1], commentCount: m[2], via: '공개 미리보기' } : { via: '공개 미리보기' }, limited: '인스타그램은 공개 미리보기로 캡션·좋아요·댓글 수만 가져옵니다. 댓글 본문은 우리 비즈니스 계정 게시물이면 Graph API 연동 시 수집됩니다.' };
}
async function web(raw, ig) {
  const r = await get(raw, ig ? { headers: { 'User-Agent': BOT } } : {}), html = await r.text();
  const body = strip((/<article[\s\S]*?<\/article>/i.exec(html) || /<main[\s\S]*?<\/main>/i.exec(html) || /<body[\s\S]*<\/body>/i.exec(html) || [html])[0]);
  return { title: meta(html, 'og:title') || strip((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) || [])[1]), author: meta(html, 'author') || meta(html, 'og:site_name'), date: iso(meta(html, 'article:published_time')), image: meta(html, 'og:image'), text: cut(ig ? meta(html, 'og:description') : (body.length > 80 ? body : meta(html, 'og:description') || body), MAX_BODY), comments: [], url: r.url || raw };
}

async function igProfile(url) { // 프로필은 리뷰가 아니라 계정 정보 → 평판 언급 통계에서 제외
  const x = await web(url, true), m = /([\d.,]+[KkMm만천]?)\s*(?:Followers|팔로워)[^\d]*([\d.,]+[KkMm만천]?)\s*(?:Following|팔로잉)[^\d]*([\d.,]+[KkMm만천]?)\s*(?:Posts|게시물)/i.exec(x.text) || /(?:팔로워|Followers)\s*([\d.,]+[KkMm만천]?)\D+(?:팔로잉|Following)\s*([\d.,]+[KkMm만천]?)\D+(?:게시물|Posts)\s*([\d.,]+[KkMm만천]?)/i.exec(x.text);
  return { ...x, author: (/@([A-Za-z0-9._]+)/.exec(x.title) || [])[1] || '', extra: { profile: true, ...(m ? { followers: m[1], following: m[2], posts: m[3] } : {}) }, limited: '인스타그램 프로필 링크는 계정 정보(팔로워·게시물 수)만 가져오며 평판 언급으로 세지 않습니다. 후기·댓글을 분석하려면 게시물 링크(instagram.com/p/… 또는 /reel/…)를 넣으세요.' };
}

// 링크 1개 수집 → 감성까지 붙여 반환
export async function collect(raw, env) {
  let url = String(raw || '').trim(); if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
  let d = detect(url);
  if (d.type === 'invalid') throw new Error('올바른 링크가 아닙니다');
  if (d.type === 'short') { const r = await get(url); url = r.url; d = detect(url); }
  const fn = { naver_blog: () => naverBlog(d), naver_cafe: () => naverCafe(d), naver_live: () => naverLive(d), youtube: () => youtube(d, env), instagram: () => instagram(d, url, env), instagram_profile: () => igProfile(url) }[d.type] || (() => web(url));
  const x = await fn();
  const comments = (x.comments || []).map(withS), body = pick3(sentiment([x.title, x.text].join('\n')));
  const cnt = { 긍정: 0, 부정: 0, 중립: 0 }; comments.forEach(c => cnt[c.label]++);
  // 종합: 본문(작성자 의견) 가중 3 + 댓글
  const all = body.score * 3 + comments.reduce((s, c) => s + c.score, 0), overall = comments.length ? all / (3 + comments.length) : body.score;
  return { source: d.type === 'instagram_profile' ? 'instagram' : d.type, sourceName: SOURCE_NAME[d.type] || '웹페이지', url: x.url || url, input: String(raw).trim(), title: cut(x.title, 200), author: x.author || '', date: x.date || '', image: x.image || '', text: x.text || '', body, comments, counts: cnt, overall: { score: +overall.toFixed(2), label: overall >= .2 ? '긍정' : overall <= -.2 ? '부정' : '중립' }, extra: x.extra || {}, limited: x.limited || '', at: new Date().toISOString(), engine: 'lexicon' };
}
export { get, meta, unent, UA, BOT };
