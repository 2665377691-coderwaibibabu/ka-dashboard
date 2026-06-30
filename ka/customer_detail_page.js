// customer_detail_page.js - KA 客户下钻分析逻辑（依赖 dashboard_common.js）
// 支持：总部选择 → 产品结构 / 地域分布 / 月度趋势 / 交叉矩阵 多维度透视

const state = {
  hq: '',           // 选中的总部
  dim: '产品',      // 分析维度：'产品' 或 '地域'
  prods: new Set(), // 产品筛选（多选）
  regs: new Set(),  // 销售区筛选（多选）
  mons: new Set(),  // 月份筛选
  sortKey: '_sal',
  sortDir: -1,
};

const DIMS = ['产品', '地域'];

let prodPieCh, prodCmpCh, prodRatioCh, regPieCh, regCmpCh, provRatioCh, trendCh, prodTrendCh;

// ============ 数据过滤 ============
function applyFilters() {
  if (!state.hq) return [];
  return RAW.filter(r => {
    if (r['总部'] !== state.hq) return false;
    if (state.prods.size && !state.prods.has(r['产品'])) return false;
    if (state.regs.size && !state.regs.has(r['销售区'])) return false;
    return true;
  });
}

// 按产品聚合
function groupByProd(rows) {
  const m = {};
  PRODUCTS.forEach(p => m[p] = { 产品: p, pur: 0, sal: 0, purC: MONTHS.map(() => 0), salC: MONTHS.map(() => 0) });
  rows.forEach(r => {
    const d = m[r['产品']]; if (!d) return;
    d.pur += purOf(r); d.sal += salOf(r);
    (r['购进'] || []).forEach((v, i) => { d.purC[i] += (!state.mons.size || state.mons.has(i)) ? (v || 0) : 0; });
    (r['纯销'] || []).forEach((v, i) => { d.salC[i] += (!state.mons.size || state.mons.has(i)) ? (v || 0) : 0; });
  });
  return Object.values(m).filter(d => d.pur > 0 || d.sal > 0);
}

// 按销售区聚合
function groupByReg(rows) {
  const m = {};
  REGIONS.forEach(p => m[p] = { 销售区: p, pur: 0, sal: 0 });
  rows.forEach(r => {
    const d = m[r['销售区']]; if (!d) return;
    d.pur += purOf(r); d.sal += salOf(r);
  });
  return Object.values(m).filter(d => d.pur > 0 || d.sal > 0);
}

// 按省份聚合
function groupByProv(rows) {
  const m = {};
  rows.forEach(r => {
    const k = r['省份'] || '未知';
    if (!m[k]) m[k] = { 省份: k, 销售区: r['销售区'], pur: 0, sal: 0 };
    m[k].pur += purOf(r); m[k].sal += salOf(r);
  });
  return Object.values(m).filter(d => d.pur > 0 || d.sal > 0);
}

// 当前口径下，一条事实行的购进/纯销金额
const purOf = r => flowAmt(r, '购进', state.mons);
const salOf = r => flowAmt(r, '纯销', state.mons);

