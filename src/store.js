import { reactive, watch } from 'vue'

const STORAGE_KEY = 'm3utools-v2'
const LEGACY_STORAGE_KEY = 'yisheng-m3u-v2'
const MAX_ROWS = 30000

// ---------- 频道分组规则（按频道名自动归类） ----------
const PROVINCES = [
  '北京', '天津', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '上海', '江苏', '浙江', '安徽',
  '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '重庆', '四川', '贵州',
  '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆'
]
const HK_RE = /香港|TVB|翡翠|明珠|凤凰|亚视|亚洲电视|无线新闻|Viu ?TV|有线电视|有线财经|有线新闻/i
const TW_RE = /台湾|台视|中视|华视|民视|三立|东森|中天|年代|八大|纬来|TVBS|公视|客家电视|壹电视|靖天|龙华|爱尔达|博斯|人间卫视|好消息/i
const MO_RE = /澳门|澳亚|莲花卫视|澳视|澳广视/i
const CCTV_RE = /CCTV|CGTN|CNC|中央|央视|新华社|新华英语|CHC|中数/i
const SAT_RE = /卫视/
const PROVINCE_RE = new RegExp(PROVINCES.join('|'))
const CITY_SAT_RE = /深圳卫视|厦门卫视|延边卫视|兵团卫视|康巴卫视|东方卫视/

export const COMMON_GROUPS = [
  '央视频道', '卫视频道', ...PROVINCES.map((p) => p + '省内频道'),
  '地方频道', '香港频道', '台湾频道', '澳门频道', '其它频道'
]

/** 导出面板优先展示的常用分组（省份分组按列表中实际出现的补在后面） */
export const MAIN_GROUPS = [
  '央视频道', '卫视频道', '地方频道', '香港频道', '台湾频道', '澳门频道', '其它频道'
]

/** 按频道名自动归类；源文件自带的有效分组在「其它频道」时作为兜底 */
export function classifyGroup(name, fallback = '') {
  const n = String(name || '').trim()
  if (HK_RE.test(n)) return '香港频道'
  if (MO_RE.test(n)) return '澳门频道'
  if (TW_RE.test(n)) return '台湾频道'
  if (CCTV_RE.test(n)) return '央视频道'
  if (SAT_RE.test(n) && (PROVINCE_RE.test(n) || CITY_SAT_RE.test(n))) return '卫视频道'
  const pm = n.match(PROVINCE_RE)
  if (pm) return pm[0] + '省内频道'
  if (/[\u4e00-\u9fa5]/.test(n)) return '地方频道'
  const f = String(fallback || '').trim()
  return f && !/^@/.test(f) ? f : '其它频道'
}

export const state = reactive({
  view: 'check', // check | sources | settings | about
  list: [],
  settings: {
    updateHours: 24,
    concurrency: 20,
    timeout: 5,
    engine: 'http',
    ipv6: false,
    filterForeign: true
  },
  info: {},
  player: { id: '', name: '', busy: false },
  toast: null
})

let toastTimer = null
export function toast(message, type = '') {
  state.toast = { message, type }
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    state.toast = null
  }, 2600)
}

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36)
}

/** 从本地恢复列表与设置（只存自己的数据，不依赖任何外部服务） */
export function restore() {
  try {
    // 内部标识从 yisheng-m3u 改为 m3utools：旧数据自动迁移一次
    let raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY)
      if (raw) localStorage.setItem(STORAGE_KEY, raw)
    }
    if (!raw) return
    const data = JSON.parse(raw)
    if (Array.isArray(data.list)) {
      state.list = data.list.map((r, i) => {
        const name = String(r.name || '未命名频道')
        return {
          id: r.id || uid(),
          name,
          url: String(r.url || ''),
          group: classifyGroup(name, r.group || ''),
          status: r.status === 'ok' || r.status === 'fail' ? r.status : null,
          speed: r.speed || '',
          resolution: r.resolution || '',
          ipType: r.ipType || '',
          info: r.info || '',
          note: r.note || '',
          idx: i + 1
        }
      })
    }
  } catch (_) {}
}

let saveTimer = null
function scheduleSave() {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => {
    try {
      const list = state.list.slice(0, MAX_ROWS).map((r) => ({
        id: r.id,
        name: r.name,
        url: r.url,
        group: r.group,
        status: r.status,
        speed: r.speed,
        resolution: r.resolution || '',
        ipType: r.ipType || '',
        info: r.info,
        note: r.note
      }))
      // 只落列表；设置以主进程 store.json 为准，避免两处不一致
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ list }))
    } catch (_) {}
  }, 700)
}

watch(() => state.list, scheduleSave, { deep: true })

