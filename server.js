// 위플랫폼 스튜디오 백엔드 — 인증 · 상태 저장 · 외부 API 어댑터
// 실행: node studio/server.js   (환경변수는 studio/README.md 참고)
require('dotenv').config();
const express = require('express');
const cookieSession = require('cookie-session');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PORT = +process.env.STUDIO_PORT || 3300;
const DATA_FILE = process.env.STUDIO_DATA_FILE || path.join(__dirname, '..', 'data', 'studio.json');
const PROD = process.env.NODE_ENV === 'production';
const SECRET = process.env.STUDIO_SESSION_SECRET || (PROD ? null : 'dev-only-secret');
if (!SECRET) { console.error('[studio] STUDIO_SESSION_SECRET 이 필요합니다.'); process.exit(1); }

// ---------- 사용자 (비밀번호는 환경변수에서만 읽고 메모리에는 scrypt 해시로 보관) ----------
const USERS = {};
// 기본 계정: 비밀번호 평문은 저장하지 않고 scrypt 해시만 보관. 환경변수(STUDIO_PW_*)를 설정하면 그 비밀번호로 대체된다.
const DEFAULT_CRED = {
  weplatform01: ['d50bfa08eaeb9abc782c8431a048d9a6', '9e810de6ba611bd4ffab225b6566e4faec4c8bad0a2c334302fccda289cf4b7c'],
  bobw01: ['73072c6bbd78dfd584ebcac3131b2a74', '3671012ef6c99fef7ef50be042ef6f51cfa268bc2ae0953895c28e3bd7b55f53'],
};
function addUser(id, envName, role, name, brands) {
  const pw = process.env[envName]; let salt, hash;
  if (pw) { salt = crypto.randomBytes(16); hash = crypto.scryptSync(pw, salt, 32); }
  else { salt = Buffer.from(DEFAULT_CRED[id][0], 'hex'); hash = Buffer.from(DEFAULT_CRED[id][1], 'hex'); }
  USERS[id] = { id, role, name, brands, salt, hash };
}
addUser('weplatform01', 'STUDIO_PW_WEPLATFORM01', 'staff', '위플랫폼 직원');
addUser('bobw01', 'STUDIO_PW_BOBW01', 'client', 'B&W 고객사', ['bw']);
const checkPw = (u, pw) => u && crypto.timingSafeEqual(crypto.scryptSync(String(pw), u.salt, 32), u.hash);

