// index_page.js —— 总览首页（全量数据，无筛选；依赖 dashboard_common.js）

(function init() {
  renderNav('index');
  if (!RAW.length) {
    document.querySelector('.hero p').innerHTML =
      '<span class="down">未加载到数据。请先运行 build_ka_data.py 生成 ka_data.js。</span>';
    return;
  }

  const totPur = sumBy(RAW, r => r['购进合计']);
  const totSal = sumBy(RAW, r => r['纯销合计']);
  const hqCount = new Set(RAW.map(r => r['总部'])).size;
  const ratio = ratioText(totSal, totPur);

  // hero 标签
  document.getElementById('heroTags').innerHTML =
    `<span>KA 总部 ${hqCount} 家</span>` +
    `<span>购进 ${fmt(totPur)} 万</span>` +
    `<span>纯销 ${fmt(totSal)} 万</span>` +
    `<span>纯销/购进 ${ratio}</span>` +
    (META['生成时间'] ? `<span>数据更新 ${META['生成时间']}</span>` : '');

  // KPI
  const lkaSal = sumBy(RAW.filter(r => r['类型'] === 'LKA'), r => r['纯销合计']);
  const nkaSal = sumBy(RAW.filter(r => r['类型'] === 'NKA'), r => r['纯销合计']);
  const kpiCards = [
    { k: '纯销金额', v: fmt(totSal), unit: '万', d: '渠道动销（卖出）', cls: 'up' },
    { k: '购进金额', v: fmt(totPur), unit: '万', d: '渠道进货（KA主流向）' },
    { k: '纯销/购进', v: ratio, unit: '', d: '主流向动销比', cls: 'up' },
    { k: 'KA 总部', v: hqCount, unit: '家' },
    { k: 'LKA 纯销', v: fmt(lkaSal), unit: '万', d: `占 ${(lkaSal / totSal * 100).toFixed(0)}%` },
    { k: 'NKA 纯销', v: fmt(nkaSal), unit: '万', d: `占 ${(nkaSal / totSal * 100).toFixed(0)}%` },
  ];
  document.getElementById('kpis').innerHTML = kpiCards.map(c =>
    `<div class="kpi"><div class="k">${c.k}</div><div class="v">${c.v}<small>${c.unit || ''}</small></div>${c.d ? `<div class="d ${c.cls || ''}">${c.d}</div>` : ''}</div>`).join('');

  // 图表
  const trendCh = echarts.init(document.getElementById('trendChart'));
  const prodPie = echarts.init(document.getElementById('prodPie'));
  const topHqCh = echarts.init(document.getElementById('topHqChart'));
  const regCh = echarts.init(document.getElementById('regChart'));
  window.addEventListener('resize', () => [trendCh, prodPie, topHqCh, regCh].forEach(c => c.resize()));

  // 月度趋势
  const purCurve = monthlyCurve(RAW, '购进');
  const salCurve = monthlyCurve(RAW, '纯销');
  trendCh.setOption({
    tooltip: { trigger: 'axis', valueFormatter: v => fmt(v) + ' 万' },
    legend: { data: FLOWS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 40 }),
    xAxis: { type: 'category', data: MONTH_LABELS, axisLabel: AXIS_LABEL, axisLine: AXIS_LINE },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'line', smooth: true, data: purCurve, itemStyle: { color: FLOW_COLOR['购进'] }, areaStyle: { opacity: .12 }, lineStyle: { width: 3 }, symbolSize: 7 },
      { name: '纯销', type: 'line', smooth: true, data: salCurve, itemStyle: { color: FLOW_COLOR['纯销'] }, areaStyle: { opacity: .12 }, lineStyle: { width: 3 }, symbolSize: 7 },
    ],
  }, true);

  // 产品结构饼（纯销）
  const prodData = PRODUCTS.map(p => ({
    name: p, value: +sumBy(RAW.filter(r => r['产品'] === p), r => r['纯销合计']).toFixed(2),
    itemStyle: { color: PROD_COLOR[p] },
  })).filter(d => d.value > 0).sort((a, b) => b.value - a.value);
  prodPie.setOption(pieOption(prodData), true);

  // Top 12 总部（纯销）
  const hqMap = {};
  RAW.forEach(r => { hqMap[r['总部']] = (hqMap[r['总部']] || 0) + r['纯销合计']; });
  const topHq = Object.entries(hqMap).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v).slice(0, 12).reverse();
  topHqCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: p => `${topHq[p[0].dataIndex].k}<br/>纯销 ${fmt(p[0].value)} 万` },
    grid: { left: 160, right: 60, top: 10, bottom: 30 },
    xAxis: { type: 'value', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    yAxis: { type: 'category', data: topHq.map(d => shortName(d.k, 13)), axisLabel: { color: '#8b98a5', fontSize: 11 } },
    series: [{ type: 'bar', data: topHq.map(d => +d.v.toFixed(2)), barMaxWidth: 16,
      itemStyle: { color: new echarts.graphic.LinearGradient(1, 0, 0, 0, [{ offset: 0, color: '#2dd4a7' }, { offset: 1, color: '#4f8ff7' }]) },
      label: { show: true, position: 'right', color: '#e6edf3', fontSize: 11, formatter: o => fmt(o.value) } }],
  }, true);

  // 销售区购进/纯销对比 Top 15
  const regAgg = {};
  RAW.forEach(r => {
    const k = r['销售区'] || '未知';
    if (!regAgg[k]) regAgg[k] = { pur: 0, sal: 0 };
    regAgg[k].pur += r['购进合计']; regAgg[k].sal += r['纯销合计'];
  });
  const regArr = Object.entries(regAgg).map(([k, v]) => ({ k, ...v })).sort((a, b) => b.sal - a.sal).slice(0, 15);
  regCh.setOption({
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' },
      formatter: ps => { const d = regArr[ps[0].dataIndex]; return `${d.k}<br/>购进 ${fmt(d.pur)} 万<br/>纯销 ${fmt(d.sal)} 万<br/>纯销/购进 ${ratioText(d.sal, d.pur)}`; } },
    legend: { data: FLOWS, textStyle: { color: '#8b98a5' }, top: 0 },
    grid: baseGrid({ top: 40, bottom: 130 }),
    xAxis: { type: 'category', data: regArr.map(d => shortName(d.k, 5)), axisLabel: { color: '#8b98a5', fontSize: 11, interval: 'auto' } },
    yAxis: { type: 'value', name: '万元', axisLabel: AXIS_LABEL, splitLine: AXIS_LINE },
    series: [
      { name: '购进', type: 'bar', data: regArr.map(d => +d.pur.toFixed(2)), itemStyle: { color: FLOW_COLOR['购进'] }, barMaxWidth: 16 },
      { name: '纯销', type: 'bar', data: regArr.map(d => +d.sal.toFixed(2)), itemStyle: { color: FLOW_COLOR['纯销'] }, barMaxWidth: 16 },
    ],
  }, true);
})();