// ============ 总部列表 ============
const HQ_LIST = [...new Set(RAW.map(r => r['总部']))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'));
const HQ_META = {};
RAW.forEach(r => {
  if (!HQ_META[r['总部']]) HQ_META[r['总部']] = { 类型: r['类型'], 销售区: new Set(), 省份: new Set() };
  HQ_META[r['总部']].销售区.add(r['销售区']);
  HQ_META[r['总部']].省份.add(r['省份']);
});

// ============ 筛选器 UI ============
function buildChips(elId, items, set, cls, labels) {
  const el = document.getElementById(elId);
  if (!el) return;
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
  // 总部下拉
  const hqSel = document.getElementById('hqSel');
  HQ_LIST.forEach(h => {
    const o = document.createElement('option');
    o.value = h;
    o.textContent = h;
    hqSel.appendChild(o);
  });
  hqSel.onchange = () => {
    state.hq = hqSel.value;
    toggleAnalysisArea();
    render();
  };

  // 分析维度
  const dimEl = document.getElementById('dimChips');
  DIMS.forEach(it => {
    const d = document.createElement('div');
    d.className = 'chip' + (it === state.dim ? ' on' : '');
    d.textContent = it;
    d.onclick = () => {
      state.dim = it;
      dimEl.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', c.textContent === it));
      render();
    };
    dimEl.appendChild(d);
  });

  // 筛选chips
  buildChips('prodChips', PRODUCTS, state.prods, 'prod');
  buildChips('regChips', REGIONS, state.regs);
  buildChips('monChips', MONTHS.map((_, i) => i), state.mons, '', MONTH_LABELS);

  // 重置
  document.getElementById('resetBtn').onclick = () => {
    state.prods.clear(); state.regs.clear(); state.mons.clear();
    document.querySelectorAll('#prodChips .chip.on, #regChips .chip.on, #monChips .chip.on').forEach(c => c.classList.remove('on'));
    render();
  };
}

// 切换分析区域显示/隐藏
function toggleAnalysisArea() {
  const infoBox = document.getElementById('hqInfoBox');
  const info = document.getElementById('hqInfo');
  const detailFilters = document.getElementById('detailFilters');
  const analysisArea = document.getElementById('analysisArea');
  const guidePanel = document.getElementById('guidePanel');

  if (state.hq) {
    const meta = HQ_META[state.hq];
    const typeColor = meta.类型 === 'NKA' ? '#a87ffb' : '#4f8ff7';
    info.innerHTML = `<span style="display:inline-block;padding:2px 10px;border-radius:6px;background:${typeColor}22;color:${typeColor};font-weight:600;font-size:12px;margin-right:8px;">${meta.类型}</span> 覆盖 <b>${meta.销售区.size}</b> 个销售区 / <b>${meta.省份.size}</b> 个省份`;
    infoBox.style.display = '';
    detailFilters.style.display = '';
    analysisArea.style.display = '';
    guidePanel.style.display = 'none';
  } else {
    infoBox.style.display = 'none';
    detailFilters.style.display = 'none';
    analysisArea.style.display = 'none';
    guidePanel.style.display = '';
  }
}

// ============ 状态栏 + KPI ============
function monTxt() {
  return state.mons.size ? [...state.mons].sort().map(i => MONTH_LABELS[i]).join(', ') : '全部月份';
}

function renderStatbar(rows, prodGroup, regGroup) {
  const pur = sumBy(prodGroup, d => d.pur), sal = sumBy(prodGroup, d => d.sal);
  const prodTxt = state.prods.size ? '已筛选 ' + state.prods.size + ' 个产品' : '全部产品';
  const regTxt = state.regs.size ? '已筛选 ' + state.regs.size + ' 个区域' : '全部区域';
  const meta = HQ_META[state.hq] || {};
  const typeBadge = meta.类型
    ? `<span style="display:inline-block;padding:2px 8px;border-radius:6px;background:${meta.类型 === 'NKA' ? 'rgba(168,127,251,0.15)' : 'rgba(79,143,247,0.15)'};color:${meta.类型 === 'NKA' ? '#a87ffb' : '#4f8ff7'};font-size:12px;font-weight:600;margin-right:8px;">${meta.类型}</span>`
    : '';

  document.getElementById('statbar').innerHTML =
    `${typeBadge}<b>${state.hq}</b> | ` +
    `产品: <b>${prodGroup.length}</b>个 | 区域: <b>${regGroup.length}</b>个 | ` +
    `购进: <b>${fmt(pur)}</b>万 | 纯销: <b>${fmt(sal)}</b>万 | ` +
    `<span class="mode">${prodTxt} / ${regTxt} / ${monTxt()}</span>`;
}

function renderKpis(prodGroup, regGroup) {
  const pur = sumBy(prodGroup, d => d.pur), sal = sumBy(prodGroup, d => d.sal);
  const topProd = prodGroup.slice().sort((a, b) => b.sal - a.sal)[0] || { 产品: '-', sal: 0 };
  const bestProd = prodGroup.filter(d => d.pur > 0).sort((a, b) => sellRatio(b.sal, b.pur) - sellRatio(a.sal, a.pur))[0];
  const topReg = regGroup.slice().sort((a, b) => b.sal - a.sal)[0] || { 销售区: '-', sal: 0 };
  const worstProd = prodGroup.filter(d => d.pur > 0 && sellRatio(d.sal, d.pur) < 100).sort((a, b) => sellRatio(a.sal, a.pur) - sellRatio(b.sal, b.pur))[0];

  const cards = [
    { k: '纯销金额', v: fmt(sal), unit: '万元', d: '渠道动销总金额', cls: 'up' },
    { k: '购进金额', v: fmt(pur), unit: '万元', d: '渠道进货总金额', cls: '' },
    { k: '总动销比', v: ratioText(sal, pur), unit: '', d: sal > pur ? '渠道动销大于进货' : '渠道动销低于进货', cls: sal > pur ? 'up' : 'down' },
    { k: 'TOP1 产品', v: shortName(topProd.产品, 6), unit: '', d: `纯销 ${fmt(topProd.sal)} 万元`, cls: 'up' },
    { k: '最佳动销产品', v: bestProd ? shortName(bestProd.产品, 6) : '-', unit: '', d: bestProd ? `动销比 ${ratioText(bestProd.sal, bestProd.pur)}` : '无数据', cls: 'up' },
    { k: '覆盖区域数', v: regGroup.length, unit: '个', d: `TOP1: ${shortName(topReg.销售区, 6)}`, cls: '' },
  ];
  document.getElementById('kpis').innerHTML = cards.map(c =>
    `<div class="kpi"><div class="k">${c.k}</div><div class="v">${c.v}<small>${c.unit || ''}</small></div>${c.d ? `<div class="d ${c.cls || ''}">${c.d}</div>` : ''}</div>`).join('');
}

// ============ 图表 ============
let chartsInited = false;
function initCharts() {
  if (chartsInited) return;
  // 确保容器可见后再初始化，否则 ECharts 尺寸为 0
  if (document.getElementById('analysisArea').style.display === 'none') return;
  prodPieCh = echarts.init(document.getElementById('prodPieChart'));
  prodCmpCh = echarts.init(document.getElementById('prodCmpChart'));
  prodRatioCh = echarts.init(document.getElementById('prodRatioChart'));
  regPieCh = echarts.init(document.getElementById('regPieChart'));
  regCmpCh = echarts.init(document.getElementById('regCmpChart'));
  provRatioCh = echarts.init(document.getElementById('provRatioChart'));
  trendCh = echarts.init(document.getElementById('trendChart'));
  prodTrendCh = echarts.init(document.getElementById('prodTrendChart'));
  chartsInited = true;
  window.addEventListener('resize', () =>
    [prodPieCh, prodCmpCh, prodRatioCh, regPieCh, regCmpCh, provRatioCh, trendCh, prodTrendCh].forEach(c => c && c.resize())
  );
}

// 产品纯销占比饼图
function renderProdPie(g) {
  if (!g.length) { prodPieCh.clear(); return; }
  const data = g.map(d => ({ name: d.产品, value: +d.sal.toFixed(2), itemStyle: { color: PROD_COLOR[d.产品] } }))
    .filter(d => d.value > 0).sort((a, b) => b.value - a.value);
  prodPieCh.setOption(pieOption(data), true);
}

// 产品购进vs纯销对比柱
function renderProdCmp(g) {
  if (!g.length) { prodCmpCh.clear(); return; }
  const arr = g.slice().sort((a, b) => b.sal - a.sal);
  prodCmpCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => {
        const d = arr[ps[0].dataIndex];
        const ratio = ratioText(d.sal, d.pur);
        return `<b>${d.产品}</b><br/>购进: ${fmt(d.pur)} 万元<br/>纯销: ${fmt(d.sal)} 万元<br/>动销比: ${ratio}`;
      }},
    legend: { data: ['购进', '纯销'], textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 130 }),
    xAxis: { type: 'category', data: arr.map(d => shortName(d.产品, 5)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'bar', data: arr.map(d => +d.pur.toFixed(2)), itemStyle: { color: FLOW_COLOR['购进'] }, barMaxWidth: 18 },
      { name: '纯销', type: 'bar', data: arr.map(d => +d.sal.toFixed(2)), itemStyle: { color: FLOW_COLOR['纯销'] }, barMaxWidth: 18 },
    ],
  }, true);
}

