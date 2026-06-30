// product_page.js —— 产品维度逻辑（依赖 dashboard_common.js）

const state = { types: new Set(), reg: '', mons: new Set(), sortKey: '_sal', sortDir: -1 };

const purOf = r => flowAmt(r, '购进', state.mons);
const salOf = r => flowAmt(r, '纯销', state.mons);

let prodPieCh, cmpCh, trendCh, ratioCh, stackCh;

function applyFilters() {
  return RAW.filter(r => {
    if (state.types.size && !state.types.has(r['类型'])) return false;
    if (state.reg && r['销售区'] !== state.reg) return false;
    return true;
  });
}

// 按产品大类聚合（含月度曲线）
function groupByProd(rows) {
  const m = {};
  PRODUCTS.forEach(p => m[p] = { 产品: p, pur: 0, sal: 0, purC: MONTHS.map(() => 0), salC: MONTHS.map(() => 0) });
  rows.forEach(r => {
    const d = m[r['产品']]; if (!d) return;
    d.pur += purOf(r); d.sal += salOf(r);
    (r['购进'] || []).forEach((v, i) => { if (!state.mons.size || state.mons.has(i)) d.purC[i] += v || 0; });
    (r['纯销'] || []).forEach((v, i) => { if (!state.mons.size || state.mons.has(i)) d.salC[i] += v || 0; });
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
  buildChips('typeChips', TYPES, state.types);
  buildChips('monChips', MONTHS.map((_, i) => i), state.mons, '', MONTH_LABELS);
  const sel = document.getElementById('regSel');
  REGIONS.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = p; sel.appendChild(o); });
  sel.onchange = () => { state.reg = sel.value; render(); };
  document.getElementById('resetBtn').onclick = () => {
    state.types.clear(); state.mons.clear(); state.reg = '';
    document.getElementById('regSel').value = '';
    document.querySelectorAll('.chip.on').forEach(c => c.classList.remove('on'));
    render();
  };
}

// ============ 状态栏 + KPI ============
function monTxt() { return state.mons.size ? [...state.mons].sort().map(i => MONTH_LABELS[i]).join('、') : '全部月份'; }
function renderStatbar(g) {
  const pur = sumBy(g, d => d.pur), sal = sumBy(g, d => d.sal);
  document.getElementById('statbar').innerHTML =
    `产品大类 <b>${g.length}</b> 个 · 购进 <b>${fmt(pur)}</b> 万 · 纯销 <b>${fmt(sal)}</b> 万 · ` +
    `<span class="mode">口径：${monTxt()}${state.reg ? ' / ' + state.reg : ''}</span>`;
}
function renderKpis(g) {
  const pur = sumBy(g, d => d.pur), sal = sumBy(g, d => d.sal);
  const topSal = g.slice().sort((a, b) => b.sal - a.sal)[0] || { 产品: '—', sal: 0 };
  const bestRatio = g.filter(d => d.pur > 0).sort((a, b) => sellRatio(b.sal, b.pur) - sellRatio(a.sal, a.pur))[0];
  const cards = [
    { k: '纯销金额', v: fmt(sal), unit: '万', d: '渠道动销', cls: 'up' },
    { k: '购进金额', v: fmt(pur), unit: '万', d: '渠道进货' },
    { k: '纯销/购进', v: ratioText(sal, pur), unit: '', d: '总动销比', cls: 'up' },
    { k: '纯销第一', v: shortName(topSal.产品, 6), unit: '', d: `${fmt(topSal.sal)} 万` },
    { k: '动销比最高', v: bestRatio ? shortName(bestRatio.产品, 6) : '—', unit: '', d: bestRatio ? ratioText(bestRatio.sal, bestRatio.pur) : '', cls: 'up' },
    { k: '产品大类', v: g.length, unit: '个' },
  ];
  document.getElementById('kpis').innerHTML = cards.map(c =>
    `<div class="kpi"><div class="k">${c.k}</div><div class="v">${c.v}<small>${c.unit || ''}</small></div>${c.d ? `<div class="d ${c.cls || ''}">${c.d}</div>` : ''}</div>`).join('');
}
// ============ 图表 ============
function initCharts() {
  prodPieCh = echarts.init(document.getElementById('prodPie'));
  cmpCh = echarts.init(document.getElementById('cmpChart'));
  trendCh = echarts.init(document.getElementById('trendChart'));
  ratioCh = echarts.init(document.getElementById('ratioChart'));
  stackCh = echarts.init(document.getElementById('stackChart'));
  window.addEventListener('resize', () => [prodPieCh, cmpCh, trendCh, ratioCh, stackCh].forEach(c => c.resize()));
}

function renderPie(g) {
  const data = g.map(d => ({ name: d.产品, value: +d.sal.toFixed(2), itemStyle: { color: PROD_COLOR[d.产品] } }))
    .filter(d => d.value > 0).sort((a, b) => b.value - a.value);
  prodPieCh.setOption(pieOption(data), true);
}

function renderCmp(g) {
  const arr = g.slice().sort((a, b) => b.sal - a.sal);
  cmpCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => { const d = arr[ps[0].dataIndex]; return `${d.产品}<br/>购进 ${fmt(d.pur)} 万<br/>纯销 ${fmt(d.sal)} 万<br/>纯销/购进 ${ratioText(d.sal, d.pur)}`; } },
    legend: { data: FLOWS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 130 }),
    xAxis: { type: 'category', data: arr.map(d => shortName(d.产品, 4)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'bar', data: arr.map(d => +d.pur.toFixed(2)), itemStyle: { color: FLOW_COLOR['购进'] }, barMaxWidth: 18 },
      { name: '纯销', type: 'bar', data: arr.map(d => +d.sal.toFixed(2)), itemStyle: { color: FLOW_COLOR['纯销'] }, barMaxWidth: 18 },
    ],
  }, true);
}

