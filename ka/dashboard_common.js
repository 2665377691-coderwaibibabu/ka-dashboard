// dashboard_common.js —— KA 看板各页共用：数据、口径逻辑与工具函数
// 数据由 build_ka_data.py 生成，挂在 window.KA_DATA / window.KA_META。

// ============ 数据 ============
const RAW = (window.KA_DATA || []).map((r, i) => ({ ...r, _id: i }));
const META = window.KA_META || {};

const MONTHS = META['月份'] || ['202601', '202602', '202603', '202604', '202605'];
const MONTH_LABELS = MONTHS.map(m => (+m.slice(4)) + '月');

// 维度全集（按数据动态生成，保证与数据一致）
const PRODUCTS = [...new Set(RAW.map(r => r['产品']))].filter(Boolean);
const REGIONS = [...new Set(RAW.map(r => r['销售区']))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'));
const PROVS = [...new Set(RAW.map(r => r['省份']))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh'));
const TYPES = ['LKA', 'NKA'];
const FLOWS = ['购进', '纯销'];

// 配色
const FLOW_COLOR = { '购进': '#4f8ff7', '纯销': '#2dd4a7' };
const TYPE_COLOR = { 'LKA': '#4f8ff7', 'NKA': '#a87ffb' };
const PALETTE = ['#4f8ff7', '#2dd4a7', '#f6b545', '#a87ffb', '#36c5e0', '#f2607a',
  '#64748b', '#ec4899', '#10b981', '#f97316', '#8b5cf6', '#0ea5e9'];
// 产品固定配色（按全集顺序取色，跨页一致）
const PROD_COLOR = {};
PRODUCTS.forEach((p, i) => { PROD_COLOR[p] = PALETTE[i % PALETTE.length]; });

// ============ 口径：月份求和 ============
// monSet 为空 = 全部月份。返回某月度数组在选中月份上的合计。
function sumMonthsArr(arr, monSet) {
  if (!arr) return 0;
  if (!monSet || !monSet.size) return arr.reduce((s, x) => s + (x || 0), 0);
  let s = 0; monSet.forEach(i => { s += arr[i] || 0; }); return s;
}
// 某事实行在指定流向 + 选中月份下的金额
function flowAmt(row, flow, monSet) { return sumMonthsArr(row[flow], monSet); }

// 一组行在指定流向下的月度曲线（长度 = MONTHS）
// monSet 为空时返回全部月份，有值时只返回选中月份
function monthlyCurve(rows, flow, monSet) {
  const out = MONTHS.map(() => 0);
  rows.forEach(r => { const a = r[flow]; if (a) a.forEach((v, i) => { out[i] += v || 0; }); });
  // 如果只选了特定月份，非选中月份置为 null（折线图不显示该点）
  if (monSet && monSet.size) {
    out.forEach((v, i) => { if (!monSet.has(i)) out[i] = null; });
  }
  return out.map(v => v === null ? null : +v.toFixed(2));
}

// ============ 工具 ============
const fmt = n => (+n || 0).toLocaleString('zh-CN', { maximumFractionDigits: 1 });
const shortName = (s, n = 10) => (s && s.length > n) ? s.slice(0, n) + '…' : (s || '');
// 纯销/购进 比值（动销比）：购进为 0 时不可比
function sellRatio(sal, pur) { return pur > 0 ? sal / pur * 100 : null; }
function ratioText(sal, pur) {
  const v = sellRatio(sal, pur);
  return v === null ? '—' : v.toFixed(0) + '%';
}
function sumBy(rows, fn) { return rows.reduce((s, c) => s + fn(c), 0); }

// ECharts 公共样式
const AXIS_LINE = { lineStyle: { color: '#2c3742' } };
const AXIS_LABEL = { color: '#8b98a5' };
function baseGrid(o) { return Object.assign({ left: 55, right: 50, top: 40, bottom: 130 }, o || {}); }

// 通用饼图
function pieOption(data) {
  return {
    tooltip: { trigger: 'item', formatter: p => `${p.name}<br/>${fmt(p.value)} 万（${p.percent}%）` },
    legend: { type: 'scroll', bottom: 0, textStyle: { color: '#8b98a5' } },
    series: [{
      type: 'pie', radius: ['42%', '70%'], center: ['50%', '46%'], avoidLabelOverlap: true,
      itemStyle: { borderColor: '#161d27', borderWidth: 2 },
      label: { color: '#eef3f8', formatter: '{b}\n{d}%' }, data,
    }],
  };
}

// ============ 导航 ============
function renderNav(active) {
  const el = document.querySelector('.nav');
  if (!el) return;
  const pages = [
    { id: 'index', href: 'index.html', label: '总览' },
    { id: 'customer', href: 'customer.html', label: '客户维度' },
    { id: 'customer_detail', href: 'customer_detail.html', label: '客户下钻' },
    { id: 'product', href: 'product.html', label: '产品维度' },
    { id: 'region', href: 'region.html', label: '地域维度' },
  ];
  const links = pages.map(p => `<a href="${p.href}" class="${p.id === active ? 'active' : ''}">${p.label}</a>`).join('');
  const meta = `<div class="meta">` +
    (META['数据期间'] ? `<span><b>期间</b> ${META['数据期间']}</span>` : '') +
    (META['生成时间'] ? `<span><b>更新</b> ${META['生成时间']}</span>` : '') +
    `</div>`;
  el.innerHTML = `<div class="brand"><span class="dot"></span>KA 购进纯销看板</div>${links}${meta}`;
}
