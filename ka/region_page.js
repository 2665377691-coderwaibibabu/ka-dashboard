// region_page.js —— 地域维度逻辑（依赖 dashboard_common.js）
// 支持「销售区 / 省份」两种地域层级切换

const state = { level: '销售区', types: new Set(), prods: new Set(), mons: new Set(), sortKey: '_sal', sortDir: -1 };
const LEVELS = ['销售区', '省份'];

const purOf = r => flowAmt(r, '购进', state.mons);
const salOf = r => flowAmt(r, '纯销', state.mons);

let cmpCh, pieCh, ratioCh, stackCh;

function applyFilters() {
  return RAW.filter(r => {
    if (state.types.size && !state.types.has(r['类型'])) return false;
    if (state.prods.size && !state.prods.has(r['产品'])) return false;
    return true;
  });
}

// 按当前层级聚合
function groupByGeo(rows) {
  const key = state.level;
  const m = {};
  rows.forEach(r => {
    const k = r[key] || '未知';
    if (!m[k]) m[k] = { geo: k, pur: 0, sal: 0 };
    m[k].pur += purOf(r); m[k].sal += salOf(r);
  });
  return Object.values(m).filter(d => d.pur > 0 || d.sal > 0);
}

// ============ 筛选器 UI ============
function buildChips(elId, items, set, cls, labels) {
  const el = document.getElementById(elId);
  el.innerHTML = '';
  items.forEach((it, i) => {
    const d = document.createElement('div');
    d.className = 'chip' + (cls ? ' ' + cls : '');
    d.textContent = labels ? labels[i] : it;
    d.onclick = () => { set.has(it) ? set.delete(it) : set.add(it); d.classList.toggle('on'); render(); };
    el.appendChild(d);
  });
}
function initFilters() {
  // 地域层级：单选
  const lv = document.getElementById('levelChips');
  LEVELS.forEach(it => {
    const d = document.createElement('div');
    d.className = 'chip' + (it === state.level ? ' on' : '');
    d.textContent = it;
    d.onclick = () => {
      state.level = it;
      lv.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.textContent === it));
      render();
    };
    lv.appendChild(d);
  });
  buildChips('typeChips', TYPES, state.types);
  buildChips('prodChips', PRODUCTS, state.prods, 'prod');
  buildChips('monChips', MONTHS.map((_, i) => i), state.mons, '', MONTH_LABELS);
  document.getElementById('resetBtn').onclick = () => {
    state.types.clear(); state.prods.clear(); state.mons.clear();
    document.querySelectorAll('#typeChips .chip.on, #prodChips .chip.on, #monChips .chip.on').forEach(c => c.classList.remove('on'));
    render();
  };
}

// ============ 状态栏 + KPI ============
function monTxt() { return state.mons.size ? [...state.mons].sort().map(i => MONTH_LABELS[i]).join('、') : '全部月份'; }
function renderStatbar(g) {
  const pur = sumBy(g, d => d.pur), sal = sumBy(g, d => d.sal);
  const prodTxt = state.prods.size ? [...state.prods].join('+') : '全产品';
  document.getElementById('statbar').innerHTML =
    `${state.level} <b>${g.length}</b> 个 · 购进 <b>${fmt(pur)}</b> 万 · 纯销 <b>${fmt(sal)}</b> 万 · ` +
    `<span class="mode">口径：${prodTxt} / ${monTxt()}</span>`;
}
function renderKpis(g) {
  const pur = sumBy(g, d => d.pur), sal = sumBy(g, d => d.sal);
  const topSal = g.slice().sort((a, b) => b.sal - a.sal)[0] || { geo: '—', sal: 0 };
  const bestRatio = g.filter(d => d.pur > 0).sort((a, b) => sellRatio(b.sal, b.pur) - sellRatio(a.sal, a.pur))[0];
  const cards = [
    { k: '纯销金额', v: fmt(sal), unit: '万', d: '渠道动销', cls: 'up' },
    { k: '购进金额', v: fmt(pur), unit: '万', d: '渠道进货' },
    { k: '纯销/购进', v: ratioText(sal, pur), unit: '', d: '总动销比', cls: 'up' },
    { k: `${state.level}数`, v: g.length, unit: '个' },
    { k: '纯销第一', v: shortName(topSal.geo, 6), unit: '', d: `${fmt(topSal.sal)} 万` },
    { k: '动销比最高', v: bestRatio ? shortName(bestRatio.geo, 6) : '—', unit: '', d: bestRatio ? ratioText(bestRatio.sal, bestRatio.pur) : '', cls: 'up' },
  ];
  document.getElementById('kpis').innerHTML = cards.map(c =>
    `<div class="kpi"><div class="k">${c.k}</div><div class="v">${c.v}<small>${c.unit || ''}</small></div>${c.d ? `<div class="d ${c.cls || ''}">${c.d}</div>` : ''}</div>`).join('');
}
// ============ 图表 ============
function initCharts() {
  cmpCh = echarts.init(document.getElementById('cmpChart'));
  pieCh = echarts.init(document.getElementById('pie'));
  ratioCh = echarts.init(document.getElementById('ratioChart'));
  stackCh = echarts.init(document.getElementById('stackChart'));
  window.addEventListener('resize', () => [cmpCh, pieCh, ratioCh, stackCh].forEach(c => c.resize()));
}