// 产品动销比横向条
function renderProdRatio(g) {
  const arr = g.filter(d => d.pur > 0).map(d => ({ name: d.产品, r: sellRatio(d.sal, d.pur) }))
    .sort((a, b) => a.r - b.r);
  if (!arr.length) { prodRatioCh.clear(); return; }
  prodRatioCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: p => {
        const d = arr[p[0].dataIndex];
        return `<b>${d.name}</b><br/>动销比: ${d.r.toFixed(0)}%`;
      }},
    grid: { left: 110, right: 60, top: 10, bottom: 40 },
    xAxis: { type: 'value', name: '%', axisLabel: { color: '#8b98a5', formatter: '{value}%' }, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: arr.map(d => shortName(d.name, 8)), axisLabel: { color: '#8b98a5', fontSize: 11 } },
    series: [{ type: 'bar', data: arr.map(d => +d.r.toFixed(0)), barMaxWidth: 16,
      itemStyle: { color: p => p.value >= 100 ? '#2dd4a7' : '#f6b545' },
      markLine: { silent: true, symbol: 'none', data: [{ xAxis: 100 }], lineStyle: { color: '#5d6b7c', type: 'dashed' }, label: { color: '#8b98a5', formatter: '100%' } },
      label: { show: true, position: 'right', color: '#e6edf3', fontSize: 11, formatter: o => o.value + '%' } }],
  }, true);
}