// ---------- 저장소 (JSON 파일, 원자적 쓰기) ----------
const DEFAULT_STATE = {
  brands: [
    { id: 'bo', name: 'Bang & Olufsen (B&O)', kw: ['뱅앤올룹슨', '베오플레이', '프리미엄 스피커'] },
    { id: 'bw', name: 'Bowers & Wilkins', kw: ['바워스앤윌킨스', '헤드폰 추천', '하이파이 스피커'] },
  ],
  platforms: {}, adAccounts: {}, influencers: [], tpl: null, competitors: [], lib: [], events: [], kwHist: [], camps: [], ugc: {}, social: {}, thr: 2, assignees: ['김담당', '이담당', '박담당'], noti: [], inboxState: {}, rep: [], icats: [], idb: {}, htag: {},
};
const STAFF_KEYS = Object.keys(DEFAULT_STATE);
const CLIENT_KEYS = ['influencers', 'tpl', 'lib', 'events', 'camps', 'ugc', 'noti', 'inboxState', 'kwHist', 'rep', 'idb', 'htag', 'platforms', 'brands', 'competitors']; // 고객사가 쓸 수 있는 키
let state = (() => { try { return { ...DEFAULT_STATE, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch { return JSON.parse(JSON.stringify(DEFAULT_STATE)); } })();
const remote = () => global.__studioRemote && global.__studioRemote.ok ? global.__studioRemote : null;
const rTimers = {};
function remoteSave(name, file) { // 보관소에 5초 모아서 저장
  const r = remote(); if (!r) return; clearTimeout(rTimers[name]);
  rTimers[name] = setTimeout(() => { try { r.persist.putObject(r.persist.k('studio-' + name + '.json'), fs.readFileSync(file)).catch(e => console.error('[studio] 보관소 저장 실패', name, e.message)); } catch (e) { console.error(e.message); } }, 5000);
}
let writing = null;
function persist() {
  clearTimeout(writing);
  writing = setTimeout(() => {
    try { fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true }); const tmp = DATA_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, DATA_FILE); remoteSave('state', DATA_FILE); } catch (e) { console.error('[studio] 저장 실패', e.message); }
  }, 200);
}
const viewFor = (u) => u.role === 'staff' ? state : { ...state, brands: state.brands.filter(b => u.brands.includes(b.id)), rep: (state.rep || []).filter(r => u.brands.includes(r.b)), influencers: (state.influencers || []).filter(r => u.brands.includes(r.b)), adAccounts: {}, competitors: (state.competitors || []).filter(c => u.brands.includes(c.b)), platforms: Object.fromEntries(Object.entries(state.platforms || {}).filter(([k]) => u.brands.includes(k))) };
// 고객사 저장 범위: 자기 브랜드 몫만 바꾸고 나머지는 그대로 둔다
const ownB = (u, id) => (u.brands || []).includes(id);
function clientMerge(k, v, st, u) {
  if (k === 'influencers' || k === 'rep') return (st[k] || []).filter(r => !ownB(u, r.b)).concat((Array.isArray(v) ? v : []).filter(r => r && ownB(u, r.b)));
  if (k === 'platforms') { const out = { ...(st.platforms || {}) };
    for (const id of u.brands) { const p = (v || {})[id]; if (p && typeof p === 'object') out[id] = Object.fromEntries(Object.entries(p).filter(([, x]) => typeof x === 'string').slice(0, 30).map(([q, x]) => [String(q).slice(0, 40), x.trim().slice(0, 500)])); }
    return out; }
  if (k === 'brands') { const mine = new Map((Array.isArray(v) ? v : []).filter(b => b && ownB(u, b.id)).map(b => [b.id, b]));
    return (st.brands || DEFAULT_STATE.brands).map(b => mine.has(b.id) ? { ...b, kw: (mine.get(b.id).kw || []).filter(x => typeof x === 'string').map(x => x.trim().slice(0, 50)).filter((x, i, a) => x && a.indexOf(x) === i).slice(0, 30) } : b); }
  if (k === 'competitors') return (st.competitors || []).filter(c => !ownB(u, c.b)).concat((Array.isArray(v) ? v : []).filter(c => c && ownB(u, c.b)).map(c => ({ name: String(c.name || '').slice(0, 60), url: String(c.url || '').slice(0, 500), b: c.b })));
  return v;
}
const compOver = list => { const n = {}; for (const c of list || []) n[c.b || ''] = (n[c.b || ''] || 0) + 1; return Object.values(n).some(x => x > 10); };


// ---------- 앱 ----------
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(cookieSession({ name: 'wps', keys: [SECRET], maxAge: 12 * 3600e3, httpOnly: true, sameSite: 'lax', secure: PROD }));
app.use((req, res, next) => { // 상태 변경 요청은 같은 출처에서만 (CSRF 방어)
  if (req.method !== 'GET' && req.get('origin') && new URL(req.get('origin')).host !== req.get('host')) return res.status(403).json({ error: 'origin' });
  next();
});

const fails = new Map();
app.post('/api/login', (req, res) => {
  const ip = req.ip, f = fails.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - f.t > 15 * 60e3) { f.n = 0; f.t = Date.now(); }
  if (f.n >= 8) return res.status(429).json({ error: '시도가 너무 많습니다. 잠시 후 다시 시도하세요.' });
  const { id, password } = req.body || {}, u = USERS[id];
  if (!u || !checkPw(u, password)) { f.n++; fails.set(ip, f); return res.status(401).json({ error: 'ID 또는 비밀번호가 올바르지 않습니다.' }); }
  fails.delete(ip); req.session = { id: u.id }; res.json({ id: u.id, role: u.role, name: u.name, brands: u.brands || null });
});
app.post('/api/logout', (req, res) => { req.session = null; res.json({ ok: true }); });
const auth = (req, res, next) => { const u = USERS[req.session && req.session.id]; if (!u) return res.status(401).json({ error: 'login' }); req.user = u; next(); };
const staff = (req, res, next) => req.user.role === 'staff' ? next() : res.status(403).json({ error: 'staff only' });
app.get('/api/me', auth, (req, res) => { const u = req.user; res.json({ id: u.id, role: u.role, name: u.name, brands: u.brands || null }); });