// 购进/纯销分组柱（按纯销降序，省份层级取 Top 25）
function renderCmp(g) {
  const arr = g.slice().sort((a, b) => b.sal - a.sal).slice(0, 25);
  cmpCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => { const d = arr[ps[0].dataIndex]; return `${d.geo}<br/>购进 ${fmt(d.pur)} 万<br/>纯销 ${fmt(d.sal)} 万<br/>纯销/购进 ${ratioText(d.sal, d.pur)}`; } },
    legend: { data: FLOWS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 130 }),
    xAxis: { type: 'category', data: arr.map(d => shortName(d.geo, 5)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'bar', data: arr.map(d => +d.pur.toFixed(2)), itemStyle: { color: FLOW_COLOR['购进'] }, barMaxWidth: 14 },
      { name: '纯销', type: 'bar', data: arr.map(d => +d.sal.toFixed(2)), itemStyle: { color: FLOW_COLOR['纯销'] }, barMaxWidth: 14 },
    ],
  }, true);
}

// 纯销占比饼（Top 12 + 其他）
function renderPie(g) {
  const sorted = g.slice().sort((a, b) => b.sal - a.sal);
  const top = sorted.slice(0, 12), rest = sorted.slice(12);
  const data = top.map((d, i) => ({ name: d.geo, value: +d.sal.toFixed(2), itemStyle: { color: PALETTE[i % PALETTE.length] } }));
  if (rest.length) data.push({ name: '其他', value: +rest.reduce((s, d) => s + d.sal, 0).toFixed(2), itemStyle: { color: '#64748b' } });
  pieCh.setOption(pieOption(data.filter(d => d.value > 0)), true);
}

// 动销比横向条 Top 15（按动销比降序）
function renderRatio(g) {
  const arr = g.filter(d => d.pur > 0).map(d => ({ name: d.geo, r: sellRatio(d.sal, d.pur), sal: d.sal }))
    .sort((a, b) => b.r - a.r).slice(0, 15).reverse();
  ratioCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: p => `${arr[p[0].dataIndex].name}<br/>动销比 ${p[0].value.toFixed(0)}%<br/>纯销 ${fmt(arr[p[0].dataIndex].sal)} 万` },
    grid: { left: 110, right: 60, top: 10, bottom: 40 },
    xAxis: { type: 'value', name: '%', axisLabel: { color: '#8b98a5', formatter: '{value}%' }, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: arr.map(d => shortName(d.name, 8)), axisLabel: { color: '#8b98a5', fontSize: 11 } },
    series: [{ type: 'bar', data: arr.map(d => +d.r.toFixed(0)), barMaxWidth: 16,
      itemStyle: { color: p => p.value >= 100 ? '#2dd4a7' : '#f6b545' },
      markLine: { silent: true, symbol: 'none', data: [{ xAxis: 100 }], lineStyle: { color: '#5d6b7c', type: 'dashed' }, label: { color: '#8b98a5', formatter: '100%' } },
      label: { show: true, position: 'right', color: '#e6edf3', fontSize: 11, formatter: o => o.value + '%' } }],
  }, true);
}

