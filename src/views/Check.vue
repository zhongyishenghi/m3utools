<script setup>
import { computed, ref } from 'vue'
import {
  state, toast, addItems, dedupeList, removeFailed, clearList,
  buildExportText, exportGroups, exportIpTypes as buildIpTypeOptions, stats
} from '../store.js'

const keyword = ref('')
const searching = ref(false)
const results = ref([])
const searchTotal = ref(0)

const checking = ref(false)
const cancelled = ref(false)
const pasteOpen = ref(false)
const pasteText = ref('')
const editingId = ref('')
const editingName = ref('')

const exportOpen = ref(false)
const exportFormat = ref('m3u')
const exportResolutions = ref([])
const exportIpTypes = ref([])
const exportGroupNames = ref([])
const exportOnlyOk = ref(true)
const exportGrouped = ref(true)
const exporting = ref(false)

const availableResolutions = computed(() => {
  const set = new Set(state.list.map((r) => r.resolution).filter(Boolean))
  return Array.from(set).sort((a, b) => {
    const aw = Number((a.match(/^\d+/) || [0])[0]) || 0
    const bw = Number((b.match(/^\d+/) || [0])[0]) || 0
    return bw - aw
  })
})
const groupOptions = computed(() => exportGroups(state.list))
const ipTypeOptions = computed(() => buildIpTypeOptions(state.list))
const resolutionOptions = computed(() => [
  ...availableResolutions.value,
  ...(state.list.some((r) => !r.resolution) ? ['未知'] : [])
])
const resolutionCounts = computed(() => {
  const counts = {}
  for (const r of state.list) {
    const key = r.resolution || '未知'
    counts[key] = (counts[key] || 0) + 1
  }
  return counts
})

const st = computed(() => stats(state.list))
const checkPct = computed(() => (st.value.total ? Math.round((st.value.done / st.value.total) * 100) : 0))

async function doSearch() {
  const kw = keyword.value.trim()
  if (!kw) {
    toast('请输入频道名', 'bad')
    return
  }
  searching.value = true
  try {
    const r = await window.m3utools.search(kw, { ipv6: state.settings.ipv6 })
    results.value = (r && r.data) || []
    searchTotal.value = (r && r.total) || 0
    if (!results.value.length) toast('没搜到，可到「仓库管理」更新仓库后再试', 'bad')
  } catch (err) {
    toast('搜索失败：' + (err.message || err), 'bad')
  } finally {
    searching.value = false
  }
}

function addOne(item) {
  const n = addItems([{ name: item.name, url: item.url, group: item.group || '' }])
  toast(n ? `已加入 ${item.name}` : '已存在，跳过', n ? 'ok' : '')
}

function addAllResults() {
  const n = addItems(results.value.map((r) => ({ name: r.name, url: r.url, group: r.group || '' })))
  toast(`已加入 ${n} 条`, n ? 'ok' : '')
  if (n) results.value = []
}

function playKey(item) {
  return item.id || item.url
}

// 播放：沿用旧版逻辑，先 ffprobe 预检，再由主进程启动 ffplay 独立窗口
async function playItem(item) {
  if (!item || !item.url) return
  const key = playKey(item)
  if (state.player.id === key) {
    await stopPlay()
    return
  }
  if (state.player.busy) {
    toast('正在准备播放，请稍候')
    return
  }
  const name = item.name || '直播'
  const prevId = state.player.id
  const prevName = state.player.name
  // 乐观更新：点一次立刻切换按钮为「停止」，给即时反馈；失败再回滚
  state.player.busy = true
  state.player.id = key
  state.player.name = name
  try {
    const r = await window.m3utools.play({
      id: key,
      name,
      url: item.url,
      timeout: state.settings.timeout
    })
    if (!r || !r.ok) {
      state.player.id = prevId
      state.player.name = prevName
      toast('播放失败：' + ((r && r.error) || '未知错误'), 'bad')
    }
  } catch (err) {
    state.player.id = prevId
    state.player.name = prevName
    toast('播放失败：' + (err.message || err), 'bad')
  } finally {
    state.player.busy = false
  }
}

async function stopPlay() {
  await window.m3utools.stopPlay()
  state.player.id = ''
  state.player.name = ''
  toast('已停止播放')
}

async function importFile() {
  const picked = await window.m3utools.pickFile()
  if (!picked) return
  const parsed = await window.m3utools.parseM3u(picked.text)
  const n = addItems(parsed.items || [])
  toast(n ? `导入 ${n} 条` : '没有解析到可用频道', n ? 'ok' : 'bad')
}