// 销售区纯销占比饼图
function renderRegPie(g) {
  if (!g.length) { regPieCh.clear(); return; }
  const data = g.map(d => ({ name: d.销售区, value: +d.sal.toFixed(2) }))
    .filter(d => d.value > 0).sort((a, b) => b.value - a.value);
  data.forEach((d, i) => { d.itemStyle = { color: PALETTE[i % PALETTE.length] }; });
  regPieCh.setOption(pieOption(data), true);
}

// 销售区购进vs纯销对比柱
function renderRegCmp(g) {
  if (!g.length) { regCmpCh.clear(); return; }
  const arr = g.slice().sort((a, b) => b.sal - a.sal);
  regCmpCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => {
        const d = arr[ps[0].dataIndex];
        return `<b>${d.销售区}</b><br/>购进: ${fmt(d.pur)} 万元<br/>纯销: ${fmt(d.sal)} 万元<br/>动销比: ${ratioText(d.sal, d.pur)}`;
      }},
    legend: { data: ['购进', '纯销'], textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 130 }),
    xAxis: { type: 'category', data: arr.map(d => shortName(d.销售区, 6)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'bar', data: arr.map(d => +d.pur.toFixed(2)), itemStyle: { color: FLOW_COLOR['购进'] }, barMaxWidth: 18 },
      { name: '纯销', type: 'bar', data: arr.map(d => +d.sal.toFixed(2)), itemStyle: { color: FLOW_COLOR['纯销'] }, barMaxWidth: 18 },
    ],
  }, true);
}

// 省份动销比横向条
function renderProvRatio(rows) {
  const provData = groupByProv(rows);
  const arr = provData.filter(d => d.pur > 0 || d.sal > 0).map(d => ({ name: d.省份, r: sellRatio(d.sal, d.pur), sal: d.sal, pur: d.pur }))
    .sort((a, b) => (a.r || 0) - (b.r || 0));
  if (!arr.length) { provRatioCh.clear(); return; }
  provRatioCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: p => {
        const d = arr[p[0].dataIndex];
        const ratioTxt = d.r === null ? '无购进记录' : `动销比: ${d.r.toFixed(0)}%`;
        return `<b>${d.name}</b><br/>纯销: ${fmt(d.sal)} 万元<br/>购进: ${fmt(d.pur)} 万元<br/>${ratioTxt}`;
      }},
    grid: { left: 100, right: 60, top: 10, bottom: 30 },
    xAxis: { type: 'value', name: '%', axisLabel: { color: '#8b98a5', formatter: '{value}%' }, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: arr.map(d => shortName(d.name, 8)), axisLabel: { color: '#8b98a5', fontSize: 10 } },
    series: [{ type: 'bar', data: arr.map(d => d.r === null ? 0 : +d.r.toFixed(0)), barMaxWidth: 14,
      itemStyle: { color: p => { const v = arr[p.dataIndex].r; return v === null ? '#64748b' : (v >= 100 ? '#2dd4a7' : '#f6b545'); } },
      markLine: { silent: true, symbol: 'none', data: [{ xAxis: 100 }], lineStyle: { color: '#5d6b7c', type: 'dashed' }, label: { color: '#8b98a5', formatter: '100%' } },
      label: { show: true, position: 'right', color: '#e6edf3', fontSize: 10, formatter: o => { const v = arr[o.dataIndex].r; return v === null ? '无购进' : v.toFixed(0) + '%'; } } }],
  }, true);
}