// 地域 × 产品结构（纯销 Top 12 地域，堆叠）
function renderStack(rows) {
  const key = state.level;
  const geoMap = {};
  rows.forEach(r => { const k = r[key] || '未知'; geoMap[k] = (geoMap[k] || 0) + salOf(r); });
  const topGeo = Object.entries(geoMap).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v).slice(0, 12).map(d => d.k);
  const mat = {}; topGeo.forEach(gk => { mat[gk] = {}; PRODUCTS.forEach(p => mat[gk][p] = 0); });
  rows.forEach(r => { const k = r[key] || '未知'; if (mat[k]) mat[k][r['产品']] += salOf(r); });
  stackCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmt(v) + ' 万' },
    legend: { type: 'scroll', data: PRODUCTS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 30, bottom: 130 }),
    xAxis: { type: 'category', data: topGeo.map(g => shortName(g, 5)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: PRODUCTS.map(p => ({
      name: p, type: 'bar', stack: 'prod', barMaxWidth: 34, itemStyle: { color: PROD_COLOR[p] },
      data: topGeo.map(gk => +mat[gk][p].toFixed(2)),
    })),
  }, true);
}

// ============ 表格 ============
function renderTable(g) {
  const COLUMNS = [
    { key: 'geo', label: state.level, cls: 'name' },
    { key: '_pur', label: '购进' }, { key: '_sal', label: '纯销' }, { key: '_gap', label: '纯销-购进' }, { key: '_ratio', label: '动销比' },
  ];
  const STR_KEYS = ['geo'];
  const data = g.map(d => ({ ...d, _pur: d.pur, _sal: d.sal, _gap: d.sal - d.pur, _ratio: sellRatio(d.sal, d.pur) }));
  const k = state.sortKey, dir = state.sortDir;
  data.sort((a, b) => {
    let x = a[k], y = b[k];
    if (k === '_ratio') { x = x === null ? -Infinity : x; y = y === null ? -Infinity : y; }
    if (typeof x === 'string') return dir * x.localeCompare(y, 'zh');
    return dir * ((x || 0) - (y || 0));
  });
  document.getElementById('thr').innerHTML = COLUMNS.map(col => {
    const ar = state.sortKey === col.key ? `<span class="arrow">${state.sortDir < 0 ? '▼' : '▲'}</span>` : '';
    return `<th data-k="${col.key}">${col.label}${ar}</th>`;
  }).join('');
  document.querySelectorAll('#thr th').forEach(th => {
    th.onclick = () => {
      const key = th.dataset.k;
      if (state.sortKey === key) state.sortDir *= -1;
      else { state.sortKey = key; state.sortDir = STR_KEYS.includes(key) ? 1 : -1; }
      render();
    };
  });
  const tb = document.getElementById('tbody');
  if (!data.length) { tb.innerHTML = `<tr><td colspan="${COLUMNS.length}" class="empty">无数据</td></tr>`; }
  else tb.innerHTML = data.map(d => {
    const ratio = d._ratio === null ? '<span class="badge">无购进</span>' :
      `<span class="${d._ratio >= 100 ? 'up' : 'down'}">${d._ratio.toFixed(0)}%</span>`;
    return `<tr><td class="name">${d.geo}</td>` +
      `<td>${fmt(d._pur)}</td><td>${fmt(d._sal)}</td>` +
      `<td class="${d._gap < 0 ? 'neg' : 'up'}">${(d._gap >= 0 ? '+' : '') + fmt(d._gap)}</td>` +
      `<td>${ratio}</td></tr>`;
  }).join('');
  document.getElementById('tblCount').textContent = `${data.length} 个${state.level}`;
}

// ============ 主渲染 + 启动 ============
function render() {
  const rows = applyFilters();
  const g = groupByGeo(rows);
  renderStatbar(g); renderKpis(g);
  renderCmp(g); renderPie(g); renderRatio(g); renderStack(rows); renderTable(g);
}

(function init() {
  renderNav('region');
  document.getElementById('genInfo').textContent = `${REGIONS.length} 销售区 / ${PROVS.length} 省份`;
  if (!RAW.length) {
    document.getElementById('statbar').innerHTML = '<span class="down">未加载到数据。请先运行 build_ka_data.py 生成 ka_data.js。</span>';
    return;
  }
  initFilters(); initCharts(); render();
})();
