<script setup>
import { computed, onMounted, ref } from 'vue'
import { state, toast, addItems } from '../store.js'

const items = ref([])
const loading = ref(false)
const updating = ref(false)
const done = ref(0)
const total = ref(0)
const text = ref('')
const importing = ref('')
const addOpen = ref(false)
const addForm = ref({ repo: '', desc: '', url: '', file: '' })
const adding = ref(false)

const pct = computed(() => (total.value ? Math.round((done.value / total.value) * 100) : 0))
const readyCount = computed(() => items.value.filter((i) => i.ready).length)

onMounted(async () => {
  await refresh()
  window.m3utools.onSourcesProgress((p) => {
    if (!p) return
    done.value = p.done || 0
    total.value = p.total || 0
    if (p.phase === 'file') text.value = `正在下载 ${p.file}（${p.done}/${p.total}）`
    else if (p.phase === 'begin') text.value = '开始更新仓库…'
    else if (p.phase === 'done') text.value = '更新完成'
  })
})

async function refresh() {
  loading.value = true
  try {
    items.value = (await window.m3utools.listSources()) || []
  } finally {
    loading.value = false
  }
}

async function update() {
  if (updating.value) return
  updating.value = true
  done.value = 0
  total.value = 0
  text.value = '开始更新仓库…'
  try {
    const r = await window.m3utools.updateSources({ force: true, hours: state.settings.updateHours })
    if (r && r.ok > 0) toast(`仓库已更新 ${r.ok}/${r.total}`, 'ok')
    else if (r && r.skipped) toast('正在更新中', 'bad')
    else toast('更新失败，检查网络后重试', 'bad')
    await refresh()
  } finally {
    updating.value = false
  }
}

async function importOne(file) {
  importing.value = file
  try {
    const r = await window.m3utools.importSources([file])
    if (r && r.missing && r.missing.length) {
      toast('这些仓库还没下载，请先在首页「更新仓库」再导入', 'bad')
      return
    }
    const n = addItems(r.items || [])
    toast(n ? `已导入 ${n} 条到检测列表` : '没有解析到可用频道', n ? 'ok' : 'bad')
  } finally {
    importing.value = ''
  }
}

async function importAll() {
  if (!readyCount.value) {
    toast('还没有仓库被下载，请先点「更新仓库」', 'bad')
    return
  }
  if (!window.confirm(`将把 ${readyCount.value} 个已下载仓库的频道全部导入检测列表（条数较多，之后检测会比较久），继续？`)) return
  importing.value = '__all__'
  try {
    const r = await window.m3utools.importSources([])
    if (r && r.missing && r.missing.length && !(r.items || []).length) {
      toast('这些仓库还没下载，请先在首页「更新仓库」再导入', 'bad')
      return
    }
    const n = addItems(r.items || [])
    toast(n ? `已导入 ${n} 条，去检测页看看` : '没有可导入的频道', n ? 'ok' : 'bad')
    if (n) state.view = 'check'
  } finally {
    importing.value = ''
  }
}

async function addRepo() {
  if (adding.value) return
  if (!addForm.value.url.trim()) {
    toast('请填写仓库 raw 地址', 'bad')
    return
  }
  adding.value = true
  try {
    // 展开成普通对象：Vue 的 reactive proxy 无法被 Electron IPC 结构化克隆
    const r = await window.m3utools.addSource({
      url: addForm.value.url,
      repo: addForm.value.repo,
      desc: addForm.value.desc,
      file: addForm.value.file
    })
    if (r && r.ok) {
      toast(`已添加仓库 ${r.item.file}，点「更新仓库」即可下载`, 'ok')
      addOpen.value = false
      addForm.value = { repo: '', desc: '', url: '', file: '' }
      await refresh()
    } else {
      toast((r && r.error) || '添加失败', 'bad')
    }
  } catch (err) {
    toast('添加失败：' + (err.message || err), 'bad')
  } finally {
    adding.value = false
  }
}