function looksLikeM3u(text) {
  return /#EXTINF|#EXTM3U/i.test(text)
}

async function importClipboard() {
  const text = (await window.m3utools.readClipboard()) || ''
  if (!text.trim()) {
    toast('剪贴板是空的', 'bad')
    return
  }
  if (looksLikeM3u(text)) {
    const parsed = await window.m3utools.parseM3u(text)
    const n = addItems(parsed.items || [])
    toast(n ? `导入 ${n} 条` : '没有解析到可用频道', n ? 'ok' : 'bad')
    return
  }
  const urls = text
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => /^(https?|rtmp|rtsp):\/\//i.test(s))
  if (!urls.length) {
    toast('剪贴板里没有可识别的直播源', 'bad')
    return
  }
  const n = addItems(urls.map((u, i) => ({ name: '剪贴板频道 ' + (i + 1), url: u })))
  toast(`导入 ${n} 条`, 'ok')
}

async function importPaste() {
  const text = pasteText.value
  if (!text.trim()) return
  const parsed = await window.m3utools.parseM3u(text)
  const n = addItems(parsed.items || [])
  pasteOpen.value = false
  pasteText.value = ''
  toast(n ? `导入 ${n} 条` : '没有解析到可用频道', n ? 'ok' : 'bad')
}

function onDedupe() {
  const n = dedupeList()
  toast(n ? `去重完成，移除 ${n} 条` : '没有重复项')
}

function onRemoveFailed() {
  const n = removeFailed()
  toast(n ? `已移除 ${n} 条失败源` : '没有失败项')
}

function onClear() {
  if (!state.list.length) return
  if (!window.confirm(`确定清空 ${state.list.length} 条频道？`)) return
  clearList()
  toast('已清空')
}

function openExport() {
  if (!state.list.length) {
    toast('列表是空的', 'bad')
    return
  }
  exportResolutions.value = [...resolutionOptions.value]
  exportIpTypes.value = ipTypeOptions.value.map((t) => t.name)
  exportGroupNames.value = groupOptions.value.map((g) => g.name)
  exportOpen.value = true
}

function exportRows() {
  return state.list.filter((r) => {
    if (exportOnlyOk.value && r.status !== 'ok') return false
    if (!exportResolutions.value.includes(r.resolution || '未知')) return false
    const it = r.ipType === 'IPv4' || r.ipType === 'IPv6' ? r.ipType : '未知'
    if (!exportIpTypes.value.includes(it)) return false
    if (!exportGroupNames.value.includes(r.group)) return false
    return true
  })
}

async function doExport(destination) {
  if (exporting.value) return
  const rows = exportRows()
  if (!rows.length) {
    toast('没有符合条件的频道', 'bad')
    return
  }
  exporting.value = true
  try {
    const content = buildExportText(rows, { format: exportFormat.value, grouped: exportGrouped.value })
    if (destination === 'clip') {
      await window.m3utools.writeClipboard(content)
      toast(`已复制 ${rows.length} 条到剪贴板`, 'ok')
      exportOpen.value = false
      return
    }
    const name = `m3utools-channels-${Date.now()}.${exportFormat.value}`
    const path = await window.m3utools.exportFile(name, content)
    if (path) {
      toast(`已导出 ${rows.length} 条到 ${path}`, 'ok')
      exportOpen.value = false
    }
  } catch (err) {
    toast('导出失败：' + (err.message || err), 'bad')
  } finally {
    exporting.value = false
  }
}

function startEdit(row) {
  editingId.value = row.id
  editingName.value = row.name
}

function commitEdit(row) {
  const name = editingName.value.trim()
  if (name) row.name = name
  editingId.value = ''
}

const pendingDeleteId = ref('')
let pendingDeleteTimer = null

function removeRow(row) {
  // 两段式确认，防止误删：第一次点击只标记，第二次点击同一行才真正删除
  const key = playKey(row)
  if (pendingDeleteId.value !== key) {
    pendingDeleteId.value = key
    clearTimeout(pendingDeleteTimer)
    pendingDeleteTimer = setTimeout(() => {
      pendingDeleteId.value = ''
    }, 4000)
    return
  }
  clearTimeout(pendingDeleteTimer)
  pendingDeleteId.value = ''
  const i = state.list.indexOf(row)
  if (i >= 0) state.list.splice(i, 1)
  state.list.forEach((r, idx) => {
    r.idx = idx + 1
  })
}

