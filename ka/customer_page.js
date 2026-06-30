// customer_page.js —— 客户（KA总部）维度逻辑（依赖 dashboard_common.js）

const state = { types: new Set(), reg: '', prods: new Set(), mons: new Set(), sortKey: '_sal', sortDir: -1 };

// 当前口径下，一条事实行的购进/纯销金额（按选中月份；产品在 applyFilters 中过滤）
const purOf = r => flowAmt(r, '购进', state.mons);
const salOf = r => flowAmt(r, '纯销', state.mons);

let paretoCh, topCh, cmpCh, typePieCh, ratioCh;

// ============ 筛选 ============
function applyFilters() {
  return RAW.filter(r => {
    if (state.types.size && !state.types.has(r['类型'])) return false;
    if (state.reg && r['销售区'] !== state.reg) return false;
    if (state.prods.size && !state.prods.has(r['产品'])) return false;
    return true;
  });
}

// 按总部聚合（已过滤后的事实行）
function groupByHq(rows) {
  const m = {};
  rows.forEach(r => {
    const k = r['总部'];
    if (!m[k]) m[k] = { 总部: k, 类型: r['类型'], pur: 0, sal: 0, regs: new Set() };
    m[k].pur += purOf(r); m[k].sal += salOf(r); m[k].regs.add(r['销售区']);
  });
  return Object.values(m);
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
  buildChips('prodChips', PRODUCTS, state.prods, 'prod');
  buildChips('monChips', MONTHS.map((_, i) => i), state.mons, '', MONTH_LABELS);
  const sel = document.getElementById('regSel');
  REGIONS.forEach(p => { const o = document.createElement('option'); o.value = p; o.textContent = p; sel.appendChild(o); });
  sel.onchange = () => { state.reg = sel.value; render(); };
  document.getElementById('resetBtn').onclick = () => {
    state.types.clear(); state.prods.clear(); state.mons.clear(); state.reg = '';
    document.getElementById('regSel').value = '';
    document.querySelectorAll('.chip.on').forEach(c => c.classList.remove('on'));
    render();
  };
}

// ============ 状态栏 + KPI ============
function monTxt() {
  if (!state.mons.size) return '全部月份';
  return [...state.mons].sort().map(i => MONTH_LABELS[i]).join('、');
}
function renderStatbar(g, rows) {
  const pur = sumBy(g, d => d.pur), sal = sumBy(g, d => d.sal);
  const prodTxt = state.prods.size ? [...state.prods].join('+') : '全产品';
  document.getElementById('statbar').innerHTML =
    `命中总部 <b>${g.length}</b> 家 · 购进 <b>${fmt(pur)}</b> 万 · 纯销 <b>${fmt(sal)}</b> 万 · ` +
    `<span class="mode">口径：${prodTxt} / ${monTxt()}</span>`;
}
function renderKpis(g) {
  const pur = sumBy(g, d => d.pur), sal = sumBy(g, d => d.sal);
  const lka = g.filter(d => d.类型 === 'LKA'), nka = g.filter(d => d.类型 === 'NKA');
  const cards = [
    { k: '纯销金额', v: fmt(sal), unit: '万', d: '渠道动销', cls: 'up' },
    { k: '购进金额', v: fmt(pur), unit: '万', d: '渠道进货' },
    { k: '纯销/购进', v: ratioText(sal, pur), unit: '', d: '动销比', cls: 'up' },
    { k: '总部数', v: g.length, unit: '家' },
    { k: 'LKA 家数', v: lka.length, unit: '家', d: `纯销 ${fmt(sumBy(lka, d => d.sal))} 万` },
    { k: 'NKA 家数', v: nka.length, unit: '家', d: `纯销 ${fmt(sumBy(nka, d => d.sal))} 万` },
  ];
  document.getElementById('kpis').innerHTML = cards.map(c =>
    `<div class="kpi"><div class="k">${c.k}</div><div class="v">${c.v}<small>${c.unit || ''}</small></div>${c.d ? `<div class="d ${c.cls || ''}">${c.d}</div>` : ''}</div>`).join('');
}