async function removeRepo(it) {
  if (!window.confirm(`确定删除仓库「${it.repo}」？\n已下载的源文件和检测列表中的引用不会自动清除。`)) return
  try {
    const r = await window.m3utools.removeSource(it.file)
    if (r && r.ok) {
      toast(`已删除仓库 ${it.file}`, 'ok')
      await refresh()
    } else {
      toast((r && r.error) || '删除失败', 'bad')
    }
  } catch (err) {
    toast('删除失败：' + (err.message || err), 'bad')
  }
}

function kb(size) {
  if (!size) return '未下载'
  return (size / 1024).toFixed(0) + ' KB'
}
</script>

<template>
  <div class="page">
    <section class="panel">
      <div class="row">
        <span class="label-strong" style="font-size: 14px">内置直播源仓库</span>
        <span class="tiny muted">已下载 {{ readyCount }} / {{ items.length }}</span>
        <div class="spacer"></div>
        <button class="btn primary" :disabled="updating" @click="update">
          {{ updating ? '更新中…' : '更新仓库' }}
        </button>
        <button class="btn" :disabled="importing === '__all__' || !readyCount" @click="importAll">
          {{ importing === '__all__' ? '导入中…' : '一键导入全部' }}
        </button>
      </div>
      <div class="row" style="margin-top: 8px">
        <span class="tiny muted">
          这些仓库都是公开的 GitHub 项目，本工具只负责下载与解析；仓库内容与可用性由各仓库作者维护。
        </span>
        <div class="spacer"></div>
        <button class="btn" @click="addOpen = true">添加仓库</button>
      </div>
      <div v-if="updating || text" class="progress-line">
        <div class="bar"><i :style="{ width: pct + '%' }"></i></div>
        <span class="tiny muted" style="min-width: 200px">{{ text }}</span>
      </div>
    </section>

    <section style="margin-top: 12px">
      <div class="grid-cards">
        <div v-for="it in items" :key="it.file" class="card">
          <div class="card-title">
            {{ it.repo }}
            <span class="pill" :class="it.ready ? 'ok' : ''">{{ it.ready ? '已下载' : '未下载' }}</span>
          </div>
          <div class="card-desc">{{ it.desc }}</div>
          <div class="card-foot">
            <span class="card-file">{{ it.file }}</span>
            <span class="pill" v-if="!it.builtin" style="margin-left:6px">自定义</span>
            <span class="tiny muted">{{ kb(it.size) }}</span>
            <div class="spacer"></div>
            <button
              v-if="!it.builtin"
              class="btn sm danger"
              :disabled="importing === it.file"
              @click="removeRepo(it)"
              title="删除该自定义仓库"
            >删除</button>
            <button
              class="btn sm"
              :disabled="!it.ready || importing === it.file"
              @click="importOne(it.file)"
            >
              {{ importing === it.file ? '导入中…' : '导入' }}
            </button>
          </div>
        </div>
      </div>
      <div v-if="!items.length && !loading" class="empty">没有取到仓库列表</div>
    </section>

    <!-- 添加仓库弹窗 -->
    <div v-if="addOpen" class="mask" @click.self="addOpen = false">
      <div class="dialog">
        <h3>添加自定义仓库</h3>
        <p class="tiny muted" style="margin: 0 0 8px">添加后点「更新仓库」即可下载；自定义仓库可删除，内置仓库不可删。推荐仓库地址见项目 README。</p>
        <input v-model="addForm.url" class="input" style="width:100%" placeholder="仓库 raw 地址：https://raw.githubusercontent.com/xxx/yyy/main/list.m3u" />
        <div class="row" style="margin-top: 8px">
          <input v-model="addForm.repo" class="input" style="flex:1" placeholder="名称（可留空）" />
          <input v-model="addForm.desc" class="input" style="flex:1" placeholder="说明（可留空）" />
        </div>
        <div class="row" style="margin-top: 8px">
          <input v-model="addForm.file" class="input" style="flex:1" placeholder="保存文件名（可留空，自动推导）" />
        </div>
        <div class="row" style="margin-top: 12px">
          <div class="spacer"></div>
          <button class="btn" @click="addOpen = false">取消</button>
          <button class="btn primary" :disabled="adding" @click="addRepo">{{ adding ? '添加中…' : '添加' }}</button>
        </div>
      </div>
    </div>
  </div>
</template>