async function startCheck() {
  if (checking.value) return
  const targets = state.list.filter((r) => r.status !== 'ok')
  if (!targets.length) {
    toast('没有需要检测的频道', 'bad')
    return
  }
  if (state.settings.engine === 'ffmpeg' && !state.info.ffprobe) {
    toast('没找到 ffprobe，已改用 HTTP 探测', 'bad')
  }
  const useFfmpeg = state.settings.engine === 'ffmpeg' && !!state.info.ffprobe
  checking.value = true
  cancelled.value = false
  const limit = Math.max(1, Number(state.settings.concurrency) || 10)
  let cursor = 0

  const worker = async () => {
    while (!cancelled.value) {
      const i = cursor++
      if (i >= targets.length) return
      const row = targets[i]
      row.status = 'checking'
      try {
        const res = await window.m3utools.probe({
          id: row.id,
          url: row.url,
          timeout: state.settings.timeout,
          engine: useFfmpeg ? 'ffmpeg' : 'http',
          ffprobe: state.info.ffprobe
        })
        row.status = res && res.ok ? 'ok' : 'fail'
        row.speed = res && res.speed ? res.speed + ' ms' : ''
        row.resolution = (res && res.resolution) || ''
        row.ipType = (res && res.ipType) || ''
        row.info = [res && res.codec, res && res.fps ? res.fps + ' fps' : '']
          .filter(Boolean)
          .join(' · ')
        row.note = (res && res.note) || ''
        // HTTP 探测只取响应头，成功后异步补取分辨率，不拖慢整体检测
        if (!useFfmpeg && res && res.ok && state.info.ffprobe) {
          window.m3utools
            .probeResolution({
              id: row.id + ':res',
              url: row.url,
              timeout: state.settings.timeout,
              ffprobe: state.info.ffprobe
            })
            .then((r) => {
              if (!r) return
              if (r.resolution) {
                row.resolution = r.resolution
                row.info = [r.codec, r.fps ? r.fps + ' fps' : ''].filter(Boolean).join(' · ') || row.info
              }
              if (r.ipType) row.ipType = r.ipType
            })
            .catch(() => {})
        }
      } catch (err) {
        row.status = 'fail'
        row.note = String(err.message || err)
      }
      await new Promise((r) => setTimeout(r, 0))
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, targets.length) }, worker))
  checking.value = false
}

function restartAll() {
  if (checking.value) return
  for (const r of state.list) {
    r.status = null
    r.speed = ''
    r.resolution = ''
    r.ipType = ''
    r.info = ''
    r.note = ''
  }
  startCheck()
}

async function stopCheck() {
  cancelled.value = true
  await window.m3utools.cancelAllProbes()
  for (const r of state.list) {
    if (r.status === 'checking') r.status = null
  }
  checking.value = false
  toast('已停止检测')
}
</script>