// 月度趋势
function renderTrend(rows) {
  const purCurve = monthlyCurve(rows, '购进', state.mons);
  const salCurve = monthlyCurve(rows, '纯销', state.mons);
  trendCh.setOption({
    tooltip: { trigger: 'axis', valueFormatter: v => fmt(v) + ' 万元' },
    legend: { data: ['购进', '纯销'], textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 40 }),
    xAxis: { type: 'category', data: MONTH_LABELS, axisLabel: AXIS_LABEL, axisLine: AXIS_LINE },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'line', smooth: true, symbolSize: 6, data: purCurve, itemStyle: { color: FLOW_COLOR['购进'] }, lineStyle: { width: 2 } },
      { name: '纯销', type: 'line', smooth: true, symbolSize: 6, data: salCurve, itemStyle: { color: FLOW_COLOR['纯销'] }, lineStyle: { width: 2 } },
    ],
  }, true);
}

// Top 6 产品月度纯销趋势
function renderProdTrend(prodGroup) {
  const sorted = prodGroup.slice().sort((a, b) => b.sal - a.sal);
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6);
  const series = top.map(d => ({
    name: d.产品, type: 'line', smooth: true, symbolSize: 4,
    data: d.salC.map(v => +v.toFixed(2)), itemStyle: { color: PROD_COLOR[d.产品] }, lineStyle: { width: 2 },
  }));
  if (rest.length) {
    const other = MONTHS.map((_, i) => +rest.reduce((s, d) => s + d.salC[i], 0).toFixed(2));
    series.push({ name: '其他', type: 'line', smooth: true, symbolSize: 4, data: other, itemStyle: { color: '#64748b' }, lineStyle: { width: 2, type: 'dashed' } });
  }
  prodTrendCh.setOption({
    tooltip: { trigger: 'axis', valueFormatter: v => fmt(v) + ' 万元' },
    legend: { type: 'scroll', data: series.map(s => s.name), textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 40 }),
    xAxis: { type: 'category', data: MONTH_LABELS, axisLabel: AXIS_LABEL, axisLine: AXIS_LINE },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series,
  }, true);
}

// ============ 交叉矩阵表 ============
const CROSS_COLUMNS = [
  { key: '_dim', label: '维度名称', cls: 'name' },
  { key: '_pur', label: '购进(万元)' },
  { key: '_sal', label: '纯销(万元)' },
  { key: '_gap', label: '差额(万元)' },
  { key: '_ratio', label: '动销比(%)' },
  { key: '_share', label: '纯销占比' },
];
const CROSS_STR_KEYS = ['_dim'];