app.get('/api/state', auth, (req, res) => res.json(viewFor(req.user)));
app.put('/api/state/:key', auth, (req, res) => {
  const k = req.params.key, u = req.user;
  if (!STAFF_KEYS.includes(k) || (u.role === 'client' && !CLIENT_KEYS.includes(k))) return res.status(403).json({ error: 'forbidden key' });
  if (!('value' in (req.body || {}))) return res.status(400).json({ error: 'value required' });
  if (u.role === 'client') req.body.value = clientMerge(k, req.body.value, state, u); // 고객사는 자기 브랜드 몫만 수정
  if (k === 'competitors' && compOver(req.body.value)) return res.status(400).json({ error: '경쟁사는 브랜드별 최대 10개' });
  state[k] = req.body.value; persist(); res.json({ ok: true });
});

// ---------- 평판·리뷰: 링크 실데이터 수집 + 감성 분석 (Worker와 같은 모듈 사용) ----------
const repMod = import('./worker/rep.mjs');
const brandMod = import('./worker/brand.mjs');
app.post('/api/rep/search', auth, async (req, res) => { try { res.json(await (await brandMod).brandSearch(req.body || {}, envx())); } catch (e) { res.status(400).json({ error: e.message }); } });
app.post('/api/rep/collect', auth, async (req, res) => {
  const list = [...new Set(((req.body || {}).urls || []).map(x => String(x).trim()).filter(Boolean))].slice(0, 5);
  if (!list.length) return res.status(400).json({ error: 'urls required' });
  const { collect } = await repMod;
  res.json({ rows: await Promise.all(list.map(x => collect(x, envx()).then(r => ({ ok: true, ...r }), e => ({ ok: false, input: x, error: e.message })))) });
});

// ---------- 외부 API 어댑터 ----------
const env = n => process.env[n] || '';
const collectors = { meta: require('./collectors/meta'), naver: require('./collectors/naver'), google: require('./collectors/google') };
const CH_NAME = { naver: '네이버', google: '구글', meta: '메타' };
const INTEGRATIONS = {
  naver: () => !!(env('NAVER_SEARCHAD_KEY') && env('NAVER_SEARCHAD_SECRET') && env('NAVER_SEARCHAD_CUSTOMER')),
  google: () => collectors.google.configured(), meta: () => collectors.meta.configured(), ga4: () => !!env('GA4_PROPERTY_ID'),
  higgs: () => !!env('HIGGSFIELD_API_KEY'), slack: () => !!env('SLACK_WEBHOOK_URL'), kakao: () => !!env('KAKAO_ALIMTALK_KEY'),
};
const igMod = import('./worker/ig.mjs'), snsMod = import('./worker/sns.mjs');
app.get('/api/integrations', auth, async (req, res) => res.json({ brandCh: (await brandMod).brandCaps(envx()), metaSrc: envx().META_SRC, metaAt: envx().META_AT || '', naverSrc: envx().NAVER_SRC, naverAt: envx().NAVER_AT || '', ...(await igMod).igCaps(envx()), ...(await snsMod).snsCaps(envx()), ...Object.fromEntries(Object.entries(INTEGRATIONS).map(([k, f]) => [k, f()])) }));
// ---------- 인스타그램 발굴(검색어·링크 → 실제 계정) · 발송 (Worker와 같은 모듈) ----------
app.post('/api/ig/resolve', auth, async (req, res) => { try { res.json(await (await igMod).igResolve((req.body || {}).links, '링크', 12, envx())); } catch (e) { res.status(502).json({ error: e.message }); } });
app.get('/api/ig/discover', auth, async (req, res) => { try { res.json(await (await igMod).igDiscover(req.query.q, envx())); } catch (e) { res.status(400).json({ error: e.message }); } });
app.get('/api/ig/metacheck', auth, async (req, res) => res.json(await (await igMod).metaCheck(envx())));
app.post('/api/ig/category', auth, async (req, res) => { try { res.json(await (await igMod).igCategory(req.body || {}, envx())); } catch (e) { res.status(400).json({ error: e.message }); } });
app.post('/api/sns/resolve', auth, async (req, res) => { try { res.json(await (await snsMod).snsResolve((req.body || {}).links, envx())); } catch (e) { res.status(502).json({ error: e.message }); } });
app.get('/api/sns/discover', auth, async (req, res) => { try { res.json(await (await snsMod).snsDiscover(req.query.q, req.query.ch || 'instagram', envx())); } catch (e) { res.status(400).json({ error: e.message }); } });
// 관리 화면에서 넣은 Meta 토큰 (화면으로 돌려주지 않음) — Worker의 KV 'cfg:meta'와 같은 역할
const META_FILE = DATA_FILE.replace(/\.json$/, '') + '-meta.json';
let metaCfg = (() => { try { return JSON.parse(fs.readFileSync(META_FILE, 'utf8')); } catch { return {}; } })();
const NAVER_FILE = DATA_FILE.replace(/\.json$/, '') + '-naver.json';
let naverCfg = (() => { try { return JSON.parse(fs.readFileSync(NAVER_FILE, 'utf8')); } catch { return {}; } })();
const naverEnv = () => naverCfg.id ? { NAVER_CLIENT_ID: naverCfg.id, NAVER_CLIENT_SECRET: naverCfg.secret, NAVER_SRC: 'ui', NAVER_AT: naverCfg.at || '' } : { NAVER_SRC: process.env.NAVER_CLIENT_ID ? 'secret' : '' };
function envx() { return { ...envm(), ...naverEnv() }; }
function envm() { return metaCfg.token ? { ...process.env, META_ACCESS_TOKEN: metaCfg.token, IG_USER_ID: metaCfg.igUserId || process.env.IG_USER_ID, META_SRC: 'ui', META_AT: metaCfg.at || '' } : { ...process.env, META_SRC: process.env.META_ACCESS_TOKEN ? 'secret' : '' }; }
app.post('/api/settings/meta', auth, staff, async (req, res) => { const b = req.body || {}, r = await (await igMod).metaVerify(b.token, b.igUserId || envx().IG_USER_ID, envx()); if (!r.ok) return res.status(400).json(r);
  metaCfg = { token: String(b.token).trim(), igUserId: r.igUserId, at: new Date().toISOString() }; fs.mkdirSync(path.dirname(META_FILE), { recursive: true }); fs.writeFileSync(META_FILE, JSON.stringify(metaCfg), { mode: 0o600 }); res.json(r); });
