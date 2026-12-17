/* 위플랫폼 스튜디오 – 프로토타입 SPA (서버 없음, 상태는 localStorage) */
const KEY = 'wps_state_v1';
const defaults = () => ({
  brands: JSON.parse(JSON.stringify(DEFAULT_BRANDS)), sel: 'all', platforms: {}, competitors: [], lib: [], events: [],
  kwHist: [], camps: [], influencers: [], tpl: null, ugc: {}, apis: {}, social: {}, thr: 2, assignees: ['김담당', '이담당', '박담당'], noti: [], inboxState: {}, rep: [], period: 'month',
});
let S = (() => { try { return { ...defaults(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return defaults(); } })();
const LOCAL_UI = { sel: S.sel, period: S.period };
let MODE = 'local', SENT = {}, ROLE = 'staff', saveT;
const CLIENT_KEYS = ['lib', 'events', 'camps', 'ugc', 'noti', 'inboxState', 'kwHist', 'rep', 'idb', 'htag', 'platforms', 'brands', 'competitors'], UI_KEYS = ['sel', 'period'];
async function api(path, opt = {}) {
  let r; try { r = await fetch('/api/' + path, { ...opt, headers: { 'Content-Type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined }); } catch { throw Object.assign(new Error('서버에 연결할 수 없습니다 — 서버가 꺼져 있거나 네트워크가 끊겼습니다. 운영 주소에서 다시 시도하세요.'), { status: 0 }); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || r.status), { status: r.status }); return j;
}
function syncServer() { // 바뀐 키만 서버에 저장 (고객사는 허용된 키만)
  clearTimeout(saveT);
  saveT = setTimeout(async () => {
    for (const k of Object.keys(S)) {
      if (UI_KEYS.includes(k) || k === 'apis' || (ROLE === 'client' && !CLIENT_KEYS.includes(k))) continue;
      const v = JSON.stringify(S[k]); if (SENT[k] === v) continue;
      try { await api('state/' + k, { method: 'PUT', body: { value: S[k] } }); SENT[k] = v; } catch (e) { toast('서버 저장 실패: ' + e.message); }
    }
  }, 300);
}
const save = () => {
  try { localStorage.setItem(KEY, JSON.stringify(MODE === 'server' ? Object.fromEntries(UI_KEYS.map(k => [k, S[k]])) : S)); } catch { }
  if (MODE === 'server') syncServer();
  window.__extraBrands = S.brands.filter(b => !DEFAULT_BRANDS.some(d => d.id === b.id)).map(b => b.id); };
window.__extraBrands = S.brands.filter(b => !DEFAULT_BRANDS.some(d => d.id === b.id)).map(b => b.id);
let USER = null, PAGE = 'dash', CAL = new Date(new Date().getFullYear(), new Date().getMonth(), 1), SUB = {};

const NAV = [
  ['', '대시보드'], ['dash', '대시보드'],
  ['grp', '콘텐츠 제작'], ['img', '이미지 생성'], ['vid', '영상 생성'], ['lib', '라이브러리'],
  ['grp', '소셜미디어 관리'], ['cal', '캘린더·캠페인'], ['comp', '경쟁사 모니터링'],
  ['grp', '인플루언서'], ['ifind', '인플루언서 발굴·등록'], ['icamp', '컨택 관리'],
  ['grp', '평판'], ['rep', '브랜드 관리'],
  ['grp', '관리'], ['admin', '관리'],
].filter(x => x[0] !== '');
const TITLES = Object.fromEntries(NAV.filter(x => x[0] !== 'grp').map(x => [x[0], x[1]]));

// ---------- 공통 ----------
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 2600); };
const today = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate()); };
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const brandName = id => id === 'all' ? '전체 브랜드' : (S.brands.find(b => b.id === id) || {}).name || id;
const curBrand = () => S.sel;
const delta = (a, b) => { if (!b) return ''; const d = a / b - 1; return `<small class="${d >= 0 ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d * 100).toFixed(1)}%</small>`; };
function line(vals, color = 'var(--pri)') {
  const mx = Math.max(...vals), mn = Math.min(...vals), W = 400, H = 100, sx = W / (vals.length - 1 || 1);
  const pts = vals.map((v, i) => `${(i * sx).toFixed(1)},${(H - 8 - ((v - mn) / ((mx - mn) || 1)) * (H - 16)).toFixed(1)}`).join(' ');
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polyline fill="none" stroke="${color}" stroke-width="2.5" vector-effect="non-scaling-stroke" points="${pts}"/></svg>`;
}
const bar = (v, mx, c) => `<div class="bar"><i style="width:${Math.min(100, v / mx * 100)}%;${c ? 'background:' + c : ''}"></i></div>`;
const table = (heads, rows, cls = '') => `<div class="tbl-w"><table class="${cls}"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const tabs = (key, opts, cur) => `<div class="tabs">${opts.map(([v, l]) => `<button class="btn sm ${cur === v ? 'on' : ''}" data-act="sub" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`;
const sub = (k, d) => SUB[k] ?? d;
function wrap(txt, ctx, maxW) {
  const out = []; let line = '';
  for (const ch of String(txt)) { if (ch === '\n') { out.push(line); line = ''; continue; } const t = line + ch; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = ch; } else line = t; }
  if (line) out.push(line); return out;
}
const GRADS = [['#1b2a6b', '#6b4bd6'], ['#0f4c5c', '#2fa88a'], ['#5c1a3a', '#e0613b'], ['#232526', '#5b6577']];
function drawCard(cv, i, text, W, H, brand, sub2) {
  const c = cv.getContext('2d'); cv.width = W; cv.height = H;
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, GRADS[i % 4][0]); g.addColorStop(1, GRADS[i % 4][1]);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  c.fillStyle = 'rgba(255,255,255,.08)'; c.beginPath(); c.arc(W * .85, H * .15, Math.min(W, H) * .3, 0, 7); c.fill();
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
  const fs = Math.round(Math.min(W, H) * (W < H ? .075 : .06)); c.font = `700 ${fs}px "Malgun Gothic",sans-serif`;
  const ls = wrap(text, c, W * .8), lh = fs * 1.4, y0 = H / 2 - (ls.length - 1) * lh / 2;
  ls.forEach((l, k) => c.fillText(l, W / 2, y0 + k * lh));
  c.font = `400 ${Math.round(fs * .45)}px "Malgun Gothic",sans-serif`; c.fillStyle = 'rgba(255,255,255,.75)';
  c.fillText(sub2 || '', W / 2, H * .08); c.fillText(brand || '', W / 2, H * .94);
}
function thumb(cv) { const t = document.createElement('canvas'); t.width = 135; t.height = Math.round(135 * cv.height / cv.width); t.getContext('2d').drawImage(cv, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', .6); }
const reviewHtml = r => r.ok ? '<div class="ok-box">✔ 카피 품질·정책 검수 통과</div>' : `<div class="bad-box">${r.issues.map(i => `⚠ <b>${esc(i.word)}</b> — ${esc(i.msg)}`).join('<br>')}${r.issues.length && r.quality.length ? '<br>' : ''}${r.quality.map(q => '✎ ' + esc(q)).join('<br>')}</div>`;

// ---------- 1. 대시보드 ----------
function vDash() {
  const b = curBrand(), p = sub('period', S.period), name = brandName(b);
  const per = { day: '일간', week: '주간', month: '월간' }[p];
  const totals = i => { const rows = CHANNELS.map(c => bucket(b, c, p, i)); return agg(rows.map(r => ({ imp: r.imp, clk: r.clk, spend: r.spend, conv: r.conv, rev: r.rev }))); };
  const cur = totals(0), prv = totals(1);
  const kpi = (l, v, a, b2) => `<div class="kpi"><small>${l}</small><b>${v}</b>${delta(a, b2)}</div>`;
  const chRows = CHANNELS.map(c => { const x = bucket(b, c, p, 0); return [c, fmt(x.spend), fmt(x.rev), x.roas.toFixed(2), pct(x.cvr), fmt(x.imp), fmt(x.clk), pct(x.ctr, 2), fmt(x.cpa)]; });
  const cc = sub('cch', '네이버');
  const crs = creatives(b, cc);
  const items = contentItems(b), ss = dashSentiment(b), kwList = [...new Set(S.kwHist.concat(b === 'all' ? S.brands.flatMap(x => x.kw) : (S.brands.find(x => x.id === b) || { kw: [] }).kw))];
  const fixes = ss.neg.slice(0, 4);
  const q = sub('kwq', ''), shown = (q ? [q] : kwList.slice(0, 5)).map(kwMetrics);
  const mhead = shown[0] ? shown[0].months.map(m => m.ym) : [];
  return `
  ${MODE === 'server' ? `<div class="${isReal(b) ? 'ok-box' : 'bad-box'}">${isReal(b) ? '✔ 광고 지표: 연동된 매체의 실데이터입니다. 계정이 없는 매체는 0으로 표시됩니다.' : '⚠ 광고 지표: 아직 수집된 데이터가 없어 샘플 데이터를 표시 중입니다. (관리 › 광고 계정 연동)'}</div>` : ''}<div class="row"><b>${esc(name)}</b>${tabs('period', [['day', '일간'], ['week', '주간'], ['month', '월간']], p)}<span class="muted">현재 ${per} 기준, 직전 ${per} 대비</span></div>
  <div class="kpis">${kpi('광고비', fmt(cur.spend) + '원', cur.spend, prv.spend)}${kpi('매출', fmt(cur.rev) + '원', cur.rev, prv.rev)}${kpi('ROAS', cur.roas.toFixed(2), cur.roas, prv.roas)}${kpi('전환율', pct(cur.cvr), cur.cvr, prv.cvr)}${kpi('노출수', fmt(cur.imp), cur.imp, prv.imp)}${kpi('클릭수', fmt(cur.clk), cur.clk, prv.clk)}${kpi('CTR', pct(cur.ctr, 2), cur.ctr, prv.ctr)}${kpi('CPA', fmt(cur.cpa) + '원', cur.cpa, prv.cpa)}</div>
  <div class="grid g2"><div class="card"><h3>매출 추이 (${per})</h3>${line(series(b, p, 'rev'))}</div><div class="card"><h3>ROAS 추이 (${per})</h3>${line(series(b, p, 'roas'), 'var(--ok)')}</div></div>
  <div class="card"><h3>① 채널별 광고 현황 (${per})</h3>${table(['매체', '광고비', '매출', 'ROAS', '전환율', '노출수', '클릭수', '클릭율', 'CPA'], chRows)}
   <h4>매체별 우수 광고 소재 (ROAS 순)</h4>${tabs('cch', CHANNELS.map(c => [c, c]), cc)}
   ${table(['순위 · 소재', '광고비', '매출', 'ROAS', 'CTR', '클릭'], crs.map((x, i) => [`${i + 1}. ${esc(x.name)}`, fmt(x.spend), fmt(x.rev), x.roas.toFixed(2), pct(x.ctr, 2), fmt(x.clicks)]))}</div>
  <div class="card"><h3>② 광고 외 콘텐츠 현황 (반응 우수순)</h3>${tabs('cp', [['all', '전체'], ...CONTENT_PLATFORMS.map(x => [x, x])], sub('cp', 'all'))}
   ${table(['콘텐츠', '플랫폼', '좋아요', '댓글', '공유'], items.filter(x => sub('cp', 'all') === 'all' || x.platform === sub('cp', 'all')).slice(0, 8).map(x => [esc(x.title), x.platform, fmt(x.likes), fmt(x.comments), fmt(x.shares)]))}</div>
  <div class="grid g2"><div class="card"><h3>③ 키워드 분석 (콘텐츠 통합 감성)</h3>${ss.real ? `<div class="ok-box">✔ 평판 › 브랜드 관리에서 수집한 글 ${fmt(repItems(b).length)}건의 실제 본문·댓글 ${fmt(ss.total)}건 기준 <a data-act="go" data-p="rep" style="cursor:pointer">원문 보기 ↗</a></div>` : '<div class="bad-box">⚠ 샘플 데이터입니다. 평판 › 리뷰 모니터링에서 링크를 수집하면 실데이터로 바뀝니다.</div>'}
    <div class="row"><span class="tag ok">긍정 ${fmt(ss.P)}</span><span class="tag">중립 ${fmt(ss.neu)}</span><span class="tag bad">부정 ${fmt(ss.N)}</span><span>감성지수 <b>${ss.score.toFixed(2)}</b></span></div>
    <h4>긍정 키워드</h4>${ss.pos.slice(0, 5).map(x => `<div class="row"><span style="width:90px">${esc(x.k)}</span>${bar(x.n, ss.pos[0].n)}<small>${x.n}</small></div>`).join('')}
    <h4>부정 키워드</h4>${ss.neg.slice(0, 5).map(x => `<div class="row"><span style="width:90px">${esc(x.k)}</span>${bar(x.n, ss.neg[0].n, 'var(--bad)')}<small>${x.n}</small></div>`).join('')}</div>
   <div class="card"><h3>보완점 정리 · 소재 제안</h3><div class="list">${(fixes.length ? fixes : []).map(x => `<div class="item"><b>${esc(x.k)} (${x.n}건)</b><span>보완: ${FIX[x.k] || '부정 언급 원문을 확인해 원인별 FAQ·가이드 콘텐츠로 선제 대응'}</span><span class="muted">소재: “${esc((ss.pos[0] || { k: '브랜드' }).k)}” 강점과 결합한 ${esc(x.k)} 해소형 카드뉴스 4컷 / 15초 숏츠</span></div>`).join('')}</div><p class="note">현재는 규칙 기반 제안입니다. LLM 연동 시 이 영역을 AI 응답으로 교체합니다.</p></div></div>
  <div class="card"><h3>④ 검색량 분석</h3><form class="row" data-form="kwsearch"><input id="kwq" placeholder="키워드 입력 후 조회 (예: 블루투스 스피커)" value="${esc(q)}" style="max-width:360px"><button class="btn primary">조회</button>${q ? '<button type="button" class="btn" data-act="kwclear">초기화</button>' : ''}</form>${q && SUB.kwReal ? '<h4>네이버 검색광고 실데이터 (월간, 연관 키워드)</h4>' + table(['키워드', 'PC', '모바일', '월 평균 클릭', '경쟁도'], SUB.kwReal.map(x => [esc(x.kw), fmt(x.pc), fmt(x.mobile), fmt(x.avgClick), esc(x.comp)])) : ''}
   ${table(['키워드', '월 평균 검색량', '연간 총 검색량', '3개월 전 대비(%)', 'CPC', '광고경쟁도(%)', '검색노출타입', '검색 인텐트', '성별 특성', '남성(%)', '여성(%)', '연령대별 특성', ...mhead],
    shown.map(k => [esc(k.kw), fmt(k.avg), fmt(k.total), `<span class="${k.delta >= 0 ? 'up' : 'dn'}">${(k.delta * 100).toFixed(1)}</span>`, fmt(k.cpc), k.comp, k.type, k.intent, k.gender, k.male, k.female, k.age, ...k.months.map(m => fmt(m.v))]))}</div>`;
}

// ---------- 2. 콘텐츠 제작 ----------
function brandKwOpts() { const b = S.brands.find(x => x.id === curBrand()); return (b ? b.kw : S.brands.flatMap(x => x.kw)); }
let IMG_CUTS = null;
function vImg() {
  return `<div class="card"><h3>이미지 생성 — 릴스용 카드뉴스 4컷 (1080×1920, 9:16)</h3>
  <div class="grid g2"><div class="list">
   <label>제목<input id="i_t" value="${esc(sub('i_t', ''))}" placeholder="예) 겨울 시즌, 거실을 콘서트홀로"></label>
   <label>설명<textarea id="i_d" placeholder="제품·서비스 설명">${esc(sub('i_d', ''))}</textarea></label>
   <label>이벤트 내용<textarea id="i_e" placeholder="예) 매장 방문 시 상담 후 청음 체험">${esc(sub('i_e', ''))}</textarea></label>
   <label>핵심 키워드 (관리에서 등록한 키워드 활용)<input id="i_k" list="kwl" placeholder="키워드"><datalist id="kwl">${brandKwOpts().map(k => `<option value="${esc(k)}">`).join('')}</datalist></label>
   <div class="row"><button class="btn primary" data-act="mkimg">이미지 4장 생성</button></div></div>
   <div id="imgout"><p class="muted">입력 후 생성하면 4컷이 여기에 표시됩니다. 힉스필드 API가 연결되면 배경 이미지가 AI 생성본으로 대체됩니다(현재는 그라데이션 카드).</p></div></div></div>`;
}
function mkImg() {
  const t = $('#i_t').value.trim(), d = $('#i_d').value.trim(), e = $('#i_e').value.trim(), k = $('#i_k').value.trim();
  SUB.i_t = t; SUB.i_d = d; SUB.i_e = e;
  if (!t) return toast('제목을 입력하세요');
  const texts = [t, d || (k ? k + ' 이야기' : '브랜드 스토리'), e || '지금 확인해 보세요', (brandName(curBrand()) !== '전체 브랜드' ? brandName(curBrand()) : '') + '\n자세히 보기'];
  const rv = reviewCopy([t, d, e].join('\n'));
  $('#imgout').innerHTML = `${reviewHtml(rv)}<div class="media" id="cuts" style="margin:10px 0"></div><div class="row"><button class="btn" data-act="dlimg">PNG 4장 다운로드</button><button class="btn primary" data-act="saveimg" ${rv.issues.length ? 'data-warn="1"' : ''}>라이브러리 저장 (익일 업로드 예약)</button></div>`;
  IMG_CUTS = [];
  texts.forEach((x, i) => { const cv = document.createElement('canvas'); drawCard(cv, i, x, 1080, 1920, brandName(curBrand()), `${i + 1}/4`); $('#cuts').appendChild(cv); IMG_CUTS.push(cv); });
  IMG_CUTS.meta = { title: t, ok: rv.ok };
}
function dlCanvas(cv, name) { cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }); }

let VID = null;
function vVid() {
  const sc = ['도입', '중반', '절정', '결말'], o = sub('v_o', 'v');
  return `<div class="card"><h3>영상 생성 — 쇼츠 · 릴스 · 틱톡 (15초)</h3>
  <div class="grid g2"><div class="list">
   <label>용도<select id="v_p"><option>유튜브 쇼츠</option><option>인스타 릴스</option><option>틱톡</option></select></label>
   <label>화면 비율<select id="v_o"><option value="v" ${o === 'v' ? 'selected' : ''}>세로형 9:16 · 1080×1920 FHD</option><option value="h" ${o === 'h' ? 'selected' : ''}>가로형 16:9 · 1920×1080 FHD</option></select></label>
   ${sc.map((s, i) => `<label>${i + 1}. ${s} 자막<input class="v_s" placeholder="${s} 자막 (한 줄 28자 이내)" value="${esc(sub('v_s' + i, ''))}"></label>`).join('')}
   <div class="row"><button class="btn primary" data-act="mkvid">영상 생성 (약 15초 소요)</button></div></div>
   <div id="vidout"><p class="muted">브라우저에서 15초 길이 WebM으로 렌더링합니다. MP4 변환·AI 영상 소스는 서버(ffmpeg)·힉스필드 연동 단계에서 추가합니다.</p></div></div></div>`;
}
async function mkVid() {
  const subs = [...document.querySelectorAll('.v_s')].map(x => x.value.trim()); subs.forEach((s, i) => SUB['v_s' + i] = s);
  if (subs.some(s => !s)) return toast('4개 자막을 모두 입력하세요');
  const rv = reviewCopy(subs.join('\n')); const v = $('#v_o').value === 'v'; SUB.v_o = v ? 'v' : 'h';
  const W = v ? 1080 : 1920, H = v ? 1920 : 1080, plat = $('#v_p').value;
  const out = $('#vidout'); out.innerHTML = reviewHtml(rv) + '<div class="media ' + (v ? '' : 'wide') + '"><canvas id="vcv"></canvas></div><p id="vprog" class="muted">녹화 중…</p>';
  if (typeof MediaRecorder === 'undefined') return out.insertAdjacentHTML('beforeend', '<p class="err">이 브라우저는 영상 녹화를 지원하지 않습니다.</p>');
  const cv = $('#vcv'); cv.width = W; cv.height = H;
  const stream = cv.captureStream(30), chunks = [], mime = ['video/webm;codecs=vp9', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6e6 }); rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const done = new Promise(r => rec.onstop = r); rec.start(); const t0 = performance.now(), D = 15000, c = cv.getContext('2d');
  await new Promise(res => { (function f(now) {
    const t = Math.max(0, now - t0), i = Math.min(3, Math.floor(t / (D / 4))), loc = (t % (D / 4)) / (D / 4);
    drawCard(cv, i, subs[i], W, H, brandName(curBrand()), ['도입', '중반', '절정', '결말'][i]);
    c.fillStyle = `rgba(0,0,0,${Math.max(0, .5 - loc * 3)})`; c.fillRect(0, 0, W, H); // 장면 전환 페이드
    c.fillStyle = 'rgba(255,255,255,.8)'; c.fillRect(0, H - 10, W * Math.min(1, t / D), 10);
    const pg = $('#vprog'); if (pg) pg.textContent = `녹화 중… ${(t / 1000).toFixed(1)} / 15초`;
    if (t < D) requestAnimationFrame(f); else res();
  })(performance.now()); });
  rec.stop(); await done;
  const blob = new Blob(chunks, { type: 'video/webm' }), url = URL.createObjectURL(blob);
  VID = { thumb: thumb(cv), title: subs[0], plat, v, ok: rv.ok, issues: rv.issues.length };
  out.innerHTML = `${reviewHtml(rv)}<div class="media ${v ? '' : 'wide'}"><video src="${url}" controls></video></div><div class="row" style="margin-top:8px"><a class="btn" href="${url}" download="short-${plat}.webm">WebM 다운로드</a><button class="btn primary" data-act="savevid">라이브러리 저장 (익일 업로드 예약)</button></div>`;
}
function vLib() {
  const conn = Object.entries(S.social).filter(([, v]) => v).map(([k]) => k);
  const tm = new Date(today().getTime() + 864e5);
  return `<div class="card"><h3>라이브러리 — 생성 콘텐츠 일별 관리</h3>
  <p class="note">저장된 소재는 <b>익일 09:00</b> 연동된 매체로 자동 업로드 예약됩니다 (현재 연동: ${conn.length ? conn.join(', ') : '없음 — 관리 › 계정 연동에서 로그인 연동'}). 이 프로토타입은 업로드를 모의 처리하며, 실제 업로드는 각 매체 OAuth·API 서버 구현이 필요합니다.</p>
  ${S.lib.length ? Object.entries(S.lib.reduce((m, x) => ((m[x.date] ||= []).push(x), m), {})).sort().reverse().map(([d, xs]) => `<h4>${d}</h4><div class="media">${xs.map(x => `<div class="item" style="width:170px"><img src="${x.thumb}" style="width:100%"><b style="font-size:12px">${esc(x.title)}</b><span class="tag ${x.status === '업로드 완료(모의)' ? 'ok' : 'warn'}">${x.type} · ${x.status}</span><small class="muted">예약일 ${x.up}</small><div class="row"><button class="btn sm" data-act="liblater" data-id="${x.id}">내일로</button><button class="btn sm" data-act="libdel" data-id="${x.id}">삭제</button></div></div>`).join('')}</div>`).join('') : '<p class="muted">저장된 콘텐츠가 없습니다. 이미지·영상 생성 화면에서 저장하세요.</p>'}</div>`;
}
function addLib(it) {
  const tm = ymd(new Date(today().getTime() + 864e5));
  S.lib.unshift({ id: Date.now() + '' + Math.floor(Math.random() * 99), date: ymd(today()), up: tm, status: '예약', ...it }); save(); toast('라이브러리에 저장 · 익일(' + tm + ') 업로드 예약');
}
function tickUploads() { let ch = false; S.lib.forEach(x => { if (x.status === '예약' && x.up <= ymd(today()) && x.date < ymd(today())) { x.status = '업로드 완료(모의)'; ch = true; } }); if (ch) save(); }

// ---------- 3. 소셜 ----------
function vCal() {
  const y = CAL.getFullYear(), m = CAL.getMonth(), first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
  const evs = S.events.filter(e => e.d.startsWith(y + '-' + String(m + 1).padStart(2, '0')));
  let cells = ['일', '월', '화', '수', '목', '금', '토'].map(d => `<div class="h">${d}</div>`).join('') + '<div style="border:0;background:none"></div>'.repeat(first);
  for (let d = 1; d <= days; d++) { const ds = y + '-' + String(m + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0'); cells += `<div>${d}${evs.filter(e => e.d === ds).map(e => `<span class="ev" title="${esc(e.t)}" data-act="evdel" data-id="${e.id}">${esc(e.ch)} ${esc(e.t)}</span>`).join('')}</div>`; }
  const comp = S.competitors.map(c => c.name);
  const sug = SEASONS.filter(s => s[0] === m + 1 || s[0] === (m + 2 > 12 ? 1 : m + 2)).concat(SEASONS.filter(s => s[0] === ((m + 2) % 12) + 1)).slice(0, 3);
  return `<div class="card"><div class="row"><button class="btn sm" data-act="calp">◀</button><b>${y}년 ${m + 1}월 콘텐츠 캘린더</b><button class="btn sm" data-act="caln">▶</button><span class="muted">(일정 클릭 시 삭제)</span></div><div class="cal" style="margin-top:10px">${cells}</div></div>
  <div class="grid g2"><div class="card"><h3>일정 추가</h3><form class="list" data-form="evadd"><div class="row"><input type="date" id="e_d" value="${ymd(today())}" style="width:auto"><select id="e_c" style="width:auto"><option>네이버 블로그</option><option>카카오톡</option><option>인스타그램</option><option>스토어</option></select></div><input id="e_t" placeholder="콘텐츠/캠페인 제목" required><button class="btn primary">추가</button></form></div>
  <div class="card"><h3>AI 시즌별 소재 전략 추천</h3><div class="list">${sug.map(s => `<div class="item"><b>${s[0]}월 · ${s[1]}</b><span>${s[2]}</span><span class="muted">키워드: ${esc(brandKwOpts().slice(0, 2).join(', '))}${comp.length ? ' / 경쟁사 참고: ' + esc(comp.slice(0, 2).join(', ')) : ''}</span><div><button class="btn sm" data-act="evsug" data-m="${s[0]}" data-t="${esc(s[1])}">캘린더에 추가</button></div></div>`).join('')}</div><p class="note">경쟁사·트렌드 크롤링 결과 연동 시 추천이 자동 갱신됩니다(현재 규칙 기반).</p></div></div>`;
}
function vComp() {
  const cs = S.competitors, sel = sub('cmp', cs[0] ? cs[0].name : '');
  if (!cs.length) return '<div class="card"><p>등록된 경쟁사가 없습니다. <b>관리 › 경쟁사 링크</b>에서 등록하세요 (최대 10개).</p></div>';
  const c = cs.find(x => x.name === sel) || cs[0], r = rng('cmp' + c.name);
  const ads = Array.from({ length: 5 }, (_, i) => ({ ch: pick(r, ['Meta 광고', 'Google 광고', '인스타 피드', '유튜브 쇼츠']), hook: pick(r, ['체험 예약 유도', '리뷰 인용형', '비교 소구형', '시즌 선물형', '브랜드 스토리형']), start: '2026-' + String(8 + Math.floor(r() * 4)).padStart(2, '0') + '-' + String(1 + Math.floor(r() * 27)).padStart(2, '0'), days: Math.floor(5 + r() * 60) })).sort((a, b) => b.days - a.days);
  return `<div class="card"><h3>경쟁사 모니터링</h3>${tabs('cmp', cs.map(x => [x.name, x.name]), c.name)}
  <div class="row" style="margin:10px 0"><a class="btn sm" target="_blank" rel="noopener" href="https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=KR&q=${encodeURIComponent(c.name)}">Meta 광고 라이브러리 열기</a><a class="btn sm" target="_blank" rel="noopener" href="https://adstransparency.google.com/?region=KR">Google 광고 투명성 센터 열기</a>${c.url ? `<a class="btn sm" target="_blank" rel="noopener" href="${esc(c.url)}">경쟁사 링크</a>` : ''}</div>
  <h4>수집된 소재 (샘플 · 게재 기간 순 = 오래 집행된 소재가 검증된 소재)</h4>${table(['매체', '소구 유형', '게재 시작', '집행 일수'], ads.map(a => [a.ch, a.hook, a.start, a.days + '일']))}
  <h4>차별화 제안</h4><div class="item">${esc(c.name)}는 ${ads[0].hook} 소재를 장기 집행 중 → 우리는 <b>실사용 후기 + 매장 청음 O2O</b> 소구로 차별화하고, ${ads[1].hook}은 시즌 소재로 맞대응.</div></div>`;
}

// ---------- 4. 인플루언서 (인스타그램 발굴 → 컨택 → 시딩 CRM) ----------
const IGSTATUS = ['후보', '컨택 대기', '컨택함', '회신 받음', '협의중', '확정', '게시 완료', '거절/무응답'];
const DEFTPL = {
  dm: '안녕하세요 {name}님, {brand} 마케팅을 맡고 있는 위플랫폼입니다.\n{hook}\n{offer} 협업을 제안드리고 싶어 연락드렸어요. 관심 있으시면 편하신 방법(DM/이메일)으로 상세 안내 드리겠습니다. 바쁘신 중에 읽어주셔서 감사합니다.',
  subject: '[{brand}] {name}님께 협업 제안드립니다',
  body: '안녕하세요 {name}님,\n\n{brand} 마케팅을 맡고 있는 위플랫폼입니다.\n{hook}\n\n{offer} 협업을 제안드리고자 합니다.\n- 제공: 제품 체험 및 소정의 진행 조건 (협의)\n- 일정/가이드라인: 회신 주시면 제안서를 보내드립니다.\n\n검토 부탁드립니다. 감사합니다.\n위플랫폼 드림',
};
const OFFER = { 리뷰: '제품 체험 후 리뷰 콘텐츠', 공동구매: '공동구매 진행', PPL: '유료 광고(PPL) 콘텐츠' };
const tpl = () => ({ ...DEFTPL, ...(S.tpl || {}) });
function parseHandle(s) { const m = String(s).match(/instagram\.com\/([A-Za-z0-9._]+)/i) || String(s).trim().match(/^@?([A-Za-z0-9._]{2,30})/); const u = m && m[1].replace(/^@/, ''); return u && !['p', 'reel', 'explore', 'stories', 'tv'].includes(u.toLowerCase()) ? u : null; }
function fillTpl(t, r) {
  const brand = brandName(r.b), recent = (r.recent || [])[0], hook = recent && recent.cap ? `최근 올리신 “${recent.cap.replace(/\s+/g, ' ').slice(0, 30)}…” 게시물을 인상 깊게 봤습니다.` : '평소 올리시는 콘텐츠를 잘 보고 있습니다.';
  return t.replace(/\{name\}/g, r.name || '@' + r.u).replace(/\{brand\}/g, brand).replace(/\{hook\}/g, hook).replace(/\{offer\}/g, OFFER[r.goal] || OFFER['리뷰']);
}
function iScore(r, goal) {
  const fit = goal === 'PPL' ? Math.min(1, r.followers / 200000) : (r.followers >= 5000 && r.followers <= 150000 ? 1 : Math.max(.2, 1 - Math.abs(Math.log10((r.followers || 1) / 40000)) / 1.5));
  const er = Math.min(1, (r.er || 0) / .05), act = Math.min(1, (r.posts30 || 0) / 10);
  const brandWords = (S.brands.find(b => b.id === r.b) || { kw: [] }).kw, txt = (r.bio || '') + ' ' + (r.captions || ''), hit = brandWords.some(k => txt.includes(k)) || (r.cat && /오디오|음향|스피커|인테리어|테크|가전|하이파이/.test(r.cat + ' ' + txt));
  const w = { 리뷰: [.35, .2, .15, .2, .1], 공동구매: [.25, .3, .15, .15, .15], PPL: [.2, .35, .1, .15, .2] }[goal] || [.3, .25, .15, .2, .1];
  return Math.round((w[0] * er + w[1] * fit + w[2] * act + w[3] * (hit ? 1 : .3) + w[4] * (r.email ? 1 : .4)) * 100);
}
const igUrl = u => 'https://www.instagram.com/' + encodeURIComponent(u) + '/';
const tagOf = s => String(s).replace(/\s+/g, '');
function curInfl() { return (S.influencers || []).filter(r => curBrand() === 'all' || r.b === curBrand()); }
const PFS = [['instagram', '인스타그램'], ['youtube', '유튜브'], ['tiktok', '틱톡'], ['x', 'X'], ['threads', '스레드']], PFN = Object.fromEntries(PFS);
const pUrl = r => r.url || ({ youtube: 'https://www.youtube.com/' + (String(r.u).startsWith('@') ? r.u : '@' + r.u), tiktok: 'https://www.tiktok.com/@' + r.u, x: 'https://x.com/' + r.u, threads: 'https://www.threads.com/@' + r.u }[r.pf] || igUrl(r.u));
const pfTag = pf => `<span class="tag">${esc(PFN[pf || 'instagram'] || pf)}</span>`;
const atU = (pf, u) => (pf === 'youtube' && String(u).startsWith('@')) || /^UC/.test(u) ? u : '@' + u;
const fmtN = v => v == null ? '-' : fmt(v);
// 인플루언서 핵심 주제 카테고리 — 해시태그는 그 주제 인플루언서를 찾는 검색 단서 (한 번에 2개씩 돌아가며 사용, 7일 30개 한도)
const DEFAULT_ICATS = [
  ['뷰티·스킨케어', '스킨케어루틴,메이크업,퍼스널컬러,이너뷰티,슬로우에이징,화장품추천,스킨케어', '스킨케어 루틴, 메이크업, 퍼스널 컬러, 슬로우에이징·이너뷰티 등 성분·임상 수치 검증형 콘텐츠 비중이 높음'],
  ['패션·잡화', '데일리룩,오오티디,코디,룩북,신발스타그램,가방스타그램,주얼리,스트릿패션', '코디, 룩북, 신발·가방·주얼리, 아웃도어/스트릿 등 계절·트렌드 반응이 빠름'],
  ['라이프스타일·인테리어', '자취방꾸미기,신혼집인테리어,집꾸미기,인테리어소품,정리정돈,미니멀라이프,일상브이로그', '자취/신혼집 꾸미기, 소품, 청소·정리, 미니멀리즘, 데일리 브이로그'],
  ['푸드·맛집·카페', '맛집,신상카페,카페투어,레시피,밀키트,간편식,맛스타그램', '로컬 맛집, 신상 카페, 레시피, 간편식(HMR)·밀키트 리뷰'],
  ['육아·패밀리', '육아스타그램,육아기록,아기용품,유아복,키즈카페,아이랑나들이', '월령별 육아 기록, 아기용품·유아복, 키즈 카페·나들이 (커뮤니티 해시태그 기반 팬덤이 탄탄한 편)'],
  ['헬스·웰니스·러닝', '운동루틴,식단,영양제추천,러닝크루,러닝,요가,필라테스,멘탈케어', '운동 루틴, 식단·영양제, 러닝 크루, 요가·필라테스, 멘탈케어'],
  ['여행·액티비티', '여행스타그램,국내여행,호캉스,당일치기,캠핑,글램핑,액티비티', '국내외 숙소·항공, 당일치기 코스, 캠핑·글램핑, 체험형 릴스'],
  ['테크·가전·리뷰', '언박싱,테크리뷰,스마트폰,카메라,스마트홈,생활가전,생산성', '스마트폰·카메라, 스마트홈/생활가전, AI·생산성 툴, 언박싱·비교 리뷰'],
  ['재테크·커리어·자기계발', '재테크,월급관리,부업,N잡,이직,면접,독서,자기계발', '월급 관리, N잡·부업, 이직·면접, 독서 요약'],
  ['반려동물·컬처', '강아지스타그램,고양이스타그램,사료추천,전시회,공연,영화추천,웹툰,게임', '강아지/고양이 일상·사료 리뷰, 전시·공연·영화·웹툰·게임'],
].map(([name, tags, desc], i) => ({ id: 't' + i, name, tags: tags.split(','), desc }));
const htUsed7 = () => { const H = (S.htag && S.htag.used) || {}, cut = Date.now() - 7 * 864e5; return Object.keys(H).filter(t => Date.parse(H[t]) > cut); };
const icats = () => { if (S.icats && S.icats.some(c => /^c\d{1,2}$/.test(c.id))) { S.icats = []; save(); } return S.icats && S.icats.length ? S.icats : DEFAULT_ICATS; };
const catDb = (id, mk) => (S.idb && S.idb[id]) || (mk ? ((S.idb ||= {})[id] = { rows: [], queue: [], seen: [], at: '' }) : { rows: [], queue: [], seen: [], at: '' });
function catHtml(cat, db, have, b, min) {
  const D = catDb(cat.id), rows = D.rows.filter(r => !r.hide && (r.followers || 0) >= min).sort((x, y) => y.followers - x.followers), run = SUB.catRun === cat.id, srv = MODE === 'server';
  return `<div class="row" style="margin-top:6px"><button class="btn primary" data-act="catrun" data-id="${cat.id}" ${srv && !run ? '' : 'disabled'}>${run ? '찾는 중…' : D.at ? '더 찾기' : cat.name + ' 인플루언서 찾기'}</button>
   <span class="muted">${D.at ? `마지막 수집 ${esc(D.at)} · 확인한 계정 ${fmt(D.seen.length)}개 · 남은 후보 ${fmt(D.queue.length)}개${D.used && D.used.length ? ' · 출처 ' + esc(D.used.join(' · ')) : ''}` : '아직 수집 전입니다.'}</span></div>
  ${D.notes && D.notes.length ? `<div class="bad-box">${D.notes.map(n => '⚠ ' + esc(n)).join('<br>')}</div>` : ''}
  ${(srv ? !(S.apis || {}).igmeta : D.need) ? `<div class="bad-box">⚠ 인스타그램 해시태그 API(Meta)가 아직 연동되지 않았습니다. ${USER.role === 'staff' ? '<a data-act="go" data-p="admin" style="cursor:pointer">관리 › API 연동</a> › 인스타그램 해시태그 API에 Meta 토큰을 붙여넣고 「저장하고 연동 확인」을 누르면 이 버튼으로 바로 수집됩니다.' : '위플랫폼 담당자에게 연동을 요청하세요.'} 그동안은 아래 해시태그에서 찾은 @계정을 「이 카테고리에 직접 추가」하세요.</div>` : ''}
  ${rows.length ? table(['순위', '계정', '팔로워', '게시물', '참여율', '대표 게시물', '출처', ''], rows.map((x, i) => [i + 1,
    `<a target="_blank" rel="noopener" href="${igUrl(x.username)}"><b>@${esc(x.username)}</b> ↗</a>${x.name ? `<br><small class="muted">${esc(x.name)}</small>` : ''}`,
    `<b>${fmt(x.followers)}</b>`, fmtN(x.mediaCount), x.er ? pct(x.er, 2) : '-',
    (x.recent || []).slice(0, 2).map(p => `<a target="_blank" rel="noopener" href="${esc(safeUrl(p.url))}">게시물 ↗</a> <small class="muted">${p.likes != null ? '♥' + fmt(p.likes) + ' 💬' + fmtN(p.comments) + ' ' : ''}${esc(p.at || '')}</small>`).join('<br>') || '-',
    `<small class="muted">${esc(x.source || '')}${x.at ? '<br>' + esc(x.at) + ' 확인' : ''}</small>`,
    (have.has(inflKey(b, 'instagram', x.username)) ? '<span class="tag ok">후보 등록됨</span>' : `<button class="btn sm primary" data-act="catadd" data-c="${cat.id}" data-u="${esc(x.username)}">후보 등록</button>`) + ` <button class="btn sm" data-act="cathide" data-c="${cat.id}" data-u="${esc(x.username)}" title="이 카테고리 목록에서 제외">제외</button>`])) : `<p class="muted">${D.rows.length ? '최소 팔로워 조건에 맞는 계정이 없습니다. 조건을 낮추거나 「더 찾기」를 누르세요.' : '아직 찾은 계정이 없습니다.'}</p>`}
  <details style="margin-top:8px"><summary class="muted">#${esc(cat.tags.join(' #'))} — 인스타그램에서 직접 보기 · 이 카테고리에 직접 추가</summary>
   <div class="row" style="margin:6px 0">${cat.tags.map(t => `<a class="btn sm" target="_blank" rel="noopener" href="https://www.instagram.com/explore/tags/${encodeURIComponent(t)}/">#${esc(t)} ↗</a>`).join('')}</div>
   <form class="list" data-form="catpaste" data-id="${cat.id}"><textarea id="catlinks" placeholder="인스타그램 계정·게시물 링크나 @계정 (한 줄에 하나) — 실제 팔로워를 확인해 이 카테고리 목록에 넣습니다"></textarea><div class="row"><button class="btn" ${srv ? '' : 'disabled'}>이 카테고리에 직접 추가</button></div></form></details>`;
}
function vIfind() {
  const goal = sub('ig', '리뷰'), min = +sub('im', 0), C = icats(), cat = C.find(c => c.id === sub('icat', C[0].id)) || C[0], cmin = +sub('icmin', 10000);
  const bsel = curBrand() === 'all' ? S.brands[0].id : curBrand(), list = curInfl().map(r => ({ ...r, score: iScore(r, goal) })).filter(r => r.followers >= min).sort((a, b) => b.score - a.score);
  const srv = MODE === 'server', db = sub('igb2', bsel), have = new Set((S.influencers || []).map(r => inflKey(r.b, r.pf, r.u)));
  return `<div class="card"><h3>① 카테고리별 인스타그램 인플루언서 — 팔로워 많은 순</h3>
  <p class="note">카테고리를 고르면 그 카테고리 해시태그(관리 › 인플루언서 카테고리)의 <b>인스타그램 인기 게시물</b>을 공식 API로 가져와 작성자를 확인하고, 각 계정의 실제 팔로워·게시물 수를 확인해 팔로워가 많은 순으로 보여 줍니다. 결과는 카테고리별로 저장되어 「더 찾기」를 누를수록 쌓입니다. ${srv ? `해시태그 검색 한도: 최근 7일 <b>${htUsed7().length}</b>/30개 (인스타그램 정책, 같은 해시태그는 다시 세지 않음)` : ''}</p>
  <div class="row">${C.map(c => `<button class="btn sm ${c.id === cat.id ? 'on' : ''}" data-act="sub" data-k="icat" data-v="${c.id}" title="${esc(c.desc || '')}">${esc(c.name)}${catDb(c.id).rows.length ? ` <small>${catDb(c.id).rows.filter(r => !r.hide && r.followers >= cmin).length}</small>` : ''}</button>`).join('')}</div>
  ${cat.desc ? `<p class="note" style="margin:6px 0 0"><b>${esc(cat.name)}</b> — ${esc(cat.desc)}</p>` : ''}
  <div class="row" style="margin-top:8px"><label class="inline">최소 팔로워<select data-sel="icmin">${[1000, 5000, 10000, 30000, 50000, 100000].map(g => `<option value="${g}" ${g === cmin ? 'selected' : ''}>${fmt(g)}</option>`).join('')}</select></label>
   <label class="inline">목적<select data-sel="ig">${['리뷰', '공동구매', 'PPL'].map(g => `<option ${g === goal ? 'selected' : ''}>${g}</option>`).join('')}</select></label><label class="inline">등록 브랜드<select data-sel="igb2">${S.brands.map(x => `<option value="${x.id}" ${x.id === db ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>${srv ? '' : '<span class="muted">백엔드 서버에서만 동작합니다</span>'}</div>
  ${catHtml(cat, null, have, db, cmin)}</div>
  <div class="card"><h3>② 후보 등록 — 핸들/링크 붙여넣기</h3>
  <form class="list" data-form="igadd"><textarea id="igtxt" placeholder="한 줄에 한 명. @핸들, 인스타 URL 모두 가능. 이메일을 알면 뒤에 쉼표로 (예: @sound_lab, hello@mail.com)"></textarea>
  <div class="row"><label class="inline">브랜드 <select id="igb">${S.brands.map(b => `<option value="${b.id}" ${b.id === bsel ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label><label class="inline">분야 <input id="igc" placeholder="예: 오디오/인테리어" style="width:160px"></label><button class="btn primary">등록 + 분석</button></div></form></div>
  <div class="card"><h3>③ 후보 리스트 — 매칭점수순 (${list.length}명)</h3>
  <div class="row"><label class="inline">최소 팔로워<select data-sel="im">${[0, 5000, 10000, 50000, 100000].map(g => `<option value="${g}" ${g === min ? 'selected' : ''}>${fmt(g)}</option>`).join('')}</select></label></div>
  ${list.length ? `<div class="tbl-w"><table><thead><tr><th>계정</th><th>분야</th><th>팔로워</th><th>참여율(%)</th><th>월 게시</th><th>이메일</th><th>점수</th><th>상태</th><th></th></tr></thead><tbody>${list.map(r => `<tr><td class="l"><a target="_blank" rel="noopener" href="${esc(safeUrl(pUrl(r)))}">${pfTag(r.pf)} ${esc(atU(r.pf, r.u))}</a>${r.name ? `<br><small class="muted">${esc(r.name)}</small>` : ''}${(r.recent || [])[0] ? `<br><a target="_blank" rel="noopener" href="${esc(safeUrl(r.recent[0].url))}"><small>찾은 게시물 ↗</small></a>` : ''}${r.err ? `<br><small class="dn" title="${esc(r.err)}">자동 분석 불가 → 수동 입력</small>` : ''}</td><td><input data-act="ifield" data-id="${r.id}" data-f="cat" value="${esc(r.cat || '')}" style="width:110px"></td><td><input type="number" data-act="ifield" data-id="${r.id}" data-f="followers" value="${r.followers || ''}" style="width:90px"></td><td><input type="number" step="0.1" data-act="ifield" data-id="${r.id}" data-f="er" value="${r.er ? (r.er * 100).toFixed(2) : ''}" style="width:70px"></td><td><input type="number" data-act="ifield" data-id="${r.id}" data-f="posts30" value="${r.posts30 ?? ''}" style="width:56px"></td><td><input data-act="ifield" data-id="${r.id}" data-f="email" value="${esc(r.email || '')}" style="width:170px"></td><td><b>${r.score}</b></td><td>${esc(r.status)}</td><td>${srv ? `<button class="btn sm" data-act="ireen" data-id="${r.id}">분석 갱신</button> ` : ''}${r.status === '후보' ? `<button class="btn sm primary" data-act="iqueue" data-id="${r.id}">컨택 대기로</button> ` : ''}<button class="btn sm" data-act="idel" data-id="${r.id}">삭제</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">후보가 없습니다. ①에서 찾은 계정을 「후보 등록」하거나 ②에 붙여넣어 등록하세요.</p>'}
  <p class="note">참여율 = 찾은 게시물 평균(좋아요+댓글) ÷ 팔로워. 점수는 목적(${goal})별 가중치로 참여율·팔로워 적합도·게시 빈도·브랜드 관련성·연락 가능 여부를 합산합니다. 인스타그램은 가짜 팔로워 비율을 제공하지 않으므로 참여율이 비정상적으로 낮은 계정은 프로필을 직접 확인하세요.</p></div>`;
}

const SEND_FILTER = (r, tg) => tg === 'all' ? r.status !== '후보' : tg === 'wait' ? r.status === '컨택 대기' : ['컨택함', '회신 받음', '협의중'].includes(r.status);
const sendCh = r => { const c = S.apis || {}, v = (SUB.sendCh || {})[r.id]; return v || (r.email && c.mail ? 'email' : c.igdm && (!r.pf || r.pf === 'instagram') ? 'dm' : 'open'); };
function sendTargets() { const tg = sub('sendT', 'wait'), R = SUB.sendRes || {}; return curInfl().filter(r => SEND_FILTER(r, tg) || R[r.id]); }
function sendPanel(t) {
  const caps = S.apis || {}, R = SUB.sendRes || {}, SEL = SUB.sendSel || {}, list = sendTargets();
  return `<div class="item" style="margin-top:10px"><div class="row"><b>발송 대상</b>${tabs('sendT', [['wait', '컨택 대기'], ['follow', '팔로업(컨택함·회신·협의중)'], ['all', '전체']], sub('sendT', 'wait'))}<span class="muted">${list.length}명</span></div>
  <p class="note">이메일 발송: ${caps.mail ? '<span class="up">연동됨</span> (' + (caps.mailVia === 'brevo' ? 'Brevo · contact@weplatform.kr' : 'Gmail · 답장은 contact@weplatform.kr') + ')' : '<span class="dn">미연동</span> — 관리자가 studio/worker 폴더에서 connect-mail.ps1 을 한 번 실행하면 바로 발송됩니다'} · 인스타 DM API: ${caps.igdm ? '<span class="up">연동됨</span> — 상대가 먼저 메시지를 보낸 계정에만 24시간 안에 가능' : '미연동 (서버 비밀값 META_PAGE_TOKEN · FB_PAGE_ID)'} · DM 창 열기: 개인화 문구를 복사하고 그 계정의 인스타그램 DM 창을 열어 줍니다 (붙여넣고 전송).</p>
  ${list.length ? table(['', '계정', '발송 방식', '보낼 내용 (미리보기)', '결과'], list.map(r => { const ch = sendCh(r), res = R[r.id]; return [
    `<input type="checkbox" data-act="sendsel" data-id="${r.id}" ${SEL[r.id] !== false ? 'checked' : ''}>`,
    `<a target="_blank" rel="noopener" href="${esc(safeUrl(pUrl(r)))}">${pfTag(r.pf)} ${esc(atU(r.pf, r.u))}</a><br><small class="muted">${esc(r.status)}${r.email ? ' · ' + esc(r.email) : ''}</small>${r.email ? '' : `<br><input data-act="semail" data-id="${r.id}" type="email" placeholder="이메일 입력 → 메일 발송 가능" style="width:190px;margin-top:4px">`}`,
    `<select data-act="sendch" data-id="${r.id}">${[['open', (!r.pf || r.pf === 'instagram' ? 'DM 창' : PFN[r.pf] + ' 프로필') + ' 열기 + 문구 복사'], ...(caps.igdm && (!r.pf || r.pf === 'instagram') ? [['dm', '인스타 DM (API)']] : []), ...(r.email && caps.mail ? [['email', '이메일 발송']] : [])].map(([v, l]) => `<option value="${v}" ${v === ch ? 'selected' : ''}>${l}</option>`).join('')}</select>${ch === 'open' ? ` <button class="btn sm" data-act="senddm" data-id="${r.id}">${!r.pf || r.pf === 'instagram' ? 'DM 열기' : '프로필 열기'}</button>` : ''}`,
    `<small>${ch === 'email' ? `<b>${esc(fillTpl(t.subject, r))}</b><br>` : ''}${esc(cut(fillTpl(ch === 'email' ? t.body : t.dm, r), 140))}</small>`,
    res ? `<span class="${res.ok ? 'up' : 'dn'}">${esc(res.msg)}</span>${res.open ? ` <button class="btn sm" data-act="sentok" data-id="${r.id}">보냄 처리</button>` : ''}` : '-']; })) : '<p class="muted">대상이 없습니다. 인플루언서 발굴·등록에서 후보를 「컨택 대기로」 보내세요.</p>'}
  ${caps.mail ? `<div class="row" style="margin-top:8px"><input id="sendTestTo" type="email" placeholder="테스트로 받을 내 이메일" value="${esc(SUB.sendTestTo || '')}" style="width:220px"><button class="btn" data-act="sendtest">메일 테스트 발송</button><span class="muted">첫 대상 기준으로 채운 이메일 제목·본문을 내 메일로 먼저 받아봅니다</span></div>` : ''}<div class="row" style="margin-top:8px"><button class="btn primary" data-act="sendrun" ${list.length ? '' : 'disabled'}>선택한 대상 발송</button><span class="muted">이메일·DM API는 바로 전송됩니다. 「DM 창 열기」 대상은 행의 「DM 열기」를 눌러 한 명씩 보내고 「보냄 처리」하세요.</span></div></div>`;
}
function markSent(r, m) { if (['후보', '컨택 대기'].includes(r.status)) r.status = '컨택함'; r.next = ymd(new Date(today().getTime() + 3 * 864e5)); ilog(r, m); }

function vIcamp() {
  const T = ymd(today()), all = curInfl().filter(r => r.status !== '후보'), st = sub('ist', '컨택 대기'), t = tpl();
  const due = all.filter(r => ['컨택함', '회신 받음', '협의중'].includes(r.status) && r.next && r.next <= T);
  const list = all.filter(r => r.status === st);
  const cnt = s => all.filter(r => r.status === s).length;
  const card = r => {
    const dm = fillTpl(t.dm, r), subj = fillTpl(t.subject, r), body = fillTpl(t.body, r);
    return `<div class="item"><div class="row"><b><a target="_blank" rel="noopener" href="${esc(safeUrl(pUrl(r)))}" data-act="ilog" data-id="${r.id}" data-m="프로필 열람">${pfTag(r.pf)} ${esc(atU(r.pf, r.u))}</a></b><small class="muted">팔로워 ${fmt(r.followers || 0)} · 참여율 ${pct(r.er || 0, 2)} · 점수 ${iScore(r, r.goal || '리뷰')}</small><span class="tag">${esc(brandName(r.b))}</span></div>
    <div class="row"><label class="inline">목적<select data-act="igoal" data-id="${r.id}">${['리뷰', '공동구매', 'PPL'].map(g => `<option ${g === (r.goal || '리뷰') ? 'selected' : ''}>${g}</option>`).join('')}</select></label><label class="inline">상태<select data-act="ist" data-id="${r.id}">${IGSTATUS.map(s => `<option ${s === r.status ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label class="inline">다음 연락일<input type="date" data-act="inext" data-id="${r.id}" value="${r.next || ''}" style="width:auto"></label></div>
    <div class="row"><button class="btn sm primary" data-act="icopy" data-id="${r.id}">DM 문구 복사</button><a class="btn sm" target="_blank" rel="noopener" href="${esc(safeUrl(pUrl(r)))}" data-act="ilog" data-id="${r.id}" data-m="DM 보내러 프로필 열기">프로필 열어 DM 보내기</a>${r.email ? `<a class="btn sm" href="mailto:${esc(r.email)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}" data-act="ilog" data-id="${r.id}" data-m="제안 메일 열기(${esc(r.email)})">제안 메일 쓰기</a>` : '<span class="muted">이메일 없음 → DM으로 컨택</span>'}${r.status === '컨택 대기' ? `<button class="btn sm" data-act="isent" data-id="${r.id}">발송 완료 처리 (3일 후 팔로업)</button>` : ''}</div>
    <textarea data-act="inote" data-id="${r.id}" placeholder="메모 (조건·회신 내용 등)" style="min-height:44px">${esc(r.note || '')}</textarea>
    ${(r.log || []).length ? `<details><summary class="muted">컨택 기록 ${r.log.length}건</summary>${r.log.slice().reverse().map(l => `<div class="note">${esc(l.t)} — ${esc(l.m)}</div>`).join('')}</details>` : ''}</div>`;
  };
  return `<div class="card"><h3>컨택 관리 (CRM)</h3>
  <div class="kpis">${IGSTATUS.slice(1).map(s => `<div class="kpi"><small>${s}</small><b>${cnt(s)}</b></div>`).join('')}</div></div>
  ${due.length ? `<div class="card bad-box"><h3>오늘 팔로업 (${due.length})</h3>${due.map(r => `<div class="row"><b>@${esc(r.u)}</b><span>${esc(r.status)} · 예정 ${r.next}</span><button class="btn sm" data-act="ifollow" data-id="${r.id}">팔로업 완료(3일 후 재알림)</button></div>`).join('')}</div>` : ''}
  <div class="card"><div class="row">${tabs('ist', IGSTATUS.slice(1).map(s => [s, `${s} (${cnt(s)})`]), st)}</div><div class="list" style="margin-top:10px">${list.map(card).join('') || '<p class="muted">해당 상태의 계정이 없습니다. 발굴 화면에서 “컨택 대기로”를 눌러 보내세요.</p>'}</div></div>
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><h3 style="margin:0">메시지 보내기</h3><button class="btn primary" data-act="sendtoggle">${SUB.sendOpen ? '발송 창 닫기' : '발송 (' + curInfl().filter(r => r.status === '컨택 대기').length + ')'}</button></div>
  ${SUB.sendOpen ? sendPanel(t) : ''}
  <div class="list" style="margin-top:10px"><label>DM<textarea data-act="itpl" data-k="dm" style="min-height:110px">${esc(t.dm)}</textarea></label><label>메일 제목<input data-act="itpl" data-k="subject" value="${esc(t.subject)}"></label><label>메일 본문<textarea data-act="itpl" data-k="body" style="min-height:140px">${esc(t.body)}</textarea></label></div>
  <p class="note">인스타그램 공식 API는 상대가 먼저 메시지를 보낸 계정에만 DM 발송을 허용합니다(처음 연락하는 계정 자동 DM은 정책 위반·계정 제재 위험). 처음 연락은 이메일 발송 또는 「DM 창 열기」(개인화 문구 자동 복사)로 하고, 하루 20~30건 이내로 보내세요.</p></div>`;
}
// ---------- 5. 평판 (링크 실데이터 수집 → 감성 분석) ----------
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? String(u) : '#';
const SENT_TAG = { 긍정: 'ok', 부정: 'bad', 중립: '' };
const sentTag = l => `<span class="tag ${SENT_TAG[l] ?? ''}">${esc(l)}</span>`;
const shortD = d => d ? ymd(new Date(d)) : '';
const NEG_GROUP = [[/비싸|비싼|가격|부담|거품/, '가격'], [/끊김|끊겨|끊기|연결/, '연결 끊김'], [/불량|결함|하자|고장|파손|깨졌|스크래치/, '결함'], [/지연|늦게|늦어|느리|느려/, '지연'], [/불친절|응대|무성의|불쾌/, '불친절'], [/품절|재고/, '재고'], [/A\/S|AS|수리/, 'A/S'], [/오배송|누락|배송/, '배송 늦음']];
const negGroup = w => (NEG_GROUP.find(([re]) => re.test(w)) || [, w.replace(/^안 /, '').replace(/지 않음$/, '')])[1];
function repItems(b) { return (S.rep || []).filter(r => b === 'all' || r.b === b); }
function repMentions(b) {
  return repItems(b).flatMap(r => [
    ...((r.limited && !r.text) || (r.extra && r.extra.profile) ? [] : [{ ...r.body, kind: r.via === 'search' ? '검색' : '본문', text: [r.title, r.text].filter(Boolean).join(' — '), author: r.author, date: r.date, url: r.url, src: r.sourceName, rid: r.id, b: r.b, key: 'b', done: (r.done || []).includes('b') }]), // 회원 전용 등 본문을 못 가져온 링크는 언급으로 세지 않음
    ...(r.comments || []).map((c, i) => ({ ...c, kind: '댓글', date: c.date || r.date, url: r.url, src: r.sourceName, rid: r.id, b: r.b, post: r.title, key: 'c' + i, done: (r.done || []).includes('c' + i) })),
  ]).filter(m => m.text).map(m => ({ ...m, topic: repTopic(m.text) })); // 댓글은 자기 글만으로 분류 (영상 제목 주제가 묻어나지 않게)
}
function repSummary(b) { // 대시보드·평판 공용 실데이터 요약 (sentimentSummary와 같은 모양)
  const ms = repMentions(b), cnt = { 긍정: 0, 부정: 0, 중립: 0 }, pk = {}, nk = {}, EMO = /^[ㅠㅜㅎ]+$|^[^\p{L}\p{N}]+$/u; // 이모티콘은 판정에만 쓰고 키워드 통계에서는 제외
  for (const m of ms) { cnt[m.label]++; (m.pos || []).filter(w => !EMO.test(w)).forEach(w => pk[w] = (pk[w] || 0) + 1); (m.neg || []).filter(w => !EMO.test(w)).forEach(w => { const g = negGroup(w); nk[g] = (nk[g] || 0) + 1; }); }
  const top = o => Object.entries(o).map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
  return { real: true, total: ms.length, P: cnt.긍정, N: cnt.부정, neu: cnt.중립, score: (cnt.긍정 - cnt.부정) / ((cnt.긍정 + cnt.부정) || 1), pos: top(pk), neg: top(nk) };
}
const dashSentiment = b => { const r = repSummary(b); return r.total ? r : { ...sentimentSummary(b), real: false }; };
function repTrend(ms) { // 최근 30일 일별 감성지수 (언급 없는 날은 직전 값 유지)
  const days = Array.from({ length: 30 }, (_, i) => ymd(new Date(today().getTime() - (29 - i) * 864e5))), by = {};
  for (const m of ms) { const d = shortD(m.date); if (!by[d]) by[d] = { p: 0, n: 0, t: 0 }; by[d].t++; if (m.label === '긍정') by[d].p++; if (m.label === '부정') by[d].n++; }
  let last = 0; const vals = days.map(d => { const x = by[d]; if (x && x.p + x.n) last = (x.p - x.n) / (x.p + x.n); return last; });
  return { vals, days, by, active: days.filter(d => by[d]).length };
}
// ---------- 브랜드 관리 (브랜드 평판 모니터링) ----------
const REP_CHK = { naver_blog: '네이버 블로그', naver_cafe: '네이버 카페', naver_news: '네이버 뉴스', google_news: '구글 뉴스', youtube: '유튜브', instagram: '인스타그램', x: 'X', threads: '스레드', community: '커뮤니티', web: '웹문서' };
const REP_CH = [...Object.values(REP_CHK), '네이버 쇼핑라이브', '웹페이지'];
const REP_CH_HOW = { naver_blog: '관리 › API 연동 › 네이버 검색 API 키 필요', naver_cafe: '네이버 검색 API 키 필요', naver_news: '네이버 검색 API 키 필요', community: '네이버 검색 API 키 필요 (웹문서 중 커뮤니티 사이트)', web: '네이버 검색 API 키 필요', instagram: 'Meta 토큰 필요 (브랜드명 해시태그 게시물)', x: 'X API 유료 요금제 토큰(X_BEARER_TOKEN) 필요', threads: 'Threads API 토큰(THREADS_ACCESS_TOKEN) 필요' };
// 주제 분류 — 가장 많이 걸린 주제 하나로 배정(비율 합계 100%)
const REP_TOPICS = [
  ['CS·A/S', /A\/S|에이에스|AS ?센터|서비스 ?센터|수리|교환|환불|반품|보증|고장|불량|하자|결함/g],
  ['고객 응대', /상담|고객 ?센터|응대|문의|답변|친절|직원|매장|연락|전화|챗봇/g],
  ['제품·서비스', /제품|상품|기능|구성|옵션|사용법|어플|업데이트|호환|연동|블루투스|펌웨어|서비스|신제품|출시|라인업/g],
  ['효과·성능', /효과|성능|음질|화질|품질|소리|사운드|배터리|속도|내구|성분|효능|흡수|보습|발림|착용감|노이즈|출력|저음|고음|해상도/g],
  ['가격', /가격|가성비|비싸|비쌈|저렴|싸게|싸다|할인|세일|쿠폰|최저가|만 ?원|공구가|가격대|부담/g],
  ['디자인', /디자인|색상|컬러|예쁘|이쁘|외관|모양|패키지|포장|감성|스타일|마감|사이즈|크기|무게/g],
  ['배송·재고', /배송|택배|도착|출고|품절|재고|입고|발송/g],
  ['브랜드 인지·홍보', /광고|홍보|이벤트|협찬|체험단|공구|공동구매|프로모션|런칭|팝업|캠페인|앰배서더|인지도/g],
];
function repTopic(t) {
  const s = String(t || ''); let best = '기타', n = 0;
  for (const [k, re] of REP_TOPICS) { const c = (s.match(re) || []).length; if (c > n) { n = c; best = k; } }
  return best;
}
const sbar = parts => { const t = parts.reduce((s, p) => s + p[0], 0) || 1; return `<div class="sbar">${parts.filter(p => p[0]).map(([v, c, tl]) => `<i style="width:${v / t * 100}%;background:${c}" title="${esc(tl)} ${v}"></i>`).join('')}</div>`; };
const SC = { 긍정: 'var(--ok)', 중립: '#9aa3b5', 부정: 'var(--bad)' };
const repKw = b => ((S.rep || []).find(r => r.b === b && r.via === 'search' && r.kw) || {}).kw || brandName(b).replace(/\s*\(.*?\)\s*/g, ' ').trim();

function vRep() {
  const b = curBrand(), all = repItems(b), items = all.filter(r => r.via !== 'search'), found = all.filter(r => r.via === 'search');
  const ms = repMentions(b), su = repSummary(b), srv = MODE === 'server', caps = (S.apis || {}).brandCh || {}, st = (SUB.repSt || {})[b] || (b === 'all' ? SUB.repStLast : null) || null;
  const fl = sub('rl', '전체'), fs = sub('rs', '전체'), srcs = REP_CH.filter(c => ms.some(m => m.src === c)).concat([...new Set(ms.map(m => m.src))].filter(c => !REP_CH.includes(c)));
  const list = ms.filter(m => (fl === '전체' || m.label === fl) && (fs === '전체' || m.src === fs)).sort((a, b2) => String(b2.date).localeCompare(String(a.date)));
  const tr = repTrend(ms), bsel = b === 'all' ? S.brands[0].id : b;
  const T7 = today().getTime() - 7 * 864e5, T30 = today().getTime() - 30 * 864e5, negMs = ms.filter(m => m.label === '부정');
  const alerts = su.neg.slice(0, 8).map(x => { const hits = negMs.filter(m => (m.neg || []).some(w => negGroup(w) === x.k)), now = hits.filter(m => Date.parse(m.date) >= T7).length, prev = hits.filter(m => { const t = Date.parse(m.date); return t >= T30 && t < T7; }).length / 3.3; return { ...x, hits, now, prev, hit: now >= 2 && now >= Math.max(1, prev) * S.thr }; });
  const MAN = { '결함': '1) 접수 즉시 사과·교환 안내 2) 불량 사진 수집 3) 제조사 품질팀 에스컬레이션', '지연': '1) 현재 위치·예상 도착일 안내 2) 보상 정책 확인 3) 공지/FAQ 게시', '불친절': '1) 해당 지점 사실 확인 2) 고객 직접 연락·사과 3) 응대 교육', '가격': '1) 가치 소구 콘텐츠 강화 2) 분할결제 안내', 'A/S': '1) A/S 접수·소요 기간 안내 2) 대체품 제공 검토', '배송 늦음': '1) 택배사 조회 안내 2) 사과 쿠폰 검토', '연결 끊김': '1) 펌웨어·연결 가이드 링크 안내 2) 원격 상담', '재고': '1) 입고 일정 공지 2) 재입고 알림 신청 안내' };
  const best = ms.filter(m => m.label === '긍정' && m.text.length >= 20).sort((a, b2) => b2.score - a.score || b2.text.length - a.text.length).slice(0, 4);
  const mention = m => `<a class="item rep-m" href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener" title="원문 열기"><div class="row">${sentTag(m.label)}<span class="tag">${esc(m.src)}</span><span class="tag">${m.kind}</span><span class="tag">${esc(m.topic)}</span><b>${esc(m.author || '익명')}</b><small class="muted">${shortD(m.date)}</small><small class="muted">점수 ${m.score}</small>${m.post ? `<small class="muted">· ${esc(cut(m.post, 40))}</small>` : ''}<span class="muted" style="margin-left:auto">원문 ↗</span></div><span>${esc(cut(m.text, 220))}</span>${(m.pos || []).length || (m.neg || []).length ? `<small>${(m.pos || []).map(w => `<span class="up">+${esc(w)}</span>`).join(' ')} ${(m.neg || []).map(w => `<span class="dn">−${esc(w)}</span>`).join(' ')}</small>` : ''}</a>`;
  const issue = m => `<div class="item ${m.done ? 'muted' : ''}"><div class="row">${m.done ? '<span class="tag ok">대응 완료</span>' : '<span class="tag bad">미대응</span>'}<span class="tag">${esc(m.topic)}</span><span class="tag">${m.kind}</span><b>${esc(m.author || '익명')}</b><small class="muted">${shortD(m.date)} · 점수 ${m.score}</small><button class="btn sm" style="margin-left:auto" data-act="repdone" data-id="${m.rid}" data-k="${esc(m.key)}">${m.done ? '미대응으로' : '대응 완료'}</button></div>
    <a href="${esc(safeUrl(m.url))}" target="_blank" rel="noopener">${esc(cut(m.text, 200))} ↗</a>${(m.neg || []).length ? `<small>${m.neg.map(w => `<span class="dn">−${esc(w)}</span>`).join(' ')}</small>` : ''}</div>`;

  // ① 채널별 언급 분포
  const chs = REP_CH.map(c => { const x = ms.filter(m => m.src === c); return { c, n: x.length, p: x.filter(m => m.label === '긍정').length, ng: x.filter(m => m.label === '부정').length, key: Object.keys(REP_CHK).find(k => REP_CHK[k] === c) }; })
    .concat(srcs.filter(c => !REP_CH.includes(c)).map(c => { const x = ms.filter(m => m.src === c); return { c, n: x.length, p: x.filter(m => m.label === '긍정').length, ng: x.filter(m => m.label === '부정').length }; }));
  const chMax = Math.max(1, ...chs.map(x => x.n)), chState = x => { if (x.n) return ''; if (!x.key) return null; const s = st && st[x.key]; if (typeof s === 'string' && s.startsWith('실패')) return `<small class="dn">${esc(s)}</small>`; if (caps[x.key] === false || s === 'off') return `<small class="muted">미연동 — ${esc(REP_CH_HOW[x.key] || '')}</small>`; return '<small class="muted">언급 없음</small>'; };
  const chRows = chs.map(x => ({ x, s: chState(x) })).filter(o => o.s !== null);
  const pri = REP_CH.concat(srcs).filter((c, i, a) => a.indexOf(c) === i).map(c => ({ c, ns: negMs.filter(m => m.src === c).sort((a, b2) => (a.done - b2.done) || a.score - b2.score || String(b2.date).localeCompare(String(a.date))) })).filter(x => x.ns.length);
  // ② 긍정/부정 키워드
  const kwList = (arr, sign) => arr.slice(0, 10).map((x, i) => { const hits = ms.filter(m => sign > 0 ? (m.pos || []).includes(x.k) : (m.neg || []).some(w => negGroup(w) === x.k)).sort((a, b2) => sign > 0 ? b2.score - a.score : a.score - b2.score);
    return `<details class="item"><summary class="row"><b style="width:22px">${i + 1}</b><span style="width:110px">${esc(x.k)}</span>${bar(x.n, arr[0].n, sign > 0 ? 'var(--ok)' : 'var(--bad)')}<small>${fmt(x.n)}건</small></summary><div class="list">${hits.slice(0, 3).map(mention).join('')}</div></details>`; }).join('') || '<p class="muted">없음</p>';
  const topPosts = (lab, dir) => ms.filter(m => m.label === lab).sort((a, b2) => dir * (a.score - b2.score) || b2.text.length - a.text.length).slice(0, 3);
  // ③ 주제별
  const tps = [...REP_TOPICS.map(t => t[0]), '기타'].map(k => { const x = ms.filter(m => m.topic === k); return { k, x, n: x.length, p: x.filter(m => m.label === '긍정').length, ng: x.filter(m => m.label === '부정').length }; }).filter(t => t.n).sort((a, b2) => (a.k === '기타') - (b2.k === '기타') || b2.n - a.n);
  const tMax = Math.max(1, ...tps.map(t => t.n));
  const leg = `<div class="row" style="gap:12px;margin:6px 0"><small><i class="dot" style="background:${SC.긍정}"></i>긍정</small><small><i class="dot" style="background:${SC.중립}"></i>중립</small><small><i class="dot" style="background:${SC.부정}"></i>부정</small></div>`;
  const stack = (n, p, ng, mx) => `<div style="flex:1;min-width:80px"><div style="width:${Math.max(2, n / mx * 100)}%">${sbar([[p, SC.긍정, '긍정'], [n - p - ng, SC.중립, '중립'], [ng, SC.부정, '부정']])}</div></div>`;

  return `<div class="card"><h3>브랜드 키워드 모니터링 — 네이버·구글·유튜브·SNS 언급 수집</h3>
  <p class="note">브랜드 키워드로 채널별 언급을 한 번에 모아 긍정·부정·주제를 판정합니다. 다시 검색하면 새 글만 추가되고 같은 글은 갱신됩니다.</p>
  ${srv ? '' : '<div class="bad-box">⚠ 지금은 백엔드 없이 실행 중(로컬 데모)이라 수집할 수 없습니다. 운영 주소(서버 모드)에서 사용하세요.</div>'}
  <form class="row" data-form="repsearch"><label class="inline">브랜드 <select id="repb">${S.brands.map(x => `<option value="${x.id}" ${x.id === bsel ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
   <input id="repkw" value="${esc(repKw(bsel))}" placeholder="브랜드 키워드 (예: 바워스앤윌킨스)" style="flex:1;min-width:180px"><button class="btn primary" ${srv ? '' : 'disabled'}>채널 전체 검색</button>${found.length ? `<button type="button" class="btn" data-act="repclear">검색 결과 비우기 (${fmt(found.length)})</button>` : ''}<span id="repsprog" class="muted"></span></form>
  <div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px">${Object.entries(REP_CHK).map(([k, c]) => { const s = st && st[k], on = caps[k] !== false && s !== 'off', fail = typeof s === 'string' && s.startsWith('실패'); return `<span class="tag ${fail ? 'bad' : on ? 'ok' : 'warn'}" title="${esc(fail ? s : on ? '' : REP_CH_HOW[k] || '')}">${esc(c)} ${fail ? '실패' : on ? (typeof s === 'number' ? s + '건' : '연동') : '미연동'}</span>`; }).join('')}</div>
  ${caps.naver_blog === false ? '<p class="note">네이버 블로그·카페·뉴스·커뮤니티는 <b>관리 › API 연동 › 네이버 검색 API</b>에 키를 넣으면 함께 수집됩니다.</p>' : ''}</div>
  ${ms.length ? `
  <div class="kpis"><div class="kpi"><small>수집 글 (검색 + 링크)</small><b>${fmt(all.length)}</b></div><div class="kpi"><small>전체 언급 (본문+댓글)</small><b>${fmt(su.total)}</b></div><div class="kpi"><small>긍정</small><b class="up">${fmt(su.P)} <small>${pct(su.P / (su.total || 1))}</small></b></div><div class="kpi"><small>부정</small><b class="dn">${fmt(su.N)} <small>${pct(su.N / (su.total || 1))}</small></b></div><div class="kpi"><small>미대응 부정</small><b class="dn">${fmt(negMs.filter(m => !m.done).length)}</b></div></div>
  <div class="card"><h3>① 채널별 언급 분포 — ${esc(brandName(b))}</h3>${leg}
   <div class="list">${chRows.map(({ x, s }) => `<div class="row"><span style="width:120px">${esc(x.c)}</span>${x.n ? stack(x.n, x.p, x.ng, chMax) + `<small style="width:150px">${fmt(x.n)}건 · <span class="up">긍정 ${fmt(x.p)}</span> · <span class="dn">부정 ${fmt(x.ng)}</span></small>` : s}</div>`).join('')}</div>
   <h4 style="margin-top:16px">채널별 우선 대응 이슈 — 부정 글·댓글 (점수가 낮을수록 위)</h4>
   ${pri.length ? pri.map(({ c, ns }) => { const open = ns.filter(m => !m.done).length; return `<details class="item ${open ? 'bad-box' : ''}" ${open && pri.length <= 3 ? 'open' : ''}><summary class="row"><b>${esc(c)}</b><span>부정 ${fmt(ns.length)}건</span>${open ? `<span class="tag bad">미대응 ${fmt(open)}</span>` : '<span class="tag ok">모두 대응</span>'}</summary><div class="list">${ns.slice(0, 10).map(issue).join('')}${ns.length > 10 ? `<small class="muted">외 ${fmt(ns.length - 10)}건 — 아래 「언급 원문」에서 부정·${esc(c)}로 거르면 모두 볼 수 있습니다</small>` : ''}</div></details>`; }).join('') : '<p class="muted">부정 글이 없습니다.</p>'}</div>
  <div class="card"><h3>② 긍정 / 부정 비율 · 키워드 TOP 10</h3>
   ${sbar([[su.P, SC.긍정, '긍정'], [su.neu, SC.중립, '중립'], [su.N, SC.부정, '부정']])}
   <div class="row" style="gap:14px;margin:6px 0 12px"><span class="up">긍정 ${pct(su.P / (su.total || 1))} (${fmt(su.P)})</span><span class="muted">중립 ${pct(su.neu / (su.total || 1))} (${fmt(su.neu)})</span><span class="dn">부정 ${pct(su.N / (su.total || 1))} (${fmt(su.N)})</span><span class="muted">감성지수 ${su.score.toFixed(2)}</span></div>
   <div class="grid g2"><div><h4>긍정 키워드 TOP 10 <small class="muted">— 누르면 해당 글</small></h4><div class="list">${kwList(su.pos, 1)}</div></div><div><h4>부정 키워드 TOP 10 <small class="muted">— 누르면 해당 글</small></h4><div class="list">${kwList(su.neg, -1)}</div></div></div>
   <div class="grid g2" style="margin-top:12px"><div><h4>주요 긍정 글</h4><div class="list">${topPosts('긍정', -1).map(mention).join('') || '<p class="muted">없음</p>'}</div></div><div><h4>주요 부정 글</h4><div class="list">${topPosts('부정', 1).map(mention).join('') || '<p class="muted">없음</p>'}</div></div></div></div>
  <div class="card"><h3>③ 주제별 이슈 비율</h3><p class="note">글마다 가장 많이 언급된 주제 하나로 분류합니다 (CS·A/S, 고객 응대, 제품·서비스, 효과·성능, 가격, 디자인, 배송·재고, 브랜드 인지·홍보). 주제를 누르면 해당 부정 글이 열립니다.</p>${leg}
   <div class="list">${tps.map(t => `<details class="item"><summary class="row"><span style="width:130px"><b>${esc(t.k)}</b></span>${stack(t.n, t.p, t.ng, tMax)}<small style="width:190px">${pct(t.n / (ms.length || 1))} · ${fmt(t.n)}건 · <span class="dn">부정 ${pct(t.ng / (t.n || 1))}</span></small></summary><div class="list">${t.x.filter(m => m.label === '부정').sort((a, b2) => a.score - b2.score).slice(0, 5).map(mention).join('') || '<p class="muted">부정 글 없음</p>'}</div></details>`).join('')}</div></div>` : ''}
  <div class="card"><h3>④ 링크 등록 → 실데이터 수집 (검색에 안 잡힌 글 추가)</h3>
  <p class="note">유튜브 영상 · 인스타그램 · 네이버 블로그 · 네이버 카페 · 네이버 쇼핑라이브 · 일반 웹페이지 링크를 한 줄에 하나씩 붙여넣으세요. 서버가 원문과 댓글을 직접 가져와 감성·주제를 판정하고 위 지표에 반영합니다. 브랜드는 위에서 고른 브랜드로 저장됩니다.</p>
  <form class="list" data-form="repadd"><textarea id="repurls" placeholder="https://www.youtube.com/watch?v=영상ID&#10;https://blog.naver.com/아이디/글번호&#10;https://cafe.naver.com/카페/글번호&#10;https://www.instagram.com/p/게시물코드/"></textarea>
  <div class="row"><button class="btn primary" ${srv ? '' : 'disabled'}>수집 + 감성 분석</button>${items.length ? `<button type="button" class="btn" data-act="represync">등록 링크 다시 수집 (${items.length})</button>` : ''}<span id="repprog" class="muted"></span></div></form>
  ${(SUB.repErr || []).length ? `<div class="bad-box">${SUB.repErr.map(e => `✕ ${esc(e.input)} — ${esc(e.error)}`).join('<br>')}</div>` : ''}
  <p class="note">수집 범위: 유튜브 영상 정보·댓글(최대 300개) / 블로그 본문·댓글 / 카페 공개 글 본문·댓글(회원 전용 글은 제목만) / 쇼핑라이브 방송 정보·채팅 / 인스타그램 공개 미리보기. 감성 판정은 한국어 감성 사전(부정어·역접 처리) 기준입니다.</p>
  ${items.length ? `<details class="item" style="margin-top:8px"><summary class="row"><b>등록한 링크 ${items.length}개</b></summary><div class="list">${items.map(r => `<div class="item"><div class="row">${sentTag(r.overall.label)}<span class="tag">${esc(r.sourceName)}</span><a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener"><b>${esc(r.title || r.url)}</b> ↗</a></div>
    <small class="muted">${esc(brandName(r.b))} · ${esc(r.author || '-')} · 작성 ${shortD(r.date) || '-'} · 수집 ${shortD(r.at)} · 본문 ${sentTag(r.body.label)} · 댓글 ${(r.comments || []).length}건 (긍정 ${r.counts.긍정} / 부정 ${r.counts.부정} / 중립 ${r.counts.중립})${r.extra && r.extra.likes != null ? ' · 좋아요 ' + esc(r.extra.likes) : ''}${r.extra && r.extra.commentCount != null && !(r.comments || []).length ? ' · 댓글 수 ' + esc(r.extra.commentCount) : ''}${r.extra && r.extra.views ? ' · 조회 ' + fmt(r.extra.views) : ''}${r.extra && r.extra.followers ? ' · 팔로워 ' + esc(r.extra.followers) + ' · 게시물 ' + esc(r.extra.posts) : ''}</small>
    ${r.limited ? `<small class="dn">${esc(r.limited)}</small>` : ''}${r.text ? `<span class="muted">${esc(cut(r.text, 160))}</span>` : ''}
    <div class="row"><button class="btn sm" data-act="repre" data-id="${r.id}" ${srv ? '' : 'disabled'}>다시 수집</button><button class="btn sm" data-act="repdel" data-id="${r.id}">삭제</button></div></div>`).join('')}</div></details>` : ''}</div>
  ${ms.length ? `
  <div class="card"><h3>⑤ 긍·부정 언급 추이 — 감성지수 30일</h3>${tr.active >= 2 ? `${line(tr.vals, tr.vals[29] < tr.vals[0] ? 'var(--bad)' : 'var(--ok)')}<small class="muted">현재 ${tr.vals[29].toFixed(2)} (30일 전 ${tr.vals[0].toFixed(2)}) · 최근 30일 중 언급 있는 날 ${tr.active}일</small>` : `<p class="muted">최근 30일 안에 작성된 언급이 ${tr.active ? '하루치뿐' : '없어'} 추이를 그릴 수 없습니다.</p>`}</div>
  <div class="card"><h3>⑥ 부정 이슈 조기 경보</h3><div class="row"><label class="inline">임계 배수(직전 평균 대비) <input type="number" min="1" step=".5" value="${S.thr}" data-act="thr" style="width:80px"></label><span class="muted">최근 7일 부정 언급 수를 그 전 23일의 주 평균과 비교</span></div>
   <div class="list" style="margin-top:10px">${alerts.map(a => `<details class="item ${a.hit ? 'bad-box' : ''}"><summary class="row"><b>${esc(a.k)}</b><span>전체 ${a.n}건 · 최근 7일 ${a.now}건 / 직전 주평균 ${a.prev.toFixed(1)}건</span>${a.hit ? '<span class="tag bad">경보</span>' : '<span class="tag ok">정상</span>'}</summary>${MAN[a.k] ? `<span>대응 매뉴얼(초안): ${MAN[a.k]}</span>` : ''}<div class="list">${a.hits.slice(0, 5).map(mention).join('')}</div></details>`).join('') || '<p class="muted">부정 키워드가 없습니다.</p>'}</div></div>
  <div class="card"><h3>⑦ 언급 원문 (${fmt(list.length)}건) — 클릭하면 원문 링크로 이동</h3>
   <div class="row">${tabs('rl', ['전체', '긍정', '부정', '중립'].map(x => [x, x]), fl)}${srcs.length > 1 ? tabs('rs', [['전체', '모든 채널'], ...srcs.map(x => [x, x])], fs) : ''}</div>
   <div class="list" style="margin-top:10px">${list.slice(0, sub('rn', 40)).map(mention).join('') || '<p class="muted">해당 언급이 없습니다.</p>'}</div>
   ${list.length > sub('rn', 40) ? `<div class="row" style="margin-top:8px"><button class="btn" data-act="repmore">더 보기 (${fmt(list.length - sub('rn', 40))}건 남음)</button></div>` : ''}</div>
  <div class="card"><h3>⑧ 고품질 긍정 리뷰 → 위젯 · 카드뉴스</h3><div class="list">${best.map(x => `<div class="item"><span>“${esc(cut(x.text, 160))}”</span><small class="muted">${esc(x.src)} · ${esc(x.author || '익명')} · ${shortD(x.date)} · <a href="${esc(safeUrl(x.url))}" target="_blank" rel="noopener">원문 ↗</a></small><div class="row"><button class="btn sm" data-act="revcard" data-t="${esc(cut(x.text, 90))}">카드뉴스 PNG</button><button class="btn sm" data-act="revwidget" data-t="${esc(cut(x.text, 160))}">위젯 HTML 복사</button></div></div>`).join('') || '<p class="muted">20자 이상 긍정 언급이 아직 없습니다.</p>'}</div></div>` : '<div class="card"><p class="muted">아직 수집한 언급이 없습니다. 위에서 브랜드 키워드로 검색하거나 링크를 등록하면 채널 분포·긍부정·주제·우선 대응 이슈가 실데이터로 채워집니다.</p></div>'}`;
}
async function repSearch(kw, b) {
  const p = $('#repsprog'); if (p) p.textContent = '채널별 검색 중… (10~20초)';
  try {
    const j = await api('rep/search', { method: 'POST', body: { kw } }), now = new Date().toISOString();
    (SUB.repSt ||= {})[b] = SUB.repStLast = j.status; S.rep ||= [];
    let add = 0, upd = 0;
    for (const r of j.rows) {
      const old = S.rep.find(x => x.b === b && x.url === r.url);
      if (old) { if (old.via === 'search') { Object.assign(old, r, { id: old.id, b, at: now, done: old.done }); upd++; } continue; }
      S.rep.push({ id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36), b, at: now, ...r }); add++;
    }
    // 브랜드별 검색 결과는 최근 글 500건까지만 보관 (저장 용량)
    const mine = S.rep.filter(x => x.b === b && x.via === 'search').sort((a, c) => String(c.date || c.at).localeCompare(String(a.date || a.at)));
    if (mine.length > 500) { const drop = new Set(mine.slice(500).map(x => x.id)); S.rep = S.rep.filter(x => !drop.has(x.id)); }
    save(); render();
    const fails = Object.entries(j.status).filter(([, v]) => typeof v === 'string' && v.startsWith('실패')).map(([k]) => REP_CHK[k]);
    toast(`검색 완료 — 새 글 ${add}건 · 갱신 ${upd}건${fails.length ? ` · 실패: ${fails.join(', ')}` : ''}`);
  } catch (er) { if (p) p.textContent = ''; toast('검색 실패: ' + er.message); }
}
const cut = (s, n) => (s = String(s || '').replace(/\s+/g, ' ').trim()).length > n ? s.slice(0, n) + '…' : s;
async function repCollect(urls, b, replaceId) {
  const prog = t => { const p = $('#repprog'); if (p) p.textContent = t; };
  SUB.repErr = []; let done = 0, ok = 0;
  for (let i = 0; i < urls.length; i += 5) {
    const chunk = urls.slice(i, i + 5); prog(`수집 중… ${done}/${urls.length}`);
    try {
      const j = await api('rep/collect', { method: 'POST', body: { urls: chunk } });
      for (const r of j.rows) {
        if (!r.ok) { SUB.repErr.push(r); continue; }
        const { ok: _o, ...row } = r, old = (S.rep ||= []).find(x => x.id === replaceId || (x.b === b && (x.url === row.url || x.input === row.input)));
        if (old) Object.assign(old, row, { id: old.id, b: old.b }); else S.rep.unshift({ id: 'r' + Date.now().toString(36) + Math.floor(Math.random() * 999), b, ...row });
        ok++;
      }
    } catch (er) { chunk.forEach(x => SUB.repErr.push({ input: x, error: er.message })); }
    done += chunk.length;
  }
  save(); render(); toast(`수집 완료 ${ok}건${SUB.repErr.length ? ` · 실패 ${SUB.repErr.length}건` : ''}`);
}

// ---------- 6. 관리 ----------
function naverItem() {
  const on = (S.apis || {}).naversearch, ui = (S.apis || {}).naverSrc === 'ui', st = MODE === 'server' && USER.role === 'staff';
  return `<div class="item" style="margin-top:10px"><div class="row"><b>네이버 검색 API (인플루언서 후보 찾기)</b><span class="tag ${on ? 'ok' : 'warn'}">${on ? (ui ? '키 저장됨' : '키 있음') : '미연동'}</span></div>
   <p class="note" style="margin:4px 0">네이버 블로그·웹 글에 소개된 인스타그램 @계정을 카테고리별로 모으고, 인스타그램 API로 실제 팔로워를 확인합니다. Meta 「oEmbed Read」 승인 전에는 이것이 자동 후보 출처입니다. 무료(하루 25,000회).</p>
   ${SUB.navchk ? `<div class="${SUB.navchk.ok ? 'ok-box' : 'bad-box'}">${SUB.navchk.ok ? '✔ 네이버 검색 연결됨 — 인플루언서 발굴·등록에서 「더 찾기」를 누르세요' : '✕ ' + esc(SUB.navchk.error)}</div>` : ''}
   ${st ? `<form class="row" data-form="navkey" autocomplete="off" style="margin:8px 0 4px">
    <input id="navId" spellcheck="false" autocomplete="off" placeholder="${ui ? '바꾸려면 새 Client ID' : 'Client ID'}" style="width:220px">
    <input id="navSecret" type="password" autocomplete="new-password" spellcheck="false" placeholder="Client Secret" style="width:200px">
    <button class="btn primary" ${SUB.navSaving ? 'disabled' : ''}>${SUB.navSaving ? '확인 중…' : '저장하고 연결 확인'}</button>
    ${ui ? '<button type="button" class="btn" data-act="navkeydel">저장된 키 삭제</button>' : ''}</form>
   <p class="note" style="margin:0 0 6px">${ui && S.apis.naverAt ? esc(new Date(S.apis.naverAt).toLocaleString('ko-KR')) + ' 저장 · ' : ''}검색이 실제로 되는지 확인한 뒤에만 저장되며, 서버에만 보관되고 화면에는 다시 표시되지 않습니다.</p>` : ''}
   <details ${on ? '' : 'open'}><summary class="muted">발급 방법 (5분)</summary><ol class="note" style="margin:6px 0 0 18px;padding:0">
    <li><a href="https://developers.naver.com/apps/#/register" target="_blank" rel="noopener">네이버 개발자센터 › 애플리케이션 등록</a>에 네이버 아이디로 로그인합니다 (처음이면 이용약관 동의·휴대폰 인증).</li>
    <li>애플리케이션 이름: <b>위플랫폼 소셜미디어 관리</b> · 사용 API: <b>검색</b>을 고릅니다.</li>
    <li>비로그인 오픈 API 서비스 환경: <b>WEB 설정</b> · 웹 서비스 URL: <code>${esc(location.origin)}</code></li>
    <li>「등록하기」 후 내 애플리케이션 화면의 <b>Client ID</b>와 <b>Client Secret</b>(「보기」)을 위 칸에 붙여넣고 「저장하고 연결 확인」을 누릅니다.</li></ol></details></div>`;
}
function vAdmin() {
  const ST = USER.role === 'staff', b = S.brands, sb = sub('ab', b[0].id), cur = b.find(x => x.id === sb) || b[0];
  const API = [['naver', '네이버 (검색광고·블로그)'], ['google', 'Google Ads'], ['meta', 'Meta (Graph / 광고)'], ['ga4', 'GA4'], ['higgs', '힉스필드 (이미지·영상 생성)'], ['slack', 'Slack Webhook'], ['kakao', '카카오 알림톡']];
  return `${ST ? '' : '<div class="card"><h3>우리 브랜드 모니터링 설정</h3><p class="note" style="margin:0">모니터링할 SNS 채널·핵심 키워드·경쟁사를 직접 등록하세요. 여기서 등록한 내용은 위플랫폼 담당자와 함께 보며, 다른 고객사에는 보이지 않습니다.</p></div>'}${ST ? `<div class="grid g2"><div class="card"><h3>① 브랜드 등록</h3>${b.map(x => `<div class="row"><b>${esc(x.name)}</b>${DEFAULT_BRANDS.some(d => d.id === x.id) ? '' : `<button class="btn sm" data-act="brdel" data-id="${x.id}">삭제</button>`}</div>`).join('')}<form class="row" data-form="bradd"><input id="bn" placeholder="브랜드명 (예: Bose)" required><button class="btn primary">등록</button></form></div>
  <div class="card"><h3>② API 연동</h3><p class="note">비밀 키는 서버 환경변수로 설정하고, 여기서는 연동 상태만 표시합니다. 인스타그램 해시태그 API 토큰은 아래에서 직접 넣을 수 있습니다 (서버에만 보관).</p>${API.map(([k, l]) => `<div class="row"><span style="width:200px">${l}</span><button class="btn sm ${S.apis[k] ? 'on' : ''}" data-act="api" data-k="${k}">${S.apis[k] ? '연동됨' : '연동 대기'}</button></div>`).join('')}
  <div class="item" style="margin-top:10px"><div class="row"><b>인스타그램 해시태그 API (인플루언서 카테고리별 수집)</b><span class="tag ${S.apis.igmeta ? 'ok' : 'warn'}">${S.apis.igmeta ? (S.apis.metaSrc === 'ui' ? '토큰 저장됨' : '키 있음') : '미연동'}</span>${MODE === 'server' ? '<button class="btn sm" data-act="metacheck">연동 확인</button>' : ''}</div>
   ${SUB.metachk ? `<div class="${SUB.metachk.ok ? 'ok-box' : 'bad-box'}">${SUB.metachk.ok ? `✔ @${esc(SUB.metachk.username)} (팔로워 ${fmt(SUB.metachk.followers)}) 계정으로 연결됨 · API ${esc(SUB.metachk.version)} · ${SUB.metachk.missing && SUB.metachk.missing.length ? '<br>⚠ 토큰에 빠진 권한: <b>' + esc(SUB.metachk.missing.join(', ')) + '</b>' : ''}<br>계정 조회(Business Discovery · 팔로워 확인): ${SUB.metachk.bd === 'ok' ? '<b>가능</b>' : '<b>✕</b> ' + esc(SUB.metachk.bd || '확인 안 됨')}<br>게시물 작성자 확인(oEmbed): ${SUB.metachk.oembed === 'ok' ? '가능' : esc(SUB.metachk.oembed)}` : '✕ ' + esc(SUB.metachk.error)}</div>` : ''}
   ${MODE === 'server' && USER.role === 'staff' ? `<form class="row" data-form="metatok" autocomplete="off" style="margin:8px 0 4px">
    <input id="metaTok" type="password" autocomplete="new-password" spellcheck="false" placeholder="${S.apis.metaSrc === 'ui' ? '토큰을 바꾸려면 새 토큰을 붙여넣기' : 'Meta 시스템 사용자 토큰 붙여넣기 (EAA…)'}" style="flex:1;min-width:260px">
    <input id="metaIg" inputmode="numeric" placeholder="인스타 계정 ID (비우면 자동)" style="width:200px">
    <button class="btn primary" ${SUB.metaSaving ? 'disabled' : ''}>${SUB.metaSaving ? '확인 중…' : '저장하고 연동 확인'}</button>
    ${S.apis.metaSrc === 'ui' ? '<button type="button" class="btn" data-act="metatokdel">저장된 토큰 삭제</button>' : ''}</form>
   <p class="note" style="margin:0 0 6px">${S.apis.metaSrc === 'ui' ? '관리 화면에서 넣은 토큰 사용 중' + (S.apis.metaAt ? ' (' + esc(new Date(S.apis.metaAt).toLocaleString('ko-KR')) + ' 저장)' : '') + ' · ' : S.apis.metaSrc === 'secret' ? '서버 비밀값 토큰 사용 중 · ' : ''}토큰은 연동 확인을 통과해야 저장되며, 서버에만 보관되고 화면에는 다시 표시되지 않습니다.</p>` : ''}
   <details><summary class="muted">설정 방법</summary><ol class="note" style="margin:6px 0 0 18px;padding:0">
    <li>우리 인스타그램 계정을 <b>비즈니스(또는 크리에이터) 계정</b>으로 바꾸고 Facebook 페이지에 연결합니다.</li>
    <li>developers.facebook.com › 앱 만들기(비즈니스) › 제품에 <b>Facebook 로그인 · Instagram Graph API</b>를 추가합니다.</li>
    <li>권한 instagram_basic · <b>instagram_manage_insights</b> · pages_show_list · pages_read_engagement · business_management · <b>ads_read</b> (계정 조회에 필요), 기능 <b>Instagram Public Content Access</b>(해시태그 검색)와 <b>oEmbed Read</b>(게시물 작성자 확인)를 켭니다. 앱 관리자 본인 계정으로 쓰면 앱 검수 없이 됩니다.</li>
    <li>비즈니스 관리자 › 시스템 사용자에서 위 권한으로 <b>만료 없는 토큰</b>을 발급합니다 (Graph API 탐색기 토큰은 60일 뒤 만료).</li>
    <li>Graph API 탐색기에서 <code>me/accounts?fields=instagram_business_account</code> 로 <b>인스타그램 비즈니스 계정 ID</b>를 확인합니다.</li>
    <li>studio/worker 폴더에서 <code>npx wrangler secret put META_ACCESS_TOKEN</code>, <code>npx wrangler secret put IG_USER_ID</code> 를 실행해 값을 넣고, 이 화면에서 「연동 확인」을 누릅니다. 작성자 확인이 안 되면 <code>META_OEMBED_TOKEN</code>에 「앱ID|클라이언트 토큰」을 넣습니다.</li></ol></details></div>${naverItem()}</div></div>` : ''}
  <div class="card"><h3>${ST ? '③ 플랫폼 등록 · ④ 핵심 키워드' : '① 모니터링 채널 · ② 핵심 키워드'} — ${tabs('ab', b.map(x => [x.id, x.name]), cur.id)}</h3>
  <div class="grid g2"><div class="list"><h4>${ST ? '채널 링크 (자동화 업로드 대상)' : 'SNS 채널 링크 (모니터링 대상)'}</h4>${['website', ...CONTENT_PLATFORMS, 'youtube'].map(p => `<label>${p}<input data-act="plat" data-b="${cur.id}" data-p="${p}" value="${esc((S.platforms[cur.id] || {})[p] || '')}" placeholder="https://"></label>`).join('')}</div>
  <div class="list"><h4>핵심 키워드</h4><div class="row">${cur.kw.map((k, i) => `<span class="tag">${esc(k)} <a data-act="kwdel" data-b="${cur.id}" data-i="${i}" style="cursor:pointer">✕</a></span>`).join('')}</div><form class="row" data-form="kwadd" data-b="${cur.id}"><input id="nk" placeholder="키워드 추가" required><button class="btn primary">추가</button></form>
  ${ST ? `<h4>계정 연동 (자동 업로드 매체)</h4><div class="row">${['메타', '유튜브', '틱톡', 'X'].map(p => `<button class="btn sm ${S.social[p] ? 'on' : ''}" data-act="soc" data-p="${p}">${p} ${S.social[p] ? '연동됨' : '로그인 연동'}</button>`).join('')}</div><p class="note">현재는 연동 상태 토글(모의)입니다. 실제 로그인 연동은 각 매체 OAuth 구현 단계입니다.</p>` : ''}</div></div></div>
  ${MODE === 'server' && ST ? `<div class="card"><h3>광고 계정 연동 · 지표 수집</h3><p class="note">매체 토큰·키는 서버 환경변수로 설정하고, 여기서는 브랜드별 계정 ID만 입력합니다. 6시간마다 최근 7일을 자동 갱신합니다.</p>${S.brands.map(b => `<div class="row"><b style="width:190px">${esc(b.name)}</b>${[['meta', 'Meta 광고계정 ID (act_…)'], ['naver', '네이버 검색광고 고객 ID'], ['google', 'Google Ads 고객 ID']].map(([k, ph]) => `<input style="max-width:210px" placeholder="${ph}" data-act="acct" data-b="${b.id}" data-k="${k}" value="${esc((S.adAccounts[b.id] || {})[k] || '')}">${(ADS_STATUS[b.id + '/' + k] || {}).ok === false ? `<span class="tag bad" title="${esc(ADS_STATUS[b.id + '/' + k].error)}">실패</span>` : ADS_STATUS[b.id + '/' + k] ? `<span class="tag ok">${ADS_STATUS[b.id + '/' + k].rows}행</span>` : ''}`).join('')}</div>`).join('')}<div class="row" style="margin-top:8px"><button class="btn primary" data-act="adsync">지금 수집 (최근 90일)</button></div></div>` : ''}
  ${ST ? `<div class="card"><h3>⑥ 인플루언서 카테고리 관리</h3><p class="note">인플루언서 발굴·등록의 카테고리 목록입니다. 해시태그는 그 카테고리 인플루언서를 찾을 때 쓰는 검색 단서입니다 (쉼표로 구분).</p>
   ${table(['카테고리', '설명', '해시태그', ''], icats().map((c, i) => [`<input data-act="icatf" data-i="${i}" data-f="name" value="${esc(c.name)}" style="width:150px">`, `<textarea data-act="icatf" data-i="${i}" data-f="desc" style="width:100%;min-height:44px">${esc(c.desc || '')}</textarea>`, `<input data-act="icatf" data-i="${i}" data-f="tags" value="${esc(c.tags.join(', '))}" style="width:100%">`, `<button class="btn sm" data-act="icatdel" data-i="${i}">삭제</button>`]))}
   <form class="row" data-form="icatadd" style="margin-top:8px"><input id="icatn" placeholder="카테고리 이름" style="width:140px"><input id="icatt" placeholder="해시태그 (쉼표로 구분)" style="flex:1"><button class="btn">카테고리 추가</button><button type="button" class="btn" data-act="icatreset">기본값으로</button></form></div>` : ''}
  <div class="card"><h3>${ST ? '⑤ 경쟁사 링크 (최대 10개)' : '③ 경쟁사 링크 — ' + esc(cur.name) + ' (최대 10개)'}</h3>${S.competitors.map((c, i) => ST || c.b === cur.id ? `<div class="row"><b>${esc(c.name)}</b>${ST && c.b ? `<span class="tag">${esc((S.brands.find(x => x.id === c.b) || { name: c.b }).name)} 고객사 등록</span>` : ''}<span class="muted">${esc(c.url)}</span><button class="btn sm" data-act="cdel" data-i="${i}">삭제</button></div>` : '').join('')}<form class="row" data-form="cadd" data-b="${ST ? '' : cur.id}"><input id="cn" placeholder="경쟁사명" required style="max-width:200px"><input id="cu" placeholder="https://… (광고 투명성 센터/SNS 링크)" style="max-width:380px"><button class="btn primary">추가 (${S.competitors.filter(c => (c.b || '') === (ST ? '' : cur.id)).length}/10)</button></form></div>
  ${ST ? '<div class="card"><h3>데이터 초기화</h3><button class="btn" data-act="reset">로컬 데이터 초기화</button></div>' : ''}`;
}

// ---------- 라우팅/렌더 ----------
const VIEWS = { dash: vDash, img: vImg, vid: vVid, lib: vLib, cal: vCal, comp: vComp, ifind: vIfind, icamp: vIcamp, rep: vRep, admin: vAdmin };
function render() {
  const bs = USER.role === 'client' ? S.brands.filter(b => USER.brands.includes(b.id)) : S.brands;
  if (!bs.some(b => b.id === S.sel) && !(S.sel === 'all' && USER.role === 'staff')) S.sel = bs[0].id;
  $('#brandSel').innerHTML = (USER.role === 'staff' ? '<option value="all">전체 브랜드</option>' : '') + bs.map(b => `<option value="${b.id}" ${b.id === S.sel ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
  $('#brandSel').value = S.sel;
  $('#nav').innerHTML = NAV.map(([k, l, role]) => k === 'grp' ? (role && USER.role !== role ? '' : `<div class="grp">${l}</div>`) : (false ? '' : `<a data-act="go" data-p="${k}" class="${k === PAGE ? 'on' : ''}">${l}</a>`)).join('');
  $('#crumb').textContent = TITLES[PAGE]; $('#who').textContent = USER.name;
  $('#view').innerHTML = VIEWS[PAGE]();
}
function go(p) { PAGE = p; location.hash = p; render(); scrollTo(0, 0);
  if (MODE === 'server' && (p === 'ifind' || p === 'admin' || p === 'rep')) api('integrations').then(a => { const ch = JSON.stringify(a) !== JSON.stringify(S.apis); S.apis = a; if (ch && PAGE === p) render(); }).catch(() => { }); }

const ACT = {
  go: e => go(e.dataset.p), print: () => print(), logout: async () => { sessionStorage.removeItem('wps_u'); if (MODE === 'server') await api('logout', { method: 'POST' }).catch(() => { }); location.reload(); },
  sub: e => { SUB[e.dataset.k] = e.dataset.v; if (e.dataset.k === 'period') { S.period = e.dataset.v; save(); } render(); },
  kwclear: () => { SUB.kwq = ''; SUB.kwReal = null; render(); },
  mkimg: mkImg, mkvid: mkVid, savevid: () => { VID && addLib({ type: '영상', title: VID.title, thumb: VID.thumb }); render0(); },
  dlimg: () => IMG_CUTS && IMG_CUTS.forEach((c, i) => dlCanvas(c, `cardnews-${i + 1}.png`)),
  saveimg: e => { if (!IMG_CUTS) return; if (e.dataset.warn && !confirm('정책 검수에서 경고가 있습니다. 그래도 저장할까요?')) return; addLib({ type: '이미지 4컷', title: IMG_CUTS.meta.title, thumb: thumb(IMG_CUTS[0]) }); },
  liblater: e => { const x = S.lib.find(i => i.id === e.dataset.id); x.up = ymd(new Date(new Date(x.up).getTime() + 864e5)); x.status = '예약'; save(); render(); },
  libdel: e => { S.lib = S.lib.filter(i => i.id !== e.dataset.id); save(); render(); },
  calp: () => { CAL = new Date(CAL.getFullYear(), CAL.getMonth() - 1, 1); render(); }, caln: () => { CAL = new Date(CAL.getFullYear(), CAL.getMonth() + 1, 1); render(); },
  evdel: e => { S.events = S.events.filter(x => x.id !== e.dataset.id); save(); render(); },
  evsug: e => { S.events.push({ id: 'e' + Date.now(), d: ymd(new Date(CAL.getFullYear(), +e.dataset.m - 1, 15)), ch: '인스타그램', t: e.dataset.t }); save(); toast('추가됨'); render(); },
  addcamp: e => { const x = INFL.find(i => i.id == e.dataset.id); if (S.camps.some(c => c.iid == x.id)) return toast('이미 추가됨'); S.camps.push({ id: 'c' + Date.now(), iid: x.id, name: x.name, goal: e.dataset.g, step: 0, due: ymd(new Date(today().getTime() + 14 * 864e5)), log: [`${x.name} 제안서 발송(모의)`] }); save(); toast('캠페인에 추가'); },
  campnext: e => { const c = S.camps.find(x => x.id === e.dataset.id); c.step++; (c.log ||= []).push(`${c.name} → ${CSTEP[c.step]}`); save(); render(); },
  campdue: e => { S.camps.find(x => x.id === e.dataset.id).due = e.value; save(); render(); },
  campremind: e => { const c = S.camps.find(x => x.id === e.dataset.id); (c.log ||= []).push(`${c.name} 포스팅 일정 리마인드 발송(모의) ${new Date().toLocaleTimeString('ko-KR')}`); save(); render(); },
  thr: e => { S.thr = Math.max(1, +e.value || 2); save(); render(); },
  revcard: e => { const cv = document.createElement('canvas'); drawCard(cv, 1, '“' + e.dataset.t + '”', 1080, 1920, brandName(curBrand()), '고객 리뷰'); dlCanvas(cv, 'review-card.png'); },
  revwidget: e => { const h = `<blockquote style="border-left:4px solid #2f5bea;padding:12px 16px;font:15px sans-serif">“${esc(e.dataset.t)}”<br><small>— ${esc(brandName(curBrand()))} 고객 리뷰</small></blockquote>`; navigator.clipboard?.writeText(h).then(() => toast('위젯 HTML 복사됨'), () => prompt('복사:', h)); },
  brdel: e => { S.brands = S.brands.filter(b => b.id !== e.dataset.id); save(); render(); },
  api: e => { if (MODE === 'server') return toast('서버 환경변수로 설정합니다 (studio/README.md)'); S.apis[e.dataset.k] = !S.apis[e.dataset.k]; save(); render(); },
  soc: e => { S.social[e.dataset.p] = !S.social[e.dataset.p]; save(); render(); },
  kwdel: e => { S.brands.find(b => b.id === e.dataset.b).kw.splice(+e.dataset.i, 1); save(); render(); },
  cdel: e => { S.competitors.splice(+e.dataset.i, 1); save(); render(); },
  reset: () => { if (confirm('이 브라우저에 저장된 모든 데이터를 초기화할까요?')) { localStorage.removeItem(KEY); location.reload(); } },
  acct: e => { ((S.adAccounts[e.dataset.b] ||= {})[e.dataset.k] = e.value.trim()); save(); },
  adsync: async e => { e.disabled = true; toast('수집 중… (잠시 걸릴 수 있습니다)'); try { const r = await api('ads/sync', { method: 'POST', body: { days: 90 } }); if (r.busy) toast('이미 수집 중입니다'); else toast(r.results.length ? '수집 완료: ' + r.results.map(x => x.tag + (x.ok ? ' ' + x.rows + '행' : ' 실패')).join(', ') : '수집할 계정이 없습니다 (계정 ID · 서버 키 확인)'); await reloadAds(); } catch (er) { toast('수집 실패: ' + er.message); } render(); },
  ifield: e => { const r = S.influencers.find(x => x.id === e.dataset.id), f = e.dataset.f; if (!r) return; r[f] = f === 'er' ? (+e.value || 0) / 100 : ['followers', 'posts30'].includes(f) ? +e.value || 0 : e.value.trim(); save(); render(); },
  idel: e => { if (!confirm('이 후보를 삭제할까요?')) return; S.influencers = S.influencers.filter(x => x.id !== e.dataset.id); save(); render(); },
  iqueue: e => { const r = S.influencers.find(x => x.id === e.dataset.id); r.status = '컨택 대기'; r.goal ||= sub('ig', '리뷰'); ilog(r, '컨택 대기로 이동'); save(); toast('컨택 관리로 이동'); render(); },
  ireen: async e => { const r = S.influencers.find(x => x.id === e.dataset.id); toast('분석 중…'); await enrich([r]); save(); render(); },
  ist: e => { const r = S.influencers.find(x => x.id === e.dataset.id); r.status = e.value; ilog(r, '상태 → ' + e.value); if (['컨택함', '회신 받음', '협의중'].includes(e.value) && !r.next) r.next = ymd(new Date(today().getTime() + 3 * 864e5)); save(); render(); },
  igoal: e => { S.influencers.find(x => x.id === e.dataset.id).goal = e.value; save(); render(); },
  inext: e => { S.influencers.find(x => x.id === e.dataset.id).next = e.value; save(); render(); },
  inote: e => { S.influencers.find(x => x.id === e.dataset.id).note = e.value; save(); },
  isent: e => { const r = S.influencers.find(x => x.id === e.dataset.id); r.status = '컨택함'; r.next = ymd(new Date(today().getTime() + 3 * 864e5)); ilog(r, '제안 발송 완료'); save(); render(); },
  ifollow: e => { const r = S.influencers.find(x => x.id === e.dataset.id); r.next = ymd(new Date(today().getTime() + 3 * 864e5)); ilog(r, '팔로업 완료'); save(); render(); },
  ilog: e => { const r = S.influencers.find(x => x.id === e.dataset.id); if (r) { ilog(r, e.dataset.m); save(); } },
  icopy: e => { const r = S.influencers.find(x => x.id === e.dataset.id), t = fillTpl(tpl().dm, r); ilog(r, 'DM 문구 복사'); save(); navigator.clipboard?.writeText(t).then(() => toast('DM 문구 복사됨 — 프로필 열어 붙여넣기'), () => prompt('복사:', t)); },
  itpl: e => { S.tpl = { ...tpl(), [e.dataset.k]: e.value }; save(); },
  repdel: e => { if (!confirm('이 링크의 수집 데이터를 삭제할까요?')) return; S.rep = S.rep.filter(x => x.id !== e.dataset.id); save(); render(); },
  repre: e => { const r = S.rep.find(x => x.id === e.dataset.id); if (r) { toast('다시 수집 중…'); repCollect([r.input || r.url], r.b, r.id); } },
  repdone: e => { const r = (S.rep || []).find(x => x.id === e.dataset.id); if (!r) return; const k = e.dataset.k, d = r.done || []; r.done = d.includes(k) ? d.filter(x => x !== k) : [...d, k]; save(); render(); },
  repclear: () => { const b = curBrand(), n = repItems(b).filter(r => r.via === 'search').length; if (!n || !confirm(`${brandName(b)} 키워드 검색으로 모은 글 ${n}건을 지울까요? (직접 등록한 링크는 남습니다)`)) return; S.rep = S.rep.filter(r => !(r.via === 'search' && (b === 'all' || r.b === b))); save(); render(); },
  represync: () => { const its = repItems(curBrand()).filter(r => r.via !== 'search'); if (!its.length) return; toast(its.length + '개 링크 다시 수집 중…'); (async () => { for (const r of its) await repCollect([r.input || r.url], r.b, r.id); })(); },
  repmore: () => { SUB.rn = sub('rn', 40) + 40; render(); },
  catrun: async e => { const cat = icats().find(c => c.id === e.dataset.id); if (!cat || SUB.catRun) return; const D = catDb(cat.id, true), HT = (S.htag ||= {}), u7 = htUsed7();
    const oeOff = !!(HT.oeOff && Date.now() - new Date(HT.oeOff) < 3 * 864e5); // oEmbed 승인 전: 해시태그 게시물은 작성자를 알 수 없어 검색 한도만 씀
    let tags = []; if (!oeOff && D.queue.filter(k => String(k).startsWith('@')).length < 20 && cat.tags.length) { const n = cat.tags.length, ti = D.ti || 0; for (let k = 0; k < n && tags.length < 2; k++) { const t = cat.tags[(ti + k) % n].replace(/^#/, ''); if (u7.includes(t) || u7.length + tags.filter(x => !u7.includes(x)).length < 30) tags.push(t); } D.ti = (ti + Math.max(1, tags.length)) % n; }
    if (!oeOff && !tags.length && !D.queue.length && (S.apis || {}).igmeta) return toast('해시태그 검색 한도(7일 30개)를 모두 썼습니다. 며칠 뒤 다시 시도하거나 이미 쓴 해시태그를 카테고리에 넣으세요');
    SUB.catRun = cat.id; render();
    try { const j = await api('ig/category', { method: 'POST', body: { cat: cat.name, tags, ntags: cat.tags, np: D.np || 0, oeOff, tagIds: HT.ids || {}, queue: D.queue, skip: D.seen.concat(D.rows.map(r => '@' + r.username)) } });
      HT.ids = { ...(HT.ids || {}), ...(j.tagIds || {}) }; if ('np' in j) D.np = j.np; if ('oeOff' in j) HT.oeOff = j.oeOff ? new Date().toISOString() : null; HT.used ||= {}; (j.usedTags || []).forEach(t => HT.used[t] = new Date().toISOString());
      if (j.meta) S.apis = { ...(S.apis || {}), igmeta: true };
      if (j.need && !j.meta && !(j.rows || []).length) { D.need = true; D.notes = j.notes; } else { D.need = false; mergeCat(D, j.rows); D.queue = j.queue || []; D.seen = [...new Set(D.seen.concat(j.checked || []))].slice(-2000); D.used = j.used; D.notes = j.notes; D.at = new Date().toLocaleString('ko-KR');
        toast(cat.name + ': 계정 ' + (j.checked || []).length + '개 확인 → ' + j.rows.filter(r => r.followers >= +sub('icmin', 10000)).length + '명 추가' + (j.queue && j.queue.length ? ' · 남은 후보 ' + j.queue.length + '개' : '')); }
    } catch (er) { toast('수집 실패: ' + er.message); }
    SUB.catRun = null; save(); render(); },
  navkeydel: async () => { if (!confirm('저장한 네이버 검색 API 키를 삭제할까요?')) return; try { await api('settings/naver', { method: 'DELETE' }); S.apis = await api('integrations').catch(() => S.apis); SUB.navchk = null; toast('삭제했습니다'); } catch (er) { toast(er.message); } render(); },
  metatokdel: async () => { if (!confirm('관리 화면에서 저장한 Meta 토큰을 삭제할까요? 인플루언서 카테고리 수집이 멈춥니다.')) return; try { await api('settings/meta', { method: 'DELETE' }); S.apis = await api('integrations').catch(() => S.apis); SUB.metachk = null; toast('토큰을 삭제했습니다'); } catch (er) { toast(er.message); } render(); },
  metacheck: async () => { toast('Meta 연동 확인 중…'); try { SUB.metachk = await api('ig/metacheck'); } catch (er) { SUB.metachk = { ok: false, error: er.message }; } render(); },
  catadd: e => { const D = catDb(e.dataset.c), x = D.rows.find(r => r.username === e.dataset.u), cat = icats().find(c => c.id === e.dataset.c), b = sub('igb2', curBrand() === 'all' ? S.brands[0].id : curBrand()); if (!x) return;
    if ((S.influencers || []).some(r => inflKey(r.b, r.pf, r.u) === inflKey(b, 'instagram', x.username))) return toast('이미 등록된 계정입니다');
    (S.influencers ||= []).push(newInfl({ pf: 'instagram', ...x }, b, { cat: cat ? cat.name : '' })); save(); toast('@' + x.username + ' 후보 등록'); render(); },
  cathide: e => { const x = catDb(e.dataset.c).rows.find(r => r.username === e.dataset.u); if (x) { x.hide = true; save(); render(); } },
  icatf: e => { S.icats = icats().map(c => ({ ...c, tags: [...c.tags] })); const c = S.icats[+e.dataset.i]; if (!c) return; if (e.dataset.f === 'name') c.name = e.value.trim() || c.name; else if (e.dataset.f === 'desc') c.desc = e.value.trim(); else c.tags = e.value.split(/[,\s#]+/).map(t => t.trim()).filter(Boolean); save(); },
  icatdel: e => { S.icats = icats().filter((c, i) => i !== +e.dataset.i); save(); render(); },
  icatreset: () => { if (!confirm('카테고리 목록을 기본값(10개)으로 되돌릴까요? 수집한 인플루언서 목록은 유지됩니다.')) return; S.icats = DEFAULT_ICATS.map(c => ({ ...c, tags: [...c.tags] })); save(); render(); },
  sendtoggle: () => { SUB.sendOpen = !SUB.sendOpen; render(); },
  sendsel: e => { (SUB.sendSel ||= {})[e.dataset.id] = e.checked; },
  semail: e => { const r = S.influencers.find(x => x.id === e.dataset.id), v = e.value.trim(); if (!r || !v) return; if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(v)) return toast('이메일 주소 형식을 확인하세요'); r.email = v; ilog(r, '이메일 등록 (' + v + ')'); if ((S.apis || {}).mail) (SUB.sendCh ||= {})[r.id] = 'email'; save(); render(); toast('이메일을 저장했습니다'); },
  sendtest: async e => { const to = (document.getElementById('sendTestTo') || {}).value?.trim() || ''; SUB.sendTestTo = to; if (!/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) return toast('테스트로 받을 이메일을 입력하세요'); const t = tpl(), r = sendTargets()[0] || { u: 'influencer', name: '인플루언서', b: S.sel, goal: '리뷰' }; e.disabled = true; try { const j = await api('ig/send', { method: 'POST', body: { channel: 'email', email: to, subject: '[테스트] ' + fillTpl(t.subject, r), text: fillTpl(t.body, r) } }); toast('테스트 메일을 보냈습니다 (' + (j.via === 'brevo' ? 'Brevo' : 'Gmail') + ') → ' + to + ' 받은편지함을 확인하세요'); } catch (er) { toast(er.message); } e.disabled = false; },
  sendch: e => { (SUB.sendCh ||= {})[e.dataset.id] = e.value; render(); },
  senddm: e => { const r = S.influencers.find(x => x.id === e.dataset.id); if (!r) return; const text = fillTpl(tpl().dm, r); window.open(!r.pf || r.pf === 'instagram' ? 'https://ig.me/m/' + encodeURIComponent(r.u) : pUrl(r), '_blank', 'noopener'); navigator.clipboard?.writeText(text).catch(() => { }); (SUB.sendRes ||= {})[r.id] = { ok: true, open: true, msg: '문구 복사됨 · ' + (!r.pf || r.pf === 'instagram' ? 'DM 창' : PFN[r.pf] + ' 프로필') + ' 열림 → 메시지/이메일로 붙여넣고 전송' }; ilog(r, 'DM 창 열기 (문구 복사)'); save(); render(); },
  sentok: e => { const r = S.influencers.find(x => x.id === e.dataset.id); if (!r) return; markSent(r, 'DM 발송 (직접)'); (SUB.sendRes ||= {})[r.id] = { ok: true, msg: '발송 완료 처리 · 3일 후 팔로업' }; save(); render(); },
  sendrun: async e => {
    const t = tpl(), sel = SUB.sendSel || {}, list = sendTargets().filter(r => sel[r.id] !== false && !((SUB.sendRes || {})[r.id] || {}).ok), api1 = list.filter(r => sendCh(r) !== 'open'), man = list.length - api1.length;
    if (!list.length) return toast('발송할 대상이 없습니다');
    if (api1.length && !confirm(api1.length + '명에게 지금 실제로 발송합니다 (이메일·인스타 DM). 계속할까요?')) return;
    e.disabled = true; SUB.sendRes ||= {};
    for (const r of api1) {
      const ch = sendCh(r);
      try { await api('ig/send', { method: 'POST', body: { channel: ch, username: r.u, email: r.email, subject: fillTpl(t.subject, r), text: fillTpl(ch === 'email' ? t.body : t.dm, r) } }); markSent(r, ch === 'email' ? '이메일 발송 (' + r.email + ')' : '인스타 DM 발송 (API)'); SUB.sendRes[r.id] = { ok: true, msg: (ch === 'email' ? '메일' : 'DM') + ' 발송 완료' }; }
      catch (er) { SUB.sendRes[r.id] = { ok: false, msg: er.message }; }
    }
    list.filter(r => sendCh(r) === 'open').forEach(r => { if (!SUB.sendRes[r.id]) SUB.sendRes[r.id] = { ok: false, msg: '「DM 열기」를 눌러 보내세요' }; });
    save(); render(); toast(api1.length ? '발송 결과를 확인하세요' : man + '명은 「DM 열기」로 한 명씩 보내세요');
  },
  plat: e => { ((S.platforms[e.dataset.b] ||= {})[e.dataset.p] = e.value); save(); },
};
const ilog = (r, m) => { (r.log ||= []).push({ t: new Date().toLocaleString('ko-KR'), m }); };
function mergeCat(D, rows) { const T = new Date().toLocaleDateString('ko-KR');
  for (const x of rows || []) { if (x.error) continue; const o = D.rows.find(r => r.username.toLowerCase() === x.username.toLowerCase()), v = { username: x.username, name: x.name, followers: x.followers, mediaCount: x.mediaCount, er: x.er, avatar: x.avatar, recent: (x.recent || []).slice(0, 2), source: x.source, at: T };
    o ? Object.assign(o, v, { recent: v.recent.length ? v.recent : o.recent }) : D.rows.push(v); }
  D.rows.sort((a, b) => b.followers - a.followers); if (D.rows.length > 300) D.rows.length = 300; }
async function enrichGraph(rs) { // Graph API(Business Discovery) 분석
  if (MODE !== 'server' || !(S.apis && S.apis.instagram)) return;
  try {
    const j = await api('ig/enrich', { method: 'POST', body: { usernames: rs.map(r => r.u) } });
    for (const x of j.rows) { const r = rs.find(q => q.u.toLowerCase() === x.username.toLowerCase()); if (!r) continue;
      if (x.error) { r.err = String(x.error); continue; }
      Object.assign(r, { name: x.name, bio: x.bio, followers: x.followers, er: x.er, posts30: x.posts30, email: r.email || x.email, recent: x.recent, captions: x.captions, avatar: x.avatar, err: '', src: 'api', at: ymd(today()) }); }
  } catch (er) { rs.forEach(r => r.err = er.message); }
}
async function enrich(all) { // 인스타그램: Graph API 우선, 안 되면 공개 정보 · 다른 채널: 각 SNS 공식 API/공개 정보
  if (MODE !== 'server') return;
  const oth = all.filter(r => r.pf && r.pf !== 'instagram'), rs = all.filter(r => !r.pf || r.pf === 'instagram');
  if (oth.length) try { const j = await api('sns/resolve', { method: 'POST', body: { links: oth.map(r => (r.recent || [])[0] ? r.recent[0].url : pUrl(r)) } });
    for (const r of oth) { const x = j.rows.find(x => x.pf === r.pf && String(x.username).toLowerCase() === String(r.u).toLowerCase()); if (!x) { r.err = '계정 정보를 다시 받지 못했습니다'; continue; } if (x.error) { r.err = x.error; continue; }
      Object.assign(r, { name: x.name || r.name, followers: x.followers ?? r.followers, er: x.er || r.er, avatar: x.avatar || r.avatar, mediaCount: x.mediaCount ?? r.mediaCount, url: x.url || r.url, recent: (x.recent || []).length ? x.recent : r.recent, note: x.note || '', err: '', src: 'public', at: ymd(today()) }); } }
    catch (er) { oth.forEach(r => r.err = er.message); }
  if (!rs.length) return;
  await enrichGraph(rs);
  const rest = rs.filter(r => r.src !== 'api'); if (!rest.length) return;
  try {
    const j = await api('ig/resolve', { method: 'POST', body: { links: rest.map(r => r.link || '@' + r.u) } });
    for (const x of j.rows) { const r = rest.find(q => q.u.toLowerCase() === x.username.toLowerCase()); if (!r) continue;
      if (x.error) { r.err = x.error; continue; }
      Object.assign(r, { name: x.name || r.name, followers: x.followers, er: x.er || r.er, avatar: x.avatar, mediaCount: x.mediaCount, recent: (x.recent || []).length ? x.recent : r.recent, err: '', src: 'public', at: ymd(today()) }); }
  } catch (er) { rest.forEach(r => r.err = er.message); }
}
const SNS_LINK = /youtube\.com|youtu\.be|tiktok\.com|(?:^|\/\/|\.)(?:x|twitter)\.com\/|threads\.(?:net|com)/i;
const inflKey = (b, pf, u) => b + ':' + (pf || 'instagram') + ':' + String(u).toLowerCase();
function newInfl(x, b, more = {}) { const cut30 = ymd(new Date(today().getTime() - 30 * 864e5));
  return { id: 'i' + Date.now().toString(36) + Math.floor(Math.random() * 999), b, pf: x.pf || 'instagram', u: x.username, url: x.url || '', name: x.name || '', cat: '', followers: x.followers || 0, er: x.er || 0, posts30: (x.recent || []).filter(p => p.at && p.at >= cut30).length, email: '', status: '후보', goal: sub('ig', '리뷰'), log: [{ t: new Date().toLocaleString('ko-KR'), m: '발굴 등록 (' + (PFN[x.pf] || '인스타그램') + ' · ' + (x.source || '링크') + ')' }], src: 'public', recent: x.recent || [], avatar: x.avatar || '', mediaCount: x.mediaCount || 0, note: x.note || '', at: ymd(today()), ...more }; }
async function addInfluencers(txt, b, cat) {
  const rows = String(txt).split(/\n/).map(l => l.trim()).filter(Boolean), add = [];
  const bare = rows.filter(l => !parseHandle(l.split(',')[0]) && /instagram\.com\/(p|reel|reels|tv)\//.test(l)); // 작성자 이름 없는 게시물 링크 → 작성자 확인
  if (bare.length && MODE === 'server') { try { const j = await api('ig/resolve', { method: 'POST', body: { links: bare.map(l => l.split(',')[0].trim()) } }); bare.forEach(l => { const code = (/\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/.exec(l) || [])[1], x = j.rows.find(r => (r.recent || []).some(p => p.url.includes('/' + code))); if (x) rows[rows.indexOf(l)] = 'https://www.instagram.com/' + x.username + '/p/' + code + '/' + (l.includes(',') ? ',' + l.split(',').slice(1).join(',') : ''); }); } catch { } }
  const other = rows.filter(l => SNS_LINK.test(l.split(',')[0])), have = new Set((S.influencers || []).map(r => inflKey(r.b, r.pf, r.u)));
  if (other.length && MODE === 'server') { try { const j = await api('sns/resolve', { method: 'POST', body: { links: other.map(l => l.split(',')[0].trim()) } });
    for (const x of j.rows.filter(x => !x.error)) { if (have.has(inflKey(b, x.pf, x.username)) || add.some(r => inflKey(b, r.pf, r.u) === inflKey(b, x.pf, x.username))) continue; const l = other.find(l => l.toLowerCase().includes(String(x.username).replace(/^@/, '').toLowerCase())) || ''; add.push(newInfl(x, b, { cat, email: (l.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0], log: [] })); }
    j.errors.forEach(e => toast('✕ ' + e.input + ' — ' + e.error)); } catch (er) { toast('링크 확인 실패: ' + er.message); } }
  for (const l of rows) {
    if (SNS_LINK.test(l.split(',')[0])) continue;
    const u = parseHandle(l.split(',')[0]); if (!u) continue; const email = (l.match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [''])[0];
    if (have.has(inflKey(b, 'instagram', u)) || add.some(r => inflKey(b, r.pf, r.u) === inflKey(b, 'instagram', u))) continue;
    add.push({ id: 'i' + Date.now().toString(36) + Math.floor(Math.random() * 999), b, pf: 'instagram', u, link: /instagram\.com\/(?:[^/]+\/)?(p|reel|tv)\//.test(l) ? l.split(',')[0].trim() : '', name: '', cat, followers: 0, er: 0, posts30: 0, email, status: '후보', goal: sub('ig', '리뷰'), log: [], src: 'manual' });
  }
  if (!add.length) return toast('새로 등록할 계정이 없습니다 (중복이거나 핸들 형식 오류)');
  toast(add.length + '명 등록' + (MODE === 'server' ? ' · 분석 중…' : ''));
  await enrich(add.filter(r => r.src === 'manual')); (S.influencers ||= []).push(...add); save(); render();
  const fail = add.filter(r => r.err).length; if (fail) toast(fail + '명은 자동 분석 불가(개인·비공개 계정 등) — 팔로워/참여율을 직접 입력하세요');
}
const render0 = () => { if (PAGE === 'img' || PAGE === 'vid') return; render(); };
document.addEventListener('click', e => { const t = e.target.closest('[data-act]'); if (!t || ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return; const f = ACT[t.dataset.act]; if (f) f(t); });
document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'brandSel') { S.sel = t.value; save(); render(); }
  else if (t.dataset.sel) { SUB[t.dataset.sel] = t.value; render(); }
  else if (t.dataset.act && ['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) ACT[t.dataset.act]?.(t);
});
document.addEventListener('submit', e => {
  const f = e.target.dataset.form; if (!f) return; e.preventDefault();
  if (f === 'kwsearch') { const q = $('#kwq').value.trim(); SUB.kwq = q; if (q && !S.kwHist.includes(q)) { S.kwHist.unshift(q); S.kwHist = S.kwHist.slice(0, 20); save(); } render();
    if (q && MODE === 'server') api('keywords?q=' + encodeURIComponent(q)).then(j => { SUB.kwReal = j.rows; render(); }, () => { SUB.kwReal = null; }); }
  if (f === 'repsearch') { if (MODE !== 'server') return toast('검색은 서버 모드에서만 됩니다'); const kw = $('#repkw').value.trim(); if (!kw) return toast('브랜드 키워드를 입력하세요'); repSearch(kw, $('#repb').value); return; }
  if (f === 'repadd') { if (MODE !== 'server') return toast('링크 수집은 서버 모드에서만 됩니다'); const urls = [...new Set($('#repurls').value.split(/\s+/).map(x => x.trim()).filter(x => /^(https?:\/\/)?[\w-]+(\.[\w-]+)+\//i.test(x)))]; if (!urls.length) return toast('링크를 입력하세요'); toast(urls.length + '개 링크 수집 중…'); repCollect(urls, $('#repb').value); }
  if (f === 'catpaste') { const id = e.target.dataset.id, D = catDb(id, true), links = $('#catlinks').value.split(/\s+/).filter(x => /instagram\.com|^@/.test(x)); if (!links.length) return toast('인스타그램 링크나 @계정을 넣으세요'); toast(links.length + '개 확인 중…');
    api('ig/resolve', { method: 'POST', body: { links: links.slice(0, 24) } }).then(j => { j.rows.forEach(r => r.source = '직접 추가'); mergeCat(D, j.rows); D.rows.forEach(r => { if (j.rows.some(x => x.username === r.username)) r.hide = false; }); save(); render(); const bad = j.errors.length + j.rows.filter(r => r.error).length; toast(j.rows.filter(r => !r.error).length + '명 추가' + (bad ? ' · 확인 실패 ' + bad + '건' : '')); }, er => toast('확인 실패: ' + er.message)); }
  if (f === 'navkey') { const id = $('#navId').value.trim(), secret = $('#navSecret').value.trim(); if (!id || !secret) return toast('Client ID와 Client Secret을 모두 붙여넣으세요');
    SUB.navSaving = true; render();
    (async () => { try { SUB.navchk = await api('settings/naver', { method: 'POST', body: { id, secret } }); S.apis = await api('integrations').catch(() => S.apis); toast('네이버 검색 API를 연결했습니다'); }
      catch (er) { SUB.navchk = { ok: false, error: er.message }; toast('저장하지 않았습니다: ' + er.message); }
      SUB.navSaving = false; render(); })(); return; }
  if (f === 'metatok') { const token = $('#metaTok').value.trim(), igUserId = $('#metaIg').value.trim(); if (!token) return toast('토큰을 붙여넣으세요');
    SUB.metaSaving = true; render();
    (async () => { try { SUB.metachk = await api('settings/meta', { method: 'POST', body: { token, igUserId } }); S.apis = await api('integrations').catch(() => S.apis); toast('토큰을 저장했습니다 — @' + SUB.metachk.username + ' 연결됨' + (SUB.metachk.missing && SUB.metachk.missing.length ? ' (빠진 권한: ' + SUB.metachk.missing.join(', ') + ')' : '')); }
    catch (er) { SUB.metachk = { ok: false, error: er.message }; toast('저장하지 않았습니다: ' + er.message); }
    SUB.metaSaving = false; render(); })(); return; }
  if (f === 'icatadd') { const n = $('#icatn').value.trim(); if (!n) return; S.icats = icats().map(c => ({ ...c, tags: [...c.tags] })).concat({ id: 'c' + Date.now().toString(36), name: n, tags: $('#icatt').value.split(/[,\s#]+/).filter(Boolean) }); save(); render(); }
  if (f === 'igadd') addInfluencers($('#igtxt').value, $('#igb').value, $('#igc').value.trim());
  if (f === 'evadd') { S.events.push({ id: 'e' + Date.now(), d: $('#e_d').value, ch: $('#e_c').value, t: $('#e_t').value }); save(); render(); }
  if (f === 'bradd') { const n = $('#bn').value.trim(); S.brands.push({ id: 'b' + Date.now().toString(36), name: n, kw: [n] }); save(); render(); }
  if (f === 'kwadd') { const br = S.brands.find(b => b.id === e.target.dataset.b), k = $('#nk').value.trim(); if (!k || br.kw.includes(k)) return toast(k ? '이미 있는 키워드입니다' : '키워드를 입력하세요'); br.kw.push(k); save(); render(); }
  if (f === 'cadd') { const cb = e.target.dataset.b || ''; if (S.competitors.filter(c => (c.b || '') === cb).length >= 10) return toast('경쟁사는 최대 10개입니다'); S.competitors.push({ name: $('#cn').value.trim(), url: $('#cu').value.trim(), ...(cb ? { b: cb } : {}) }); save(); render(); }
});

// ---------- 로그인 ----------
async function sha(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
let ADS_STATUS = {};
async function reloadAds() { try { const j = await api('ads'); loadAds(j.rows); ADS_STATUS = j.status || {}; } catch { } }
async function enter(u) {
  USER = u; ROLE = u.role; $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  if (MODE === 'server') {
    try {
      const st = await api('state'); S = { ...defaults(), ...st, sel: LOCAL_UI.sel, period: LOCAL_UI.period };
      SENT = Object.fromEntries(Object.keys(st).map(k => [k, JSON.stringify(st[k])]));
      S.apis = await api('integrations').catch(() => ({}));
      await reloadAds();
      window.__extraBrands = S.brands.filter(b => !DEFAULT_BRANDS.some(d => d.id === b.id)).map(b => b.id);
    } catch (e) { toast('서버 데이터를 불러오지 못했습니다: ' + e.message); }
  }
  const h = location.hash.slice(1); if (VIEWS[h]) PAGE = h; tickUploads(); render();
}
$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); const id = $('#lid').value.trim(), pw = $('#lpw').value;
  if (MODE === 'server') { try { await enter(await api('login', { method: 'POST', body: { id, password: pw } })); } catch (er) { $('#lerr').textContent = er.message; } return; }
  const u = USERS[id];
  if (u && u.hash === await sha(`wps:${id}:${pw}`)) { sessionStorage.setItem('wps_u', id); enter({ id, ...u }); } else $('#lerr').textContent = 'ID 또는 비밀번호가 올바르지 않습니다.';
});
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (USER && VIEWS[h] && h !== PAGE) { PAGE = h; render(); } });
(async () => { // 백엔드가 있으면 서버 모드, 없으면 정적 데모(로컬 모드)
  try { await api('health'); MODE = 'server'; } catch { MODE = 'local'; }
  if (MODE === 'server') { try { await enter(await api('me')); return; } catch { } }
  else { const su = sessionStorage.getItem('wps_u'); if (su && USERS[su]) return enter({ id: su, ...USERS[su] }); }
  $('#login').classList.remove('hidden');
})();