// ============ 图表 ============
function initCharts() {
  paretoCh = echarts.init(document.getElementById('paretoChart'));
  topCh = echarts.init(document.getElementById('topChart'));
  cmpCh = echarts.init(document.getElementById('cmpChart'));
  typePieCh = echarts.init(document.getElementById('typePie'));
  ratioCh = echarts.init(document.getElementById('ratioChart'));
  window.addEventListener('resize', () => [paretoCh, topCh, cmpCh, typePieCh, ratioCh].forEach(c => c.resize()));
}

function renderPareto(g) {
  const sorted = g.map(d => ({ name: d.总部, v: d.sal })).sort((a, b) => b.v - a.v).slice(0, 30);
  const grand = sumBy(g, d => d.sal) || 1;
  let acc = 0; const cum = sorted.map(d => { acc += d.v; return +(acc / grand * 100).toFixed(1); });
  paretoCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'cross' },
      formatter: p => `${sorted[p[0].dataIndex].name}<br/>纯销：${fmt(p[0].value)} 万<br/>累计：${cum[p[0].dataIndex]}%` },
    grid: baseGrid(),
    xAxis: { type: 'category', data: sorted.map(d => shortName(d.name, 6)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: [{ type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
            { type: 'value', name: '累计%', max: 100, axisLabel: { color: '#8b98a5', formatter: '{value}%' }, splitLine: { show: false } }],
    series: [{ type: 'bar', data: sorted.map(d => +d.v.toFixed(2)), itemStyle: { color: '#2dd4a7' }, barMaxWidth: 22 },
             { type: 'line', yAxisIndex: 1, data: cum, itemStyle: { color: '#f6b545' }, lineStyle: { width: 2 }, symbolSize: 5 }],
  }, true);
}

function renderTop(g) {
  const sorted = g.map(d => ({ name: d.总部, v: d.sal })).sort((a, b) => b.v - a.v).slice(0, 15).reverse();
  topCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: p => `${sorted[p[0].dataIndex].name}<br/>纯销 ${fmt(p[0].value)} 万` },
    grid: { left: 150, right: 60, top: 10, bottom: 30 },
    xAxis: { type: 'value', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: sorted.map(d => shortName(d.name, 12)), axisLabel: { color: '#8b98a5', fontSize: 11 } },
    series: [{ type: 'bar', data: sorted.map(d => +d.v.toFixed(2)), barMaxWidth: 16, itemStyle: { color: '#4f8ff7' },
      label: { show: true, position: 'right', color: '#e6edf3', fontSize: 11, formatter: o => fmt(o.value) } }],
  }, true);
}

// Top 20 购进 vs 纯销 分组柱
function renderCmp(g) {
  const arr = g.slice().sort((a, b) => b.sal - a.sal).slice(0, 20);
  cmpCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => { const d = arr[ps[0].dataIndex]; return `${d.总部}<br/>购进 ${fmt(d.pur)} 万<br/>纯销 ${fmt(d.sal)} 万<br/>纯销/购进 ${ratioText(d.sal, d.pur)}`; } },
    legend: { data: FLOWS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 130 }),
    xAxis: { type: 'category', data: arr.map(d => shortName(d.总部, 5)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'bar', data: arr.map(d => +d.pur.toFixed(2)), itemStyle: { color: FLOW_COLOR['购进'] }, barMaxWidth: 14 },
      { name: '纯销', type: 'bar', data: arr.map(d => +d.sal.toFixed(2)), itemStyle: { color: FLOW_COLOR['纯销'] }, barMaxWidth: 14 },
    ],
  }, true);
}

function renderTypePie(g) {
  const data = TYPES.map(t => ({
    name: t, value: +sumBy(g.filter(d => d.类型 === t), d => d.sal).toFixed(2),
    itemStyle: { color: TYPE_COLOR[t] },
  })).filter(d => d.value > 0);
  typePieCh.setOption(pieOption(data), true);
}