// 月度趋势：Top 6 产品 + 其他
function renderTrend(g) {
  const sorted = g.slice().sort((a, b) => b.sal - a.sal);
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6);
  const series = top.map(d => ({
    name: d.产品, type: 'line', smooth: true, symbolSize: 5,
    data: d.salC.map(v => +v.toFixed(2)), itemStyle: { color: PROD_COLOR[d.产品] }, lineStyle: { width: 2 },
  }));
  if (rest.length) {
    const other = MONTHS.map((_, i) => +rest.reduce((s, d) => s + d.salC[i], 0).toFixed(2));
    series.push({ name: '其他', type: 'line', smooth: true, symbolSize: 5, data: other, itemStyle: { color: '#64748b' }, lineStyle: { width: 2, type: 'dashed' } });
  }
  trendCh.setOption({
    tooltip: { trigger: 'axis', valueFormatter: v => fmt(v) + ' 万' },
    legend: { type: 'scroll', data: series.map(s => s.name), textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 40 }),
    xAxis: { type: 'category', data: MONTH_LABELS, axisLabel: AXIS_LABEL, axisLine: AXIS_LINE },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series,
  }, true);
}

// 动销比横向条
function renderRatio(g) {
  const arr = g.filter(d => d.pur > 0).map(d => ({ name: d.产品, r: sellRatio(d.sal, d.pur) }))
    .sort((a, b) => a.r - b.r);
  ratioCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: p => `${arr[p[0].dataIndex].name}<br/>动销比 ${p[0].value.toFixed(0)}%` },
    grid: { left: 110, right: 60, top: 10, bottom: 40 },
    xAxis: { type: 'value', name: '%', axisLabel: { color: '#8b98a5', formatter: '{value}%' }, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: arr.map(d => shortName(d.name, 8)), axisLabel: { color: '#8b98a5', fontSize: 11 } },
    series: [{ type: 'bar', data: arr.map(d => +d.r.toFixed(0)), barMaxWidth: 16,
      itemStyle: { color: p => p.value >= 100 ? '#2dd4a7' : '#f6b545' },
      markLine: { silent: true, symbol: 'none', data: [{ xAxis: 100 }], lineStyle: { color: '#5d6b7c', type: 'dashed' }, label: { color: '#8b98a5', formatter: '100%' } },
      label: { show: true, position: 'right', color: '#e6edf3', fontSize: 11, formatter: o => o.value + '%' } }],
  }, true);
}

// Top 8 总部 × 产品结构（堆叠）
function renderStack(rows) {
  const hqMap = {};
  rows.forEach(r => { hqMap[r['总部']] = (hqMap[r['总部']] || 0) + salOf(r); });
  const topHq = Object.entries(hqMap).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v).slice(0, 8).map(d => d.k);
  // 每个总部 × 产品 纯销
  const mat = {}; topHq.forEach(h => { mat[h] = {}; PRODUCTS.forEach(p => mat[h][p] = 0); });
  rows.forEach(r => { if (mat[r['总部']]) mat[r['总部']][r['产品']] += salOf(r); });
  stackCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: v => fmt(v) + ' 万' },
    legend: { type: 'scroll', data: PRODUCTS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: { left: 150, right: 40, top: 30, bottom: 30 },
    xAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: topHq.map(h => shortName(h, 12)).reverse(), axisLabel: { color: '#8b98a5', fontSize: 11 } },
    series: PRODUCTS.map(p => ({
      name: p, type: 'bar', stack: 'prod', barMaxWidth: 22, itemStyle: { color: PROD_COLOR[p] },
      data: topHq.map(h => +mat[h][p].toFixed(2)).reverse(),
    })),
  }, true);
}

// ============ 表格 ============
const COLUMNS = [
  { key: '产品', label: '产品大类', cls: 'name' },
  { key: '_pur', label: '购进' }, { key: '_sal', label: '纯销' }, { key: '_gap', label: '纯销-购进' },
  { key: '_ratio', label: '动销比' }, { key: '_share', label: '纯销占比' },
];
const STR_KEYS = ['产品'];

function renderTable(g) {
  const grand = sumBy(g, d => d.sal) || 1;
  const data = g.map(d => ({ ...d, _pur: d.pur, _sal: d.sal, _gap: d.sal - d.pur, _ratio: sellRatio(d.sal, d.pur), _share: d.sal / grand * 100 }));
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
    return `<tr><td class="name"><span class="badge" style="color:${PROD_COLOR[d.产品]}">${d.产品}</span></td>` +
      `<td>${fmt(d._pur)}</td><td>${fmt(d._sal)}</td>` +
      `<td class="${d._gap < 0 ? 'neg' : 'up'}">${(d._gap >= 0 ? '+' : '') + fmt(d._gap)}</td>` +
      `<td>${ratio}</td><td style="text-align:right">${d._share.toFixed(1)}%</td></tr>`;
  }).join('');
  document.getElementById('tblCount').textContent = `${data.length} 个产品大类`;
}

// ============ 主渲染 + 启动 ============
function render() {
  const rows = applyFilters();
  const g = groupByProd(rows);
  renderStatbar(g); renderKpis(g);
  renderPie(g); renderCmp(g); renderTrend(g); renderRatio(g); renderStack(rows); renderTable(g);
}

(function init() {
  renderNav('product');
  document.getElementById('genInfo').textContent = `共 ${PRODUCTS.length} 个产品大类`;
  if (!RAW.length) {
    document.getElementById('statbar').innerHTML = '<span class="down">未加载到数据。请先运行 build_ka_data.py 生成 ka_data.js。</span>';
    return;
  }
  initFilters(); initCharts(); render();
})();