export function addItems(items, opts = {}) {
  const { replace = false, dedupe = true } = opts
  const base = replace ? [] : state.list.slice()
  const seen = new Set(dedupe ? base.map((r) => r.url) : [])
  let added = 0
  for (const it of items) {
    if (!it || !it.url) continue
    if (dedupe && seen.has(it.url)) continue
    seen.add(it.url)
    const name = it.name || '未命名频道'
    base.push({
      id: uid(),
      name,
      url: it.url,
      group: classifyGroup(name, it.group || ''),
      status: null,
      speed: '',
      resolution: '',
      ipType: '',
      info: '',
      note: ''
    })
    added++
  }
  base.forEach((r, i) => {
    r.idx = i + 1
  })
  state.list = base.slice(0, MAX_ROWS)
  return added
}

export function dedupeList() {
  const seen = new Set()
  const out = []
  for (const r of state.list) {
    if (seen.has(r.url)) continue
    seen.add(r.url)
    out.push(r)
  }
  const removed = state.list.length - out.length
  out.forEach((r, i) => {
    r.idx = i + 1
  })
  state.list = out
  return removed
}

export function removeFailed() {
  const before = state.list.length
  state.list = state.list.filter((r) => r.status !== 'fail')
  state.list.forEach((r, i) => {
    r.idx = i + 1
  })
  return before - state.list.length
}

export function clearList() {
  state.list = []
}

export function buildM3u(rows, epg, opts = {}) {
  const grouped = opts.grouped !== false
  const lines = ['#EXTM3U' + (epg ? ' x-tvg-url="' + epg + '"' : '')]
  for (const r of rows) {
    if (!r.url) continue
    const attrs = []
    if (grouped && r.group) attrs.push('group-title="' + String(r.group).replace(/"/g, '') + '"')
    lines.push('#EXTINF:-1 ' + attrs.join(' ') + ',' + String(r.name).replace(/[\r\n]/g, ' '))
    lines.push(r.url)
  }
  return lines.join('\n') + '\n'
}

function buildTxt(rows, grouped) {
  const out = []
  let lastGroup = ''
  for (const r of rows) {
    if (!r.url) continue
    const g = r.group || classifyGroup(r.name)
    if (grouped && g !== lastGroup) {
      if (out.length) out.push('')
      out.push(g + ',#genre#')
      lastGroup = g
    }
    out.push(String(r.name).replace(/[\r\n,]/g, ' ') + ',' + r.url)
  }
  return out.join('\n') + (out.length ? '\n' : '')
}

/** 统一导出：m3u / m3u8（UTF-8 M3U）/ txt（兼容 #genre# 分组格式） */
export function buildExportText(rows, opts = {}) {
  const format = ['m3u', 'm3u8', 'txt'].includes(opts.format) ? opts.format : 'm3u'
  const grouped = opts.grouped !== false
  const sorted = grouped
    ? rows.slice().sort((a, b) => {
        const ai = COMMON_GROUPS.indexOf(a.group || classifyGroup(a.name))
        const bi = COMMON_GROUPS.indexOf(b.group || classifyGroup(b.name))
        return (ai < 0 ? 999 : ai) - (bi < 0 ? 999 : bi)
      })
    : rows
  if (format === 'txt') return buildTxt(sorted, grouped)
  return buildM3u(sorted, opts.epg || '', { grouped })
}

/** 导出面板用的分组清单（按常用分组排序，附带条数） */
export function exportGroups(rows) {
  const counts = new Map()
  for (const r of rows) {
    const g = r.group || classifyGroup(r.name)
    counts.set(g, (counts.get(g) || 0) + 1)
  }
  const ordered = []
  for (const g of [...MAIN_GROUPS, ...COMMON_GROUPS]) {
    if (counts.has(g) && !ordered.includes(g)) ordered.push(g)
  }
  for (const g of counts.keys()) if (!ordered.includes(g)) ordered.push(g)
  return ordered.map((name) => ({ name, count: counts.get(name) }))
}

/** 导出面板用的 IP 类型清单（IPv4 / IPv6 / 未知，附带条数） */
export function exportIpTypes(rows) {
  const counts = { IPv4: 0, IPv6: 0, 未知: 0 };
  for (const r of rows) {
    const k = r.ipType === 'IPv4' || r.ipType === 'IPv6' ? r.ipType : '未知';
    counts[k]++;
  }
  return Object.keys(counts)
    .filter((k) => counts[k] > 0)
    .map((name) => ({ name, count: counts[name] }));
}

export function stats(rows) {
  let ok = 0
  let bad = 0
  let done = 0
  let running = 0
  for (const r of rows) {
    if (r.status === 'ok') ok++
    else if (r.status === 'fail') bad++
    else if (r.status === 'checking') running++
    if (r.status === 'ok' || r.status === 'fail') done++
  }
  return { ok, bad, done, running, total: rows.length }
}