// 动销比散点：X=购进 Y=纯销，含对角线参考
function renderRatio(g) {
  const arr = g.slice().sort((a, b) => b.sal - a.sal).slice(0, 30);
  const maxV = Math.max(1, ...arr.map(d => Math.max(d.pur, d.sal)));
  ratioCh.setOption({
    tooltip: { trigger: 'item',
      formatter: p => { const d = arr[p.dataIndex]; return `${d.总部}<br/>购进 ${fmt(d.pur)} 万<br/>纯销 ${fmt(d.sal)} 万<br/>纯销/购进 ${ratioText(d.sal, d.pur)}`; } },
    grid: { left: 60, right: 30, top: 20, bottom: 50 },
    xAxis: { type: 'value', name: '购进(万)', nameLocation: 'middle', nameGap: 28, axisLabel: AXIS_LABEL, splitLine: AXIS_LINE, nameTextStyle: { color: '#8b98a5' } },
    yAxis: { type: 'value', name: '纯销(万)', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE, nameTextStyle: { color: '#8b98a5' } },
    series: [
      { type: 'scatter', symbolSize: d => Math.max(8, Math.min(34, Math.sqrt(d[1]) * 1.6)),
        data: arr.map(d => [+d.pur.toFixed(2), +d.sal.toFixed(2)]),
        itemStyle: { color: '#2dd4a7', opacity: .8, borderColor: '#0b0f14' } },
      { type: 'line', data: [[0, 0], [maxV, maxV]], symbol: 'none', lineStyle: { color: '#5d6b7c', type: 'dashed', width: 1 }, tooltip: { show: false }, silent: true },
    ],
  }, true);
}

// ============ 表格 ============
const COLUMNS = [
  { key: '总部', label: 'KA 总部', cls: 'name' }, { key: '类型', label: '类型' }, { key: '_regs', label: '覆盖销售区' },
  { key: '_pur', label: '购进' }, { key: '_sal', label: '纯销' }, { key: '_gap', label: '纯销-购进' }, { key: '_ratio', label: '动销比' },
];
const STR_KEYS = ['总部', '类型'];

function renderTable(g) {
  const data = g.map(d => ({ ...d, _pur: d.pur, _sal: d.sal, _gap: d.sal - d.pur, _ratio: sellRatio(d.sal, d.pur), _regs: d.regs.size }));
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
  if (!data.length) { tb.innerHTML = `<tr><td colspan="${COLUMNS.length}" class="empty">无符合条件的总部</td></tr>`; }
  else tb.innerHTML = data.map(d => {
    const ratio = d._ratio === null ? '<span class="badge">无购进</span>' :
      `<span class="${d._ratio >= 100 ? 'up' : 'down'}">${d._ratio.toFixed(0)}%</span>`;
    return `<tr><td class="name"><a href="customer_detail.html?hq=${encodeURIComponent(d.总部)}" style="color:var(--accent);text-decoration:none;" title="下钻分析">${d.总部} ↗</a></td><td><span class="badge" style="color:${TYPE_COLOR[d.类型]}">${d.类型}</span></td>` +
      `<td style="text-align:right">${d._regs}</td>` +
      `<td>${fmt(d._pur)}</td><td>${fmt(d._sal)}</td>` +
      `<td class="${d._gap < 0 ? 'neg' : 'up'}">${(d._gap >= 0 ? '+' : '') + fmt(d._gap)}</td>` +
      `<td>${ratio}</td></tr>`;
  }).join('');
  document.getElementById('tblCount').textContent = `${data.length} 家总部`;
}

// ============ 主渲染 + 启动 ============
function render() {
  const rows = applyFilters();
  const g = groupByHq(rows);
  renderStatbar(g, rows); renderKpis(g);
  renderPareto(g); renderTop(g); renderCmp(g); renderTypePie(g); renderRatio(g); renderTable(g);
}

(function init() {
  renderNav('customer');
  document.getElementById('genInfo').textContent = `共 ${new Set(RAW.map(r => r['总部'])).size} 家 KA 总部`;
  if (!RAW.length) {
    document.getElementById('statbar').innerHTML = '<span class="down">未加载到数据。请先运行 build_ka_data.py 生成 ka_data.js。</span>';
    return;
  }
  initFilters(); initCharts(); render();
})();