app.post('/api/settings/naver', auth, staff, async (req, res) => { const b = req.body || {}, r = await (await igMod).naverVerify(b.id, b.secret); if (!r.ok) return res.status(400).json(r);
  naverCfg = { id: String(b.id).trim(), secret: String(b.secret).trim(), at: new Date().toISOString() }; fs.mkdirSync(path.dirname(NAVER_FILE), { recursive: true }); fs.writeFileSync(NAVER_FILE, JSON.stringify(naverCfg), { mode: 0o600 }); res.json(r); });
app.delete('/api/settings/naver', auth, staff, (req, res) => { naverCfg = {}; try { fs.unlinkSync(NAVER_FILE); } catch { } res.json({ ok: true }); });
app.delete('/api/settings/meta', auth, staff, (req, res) => { metaCfg = {}; try { fs.unlinkSync(META_FILE); } catch { } res.json({ ok: true }); });
app.post('/api/ig/send', auth, staff, async (req, res) => { try { res.json(await (await igMod).igSend(req.body || {}, envx())); } catch (e) { res.status(400).json({ error: e.message }); } });

// 네이버 검색광고 키워드 도구: 월간 PC+모바일 검색수, 경쟁도
app.get('/api/keywords', auth, async (req, res) => {
  const q = String(req.query.q || '').trim().replace(/\s+/g, '');
  if (!q) return res.status(400).json({ error: 'q required' });
  if (!INTEGRATIONS.naver()) return res.status(501).json({ error: 'naver not configured' });
  try {
    const ts = String(Date.now()), p = '/keywordstool', sig = crypto.createHmac('sha256', env('NAVER_SEARCHAD_SECRET')).update(`${ts}.GET.${p}`).digest('base64');
    const r = await fetch(`https://api.searchad.naver.com${p}?hintKeywords=${encodeURIComponent(q)}&showDetail=1`, { headers: { 'X-Timestamp': ts, 'X-API-KEY': env('NAVER_SEARCHAD_KEY'), 'X-Customer': env('NAVER_SEARCHAD_CUSTOMER'), 'X-Signature': sig } });
    if (!r.ok) return res.status(502).json({ error: 'naver ' + r.status });
    const j = await r.json(), n = v => (typeof v === 'number' ? v : 0); // "< 10" 문자열은 0 처리
    res.json({ source: 'naver', rows: (j.keywordList || []).slice(0, 10).map(x => ({ kw: x.relKeyword, pc: n(x.monthlyPcQcCnt), mobile: n(x.monthlyMobileQcCnt), avgClick: x.monthlyAvePcClkCnt + x.monthlyAveMobileClkCnt, comp: x.compIdx })) });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

// 긴급 VOC 알림 (Slack). 카카오 알림톡은 키 발급 후 같은 형태로 추가
app.post('/api/notify', auth, async (req, res) => {
  const { channel, text } = req.body || {};
  if (channel !== 'Slack') return res.status(501).json({ error: channel + ' not configured' });
  if (!INTEGRATIONS.slack()) return res.status(501).json({ error: 'slack not configured' });
  try { const r = await fetch(env('SLACK_WEBHOOK_URL'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: String(text).slice(0, 1500) }) }); res.status(r.ok ? 200 : 502).json({ ok: r.ok }); }
  catch (e) { res.status(502).json({ error: e.message }); }
});

// 힉스필드 이미지/영상 생성 — 공식 API 명세 확인 후 이 자리에 구현 (키는 서버에서만 사용)
app.post('/api/generate/:kind', auth, staff, (req, res) => res.status(501).json({ error: INTEGRATIONS.higgs() ? 'higgsfield adapter not implemented' : 'higgsfield not configured' }));

// ---------- 광고 지표 수집 ----------
// 저장 형식: rows = [{ b:브랜드id, ch:'네이버', d:'YYYY-MM-DD', cr:소재, imp, clk, spend, conv, rev }]
const ADS_FILE = DATA_FILE.replace(/.json$/, '') + '-ads.json';
let ads = (() => { try { return JSON.parse(fs.readFileSync(ADS_FILE, 'utf8')); } catch { return { rows: [], status: {} }; } })();
const saveAds = () => { try { fs.mkdirSync(path.dirname(ADS_FILE), { recursive: true }); fs.writeFileSync(ADS_FILE + '.tmp', JSON.stringify(ads)); fs.renameSync(ADS_FILE + '.tmp', ADS_FILE); remoteSave('ads', ADS_FILE); } catch (e) { console.error('[studio] 광고 저장 실패', e.message); } };
const iso = d => d.toISOString().slice(0, 10);
let syncing = false;
async function syncAds(days) {
  if (syncing) return { busy: true }; syncing = true; const results = [];
  try {
    const until = iso(new Date()), since = iso(new Date(Date.now() - days * 864e5));
    for (const b of state.brands) for (const [key, col] of Object.entries(collectors)) {
      const acct = (state.adAccounts[b.id] || {})[key]; if (!acct || !col.configured()) continue;
      const tag = b.id + '/' + key;
      try {
        const rows = await col.fetchDaily(acct, since, until);
        ads.rows = ads.rows.filter(r => !(r.b === b.id && r.ch === CH_NAME[key] && r.d >= since && r.d <= until)); // 기간 내 기존 값 교체
        for (const r of rows) ads.rows.push({ b: b.id, ch: CH_NAME[key], ...r });
        ads.status[tag] = { ok: true, at: new Date().toISOString(), rows: rows.length }; results.push({ tag, ok: true, rows: rows.length });
      } catch (e) { ads.status[tag] = { ok: false, at: new Date().toISOString(), error: e.message }; results.push({ tag, ok: false, error: e.message }); console.error('[studio] 수집 실패', tag, e.message); }
    }
    const cut = iso(new Date(Date.now() - 400 * 864e5)); ads.rows = ads.rows.filter(r => r.d >= cut); saveAds();
  } finally { syncing = false; }
  return { results };
}
app.get('/api/ads', auth, (req, res) => {
  const ok = new Set(viewFor(req.user).brands.map(b => b.id));
  res.json({ rows: ads.rows.filter(r => ok.has(r.b)), status: req.user.role === 'staff' ? ads.status : undefined });
});
app.post('/api/ads/sync', auth, staff, async (req, res) => res.json(await syncAds(Math.min(+req.body.days || 7, 365))));
if (process.env.STUDIO_AUTO_SYNC !== 'false') { // 기동 5초 후 최근 90일(첫 수집), 이후 6시간마다 최근 7일(전환 지연 보정)
  setTimeout(() => syncAds(90).catch(e => console.error(e)), 5000);
  setInterval(() => syncAds(7).catch(e => console.error(e)), 6 * 3600e3).unref();
}

app.get('/api/health', (req, res) => res.json({ ok: true }));
const PUBLIC = new Set(['index.html', 'app.js', 'data.js', 'style.css']); // 서버 소스·데이터는 절대 노출하지 않음
app.get(['/', '/:f'], (req, res, next) => { const f = req.params.f || 'index.html'; if (!PUBLIC.has(f)) return next(); res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(__dirname, 'public', f)); });
app.use('/api', (req, res) => res.status(404).json({ error: 'not found' }));

app.listen(PORT, () => console.log(`[studio] http://localhost:${PORT}`));