function renderCrossTable(prodGroup, regGroup) {
  let data, dimLabel;
  if (state.dim === '产品') {
    const grand = sumBy(prodGroup, d => d.sal) || 1;
    data = prodGroup.map(d => ({
      _dim: d.产品, _pur: d.pur, _sal: d.sal, _gap: d.sal - d.pur,
      _ratio: sellRatio(d.sal, d.pur), _share: d.sal / grand * 100,
    }));
    dimLabel = '产品大类';
    document.getElementById('crossTitle').textContent = '产品维度明细表';
  } else {
    const grand = sumBy(regGroup, d => d.sal) || 1;
    data = regGroup.map(d => ({
      _dim: d.销售区, _pur: d.pur, _sal: d.sal, _gap: d.sal - d.pur,
      _ratio: sellRatio(d.sal, d.pur), _share: d.sal / grand * 100,
    }));
    dimLabel = '销售区';
    document.getElementById('crossTitle').textContent = '地域维度明细表';
  }

  const k = state.sortKey, dir = state.sortDir;
  data.sort((a, b) => {
    let x = a[k], y = b[k];
    if (k === '_ratio') { x = x === null ? -Infinity : x; y = y === null ? -Infinity : y; }
    if (typeof x === 'string') return dir * x.localeCompare(y, 'zh');
    return dir * ((x || 0) - (y || 0));
  });

  document.getElementById('thr').innerHTML = CROSS_COLUMNS.map(col => {
    const ar = state.sortKey === col.key ? `<span class="arrow">${state.sortDir < 0 ? '▼' : '▲'}</span>` : '';
    return `<th data-k="${col.key}">${col.key === '_dim' ? dimLabel : col.label}${ar}</th>`;
  }).join('');
  document.querySelectorAll('#thr th').forEach(th => {
    th.onclick = () => {
      const key = th.dataset.k;
      if (state.sortKey === key) state.sortDir *= -1;
      else { state.sortKey = key; state.sortDir = CROSS_STR_KEYS.includes(key) ? 1 : -1; }
      render();
    };
  });
  const tb = document.getElementById('tbody');
  if (!data.length) {
    tb.innerHTML = `<tr><td colspan="${CROSS_COLUMNS.length}" class="empty">暂无数据，请调整筛选条件</td></tr>`;
  } else {
    tb.innerHTML = data.map(d => {
      const ratio = d._ratio === null
        ? '<span class="badge" style="background:rgba(100,116,139,0.2);color:#94a3b8;">无购进</span>'
        : `<span class="${d._ratio >= 100 ? 'up' : 'down'}">${d._ratio.toFixed(0)}%</span>`;
      const gapClass = d._gap < 0 ? 'neg' : 'up';
      const gapPrefix = d._gap >= 0 ? '+' : '';
      const shareWidth = Math.min(100, d._share).toFixed(0);
      const shareBar = `<div style="width:60px;height:6px;background:var(--chip);border-radius:3px;overflow:hidden;display:inline-block;vertical-align:middle;margin-left:8px;">` +
        `<div style="width:${shareWidth}%;height:100%;background:linear-gradient(90deg,var(--accent),var(--accent2));"></div></div>`;
      return `<tr><td class="name" style="font-weight:500;">${d._dim}</td>` +
        `<td>${fmt(d._pur)}</td><td>${fmt(d._sal)}</td>` +
        `<td class="${gapClass}">${gapPrefix}${fmt(d._gap)}</td>` +
        `<td>${ratio}</td>` +
        `<td>${d._share.toFixed(1)}%${shareBar}</td></tr>`;
    }).join('');
  }
  document.getElementById('tblCount').textContent = `共 ${data.length} 条`;
}

// ============ 主渲染 ============
function render() {
  if (!state.hq) return;
  // 确保图表已初始化（容器可见后才能 init）
  initCharts();
  if (!chartsInited) return;
  const rows = applyFilters();
  const prodGroup = groupByProd(rows);
  const regGroup = groupByReg(rows);

  renderStatbar(rows, prodGroup, regGroup);
  renderKpis(prodGroup, regGroup);
  renderProdPie(prodGroup);
  renderProdCmp(prodGroup);
  renderProdRatio(prodGroup);
  renderRegPie(regGroup);
  renderRegCmp(regGroup);
  renderProvRatio(rows);
  renderTrend(rows);
  renderProdTrend(prodGroup);
  renderCrossTable(prodGroup, regGroup);
}

(function init() {
  renderNav('customer_detail');
  document.getElementById('genInfo').textContent = `共 ${HQ_LIST.length} 家 KA 客户`;
  if (!RAW.length) {
    document.querySelector('.wrap').innerHTML += '<div class="statbar" style="margin-top:20px"><span style="color:var(--danger);">未加载到数据，请确认 ka_data.js 文件存在</span></div>';
    return;
  }
  initFilters();
  // URL参数预选中客户
  const urlParams = new URLSearchParams(window.location.search);
  const preselect = urlParams.get('hq');
  if (preselect) {
    // 尝试精确匹配，如果失败则尝试模糊匹配
    let matched = HQ_LIST.find(h => h === preselect) ||
                  HQ_LIST.find(h => h.includes(preselect) || preselect.includes(h));
    if (matched) {
      state.hq = matched;
      document.getElementById('hqSel').value = matched;
      toggleAnalysisArea();
      render();
    }
  }
})();