<template>
  <div class="page">
    <!-- 搜索 -->
    <section class="panel">
      <div class="row">
        <span class="label-strong">搜一搜：</span>
        <input
          v-model="keyword"
          class="input grow"
          placeholder="频道名，多个用 | 分隔，例如：央视 或 湖南|湖北 或 卫视"
          @keyup.enter="doSearch"
        />
        <button class="btn" :disabled="searching" @click="doSearch">{{ searching ? '搜索中…' : '搜索' }}</button>
      </div>
      <div class="row" style="margin-top: 8px">
        <span class="tiny muted">先在「仓库管理」更新仓库再搜索，速度会更快；搜「大陆 / 港澳 / 卫视 / 地方台」可按来源整批取。</span>
      </div>
    </section>

    <!-- 搜索结果 -->
    <section v-if="results.length" class="panel">
      <div class="row" style="margin-bottom: 8px">
        <span class="label-strong">搜索结果 {{ results.length }} 条</span>
        <span class="tiny muted">（本地共解析 {{ searchTotal }} 条可用频道）</span>
        <div class="spacer"></div>
        <button class="btn sm primary" @click="addAllResults">全部加入</button>
        <button class="btn sm" @click="results = []">关闭</button>
      </div>
      <div style="max-height: 220px; overflow-y: auto">
        <table class="tv">
          <thead>
            <tr><th style="width: 46px">#</th><th>频道</th><th>地址</th><th style="width: 140px">操作</th></tr>
          </thead>
          <tbody>
            <tr v-for="(r, i) in results.slice(0, 300)" :key="r.url">
              <td class="muted">{{ i + 1 }}</td>
              <td class="cell-name" style="cursor: default">{{ r.name }}</td>
              <td class="cell-url">{{ r.url }}</td>
              <td>
                <div style="display: flex; gap: 6px">
                  <button class="btn sm" @click="addOne(r)">加入</button>
                  <button
                    class="btn sm"
                    :disabled="state.player.busy && state.player.id === playKey(r)"
                    @click="playItem(r)"
                  >{{ state.player.id === playKey(r) ? '停止' : '播放' }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- 工具栏 + 检测进度 -->
    <section class="panel">
      <div class="row">
        <button class="btn" @click="importFile">导入文件</button>
        <button class="btn" @click="importClipboard">剪贴板导入</button>
        <button class="btn" @click="pasteOpen = true">粘贴文本</button>
        <button class="btn" @click="openExport">导出…</button>
        <div class="spacer"></div>
        <button class="btn sm" @click="onDedupe">去重</button>
        <button class="btn sm" @click="onRemoveFailed">删除失败</button>
        <button class="btn sm danger" @click="onClear">清空</button>
      </div>
      <div class="row" style="margin-top: 10px">
        <span class="label-strong">检测</span>
        <select v-model="state.settings.engine" class="input" style="width: 118px">
          <option value="http">HTTP 探测</option>
          <option value="ffmpeg">ffprobe 探测</option>
        </select>
        <span class="tiny muted">并发</span>
        <input v-model.number="state.settings.concurrency" type="number" min="1" max="100" class="input" style="width: 66px" />
        <span class="tiny muted">超时(秒)</span>
        <input v-model.number="state.settings.timeout" type="number" min="1" max="60" class="input" style="width: 66px" />
        <div class="spacer"></div>
        <button v-if="!checking" class="btn" @click="restartAll">重检全部</button>
        <button v-if="!checking" class="btn primary" @click="startCheck">开始检测</button>
        <button v-else class="btn danger" @click="stopCheck">停止检测</button>
      </div>
      <div class="progress-line">
        <div class="bar"><i :style="{ width: checkPct + '%' }"></i></div>
        <span class="tiny muted" style="min-width: 260px">
          已检测 {{ st.done }} / {{ st.total }} · 成功 {{ st.ok }} · 失败 {{ st.bad }}
        </span>
        <button v-if="state.player.id" class="btn sm danger" @click="stopPlay">
          停止播放（{{ state.player.name }}）
        </button>
      </div>
    </section>

    <!-- 列表 -->
    <section class="panel table-wrap">
      <div v-if="state.list.length" class="table-scroll">
        <table class="tv">
          <thead>
            <tr>
              <th style="width: 46px">#</th>
              <th style="width: 170px">频道</th>
              <th>地址</th>
              <th style="width: 88px">分组</th>
              <th style="width: 74px">状态</th>
              <th style="width: 84px">响应</th>
              <th style="width: 96px">分辨率</th>
              <th style="width: 70px">IP 类型</th>
              <th style="width: 150px">信息</th>
              <th style="width: 122px">操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in state.list" :key="row.id">
              <td class="muted">{{ row.idx }}</td>
              <td>
                <input
                  v-if="editingId === row.id"
                  v-model="editingName"
                  class="input"
                  style="width: 100%; height: 24px"
                  @keyup.enter="commitEdit(row)"
                  @blur="commitEdit(row)"
                  autofocus
                />
                <div v-else class="cell-name" :title="row.name" @dblclick="startEdit(row)">{{ row.name }}</div>
              </td>
              <td class="cell-url" :title="row.url">{{ row.url }}</td>
              <td class="tiny muted">{{ row.group || '-' }}</td>
              <td>
                <span v-if="row.status === 'ok'" class="pill ok">可用</span>
                <span v-else-if="row.status === 'fail'" class="pill bad" :title="row.note">失败</span>
                <span v-else-if="row.status === 'checking'" class="pill run">检测中</span>
                <span v-else class="pill">未检测</span>
              </td>
              <td class="tiny">{{ row.speed || '-' }}</td>
              <td class="tiny" :class="row.resolution ? '' : 'muted'">{{ row.resolution || '-' }}</td>
              <td class="tiny" :class="row.ipType ? '' : 'muted'">{{ row.ipType || '-' }}</td>
              <td class="tiny muted" :title="row.note">{{ row.info || '-' }}</td>
              <td>
                <div style="display: flex; gap: 6px">
                  <button
                    class="btn sm"
                    :disabled="state.player.busy && state.player.id === playKey(row)"
                    @click="playItem(row)"
                  >{{ state.player.id === playKey(row) ? '停止' : '播放' }}</button>
                  <button
                    class="btn sm"
                    :class="pendingDeleteId === playKey(row) ? 'danger' : 'ghost'"
                    @click="removeRow(row)"
                  >{{ pendingDeleteId === playKey(row) ? '确认删除？' : '删除' }}</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-else class="empty">
        还没有频道。<br />
        可以用「导入文件 / 剪贴板导入 / 粘贴文本」，或到「仓库管理」更新后「搜一搜」。
      </div>
    </section>

    <!-- 导出 -->
    <div v-if="exportOpen" class="mask" @click.self="exportOpen = false">
      <div class="dialog export-dialog">
        <h3>导出直播源</h3>
        <div class="row">
          <span class="label-strong">格式</span>
          <select v-model="exportFormat" class="input" style="width: 250px">
            <option value="m3u">m3u</option>
            <option value="m3u8">m3u8（UTF-8）</option>
            <option value="txt">txt（名称,地址 / #genre#）</option>
          </select>
          <label class="tiny"><input type="checkbox" v-model="exportOnlyOk" /> 仅导出可用源</label>
          <label class="tiny"><input type="checkbox" v-model="exportGrouped" /> 写入分组信息</label>
          <div class="spacer"></div>
          <span class="tiny muted">符合 {{ exportRows().length }} 条</span>
        </div>

        <div v-if="resolutionOptions.length" class="export-block">
          <div class="row">
            <span class="label-strong">分辨率</span>
            <button class="btn sm ghost" @click="exportResolutions = [...resolutionOptions]">全选</button>
            <button class="btn sm ghost" @click="exportResolutions = []">清空</button>
          </div>
          <div class="chip-row">
            <label v-for="r in resolutionOptions" :key="r" class="chip">
              <input v-model="exportResolutions" type="checkbox" :value="r" /> {{ r }}
              <span class="muted">({{ resolutionCounts[r] || 0 }})</span>
            </label>
          </div>
        </div>

        <div v-if="ipTypeOptions.length" class="export-block">
          <div class="row">
            <span class="label-strong">IP 类型</span>
            <button class="btn sm ghost" @click="exportIpTypes = ipTypeOptions.map((t) => t.name)">全选</button>
            <button class="btn sm ghost" @click="exportIpTypes = []">清空</button>
          </div>
          <div class="chip-row">
            <label v-for="t in ipTypeOptions" :key="t.name" class="chip">
              <input v-model="exportIpTypes" type="checkbox" :value="t.name" /> {{ t.name }}
              <span class="muted">({{ t.count }})</span>
            </label>
          </div>
        </div>

        <div class="export-block">
          <div class="row">
            <span class="label-strong">分组</span>
            <button class="btn sm ghost" @click="exportGroupNames = groupOptions.map((g) => g.name)">全选</button>
            <button class="btn sm ghost" @click="exportGroupNames = []">清空</button>
          </div>
          <div class="chip-row">
            <label v-for="g in groupOptions" :key="g.name" class="chip">
              <input v-model="exportGroupNames" type="checkbox" :value="g.name" /> {{ g.name }}
              <span class="muted">({{ g.count }})</span>
            </label>
          </div>
        </div>

        <div class="tiny muted" style="margin-top: 10px">
          m3u8 与 m3u 同为 UTF-8 文本清单；txt 使用「名称,地址」并在分组导出时写入「组名,#genre#」。
        </div>
        <div class="row" style="margin-top: 12px">
          <div class="spacer"></div>
          <button class="btn" @click="exportOpen = false">取消</button>
          <button class="btn" :disabled="exporting" @click="doExport('clip')">复制到剪贴板</button>
          <button class="btn primary" :disabled="exporting" @click="doExport('disk')">
            {{ exporting ? '导出中…' : '导出到磁盘' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 粘贴导入 -->
    <div v-if="pasteOpen" class="mask" @click.self="pasteOpen = false">
      <div class="dialog">
        <h3>粘贴直播源文本</h3>
        <textarea v-model="pasteText" placeholder="#EXTM3U&#10;#EXTINF:-1,CCTV-1&#10;http://..."></textarea>
        <div class="row">
          <div class="spacer"></div>
          <button class="btn" @click="pasteOpen = false">取消</button>
          <button class="btn primary" @click="importPaste">导入</button>
        </div>
      </div>
    </div>
  </div>
</template>
