<script setup>
import { onMounted, watch } from 'vue'
import { state, toast } from '../store.js'

let timer = null
function persist() {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    try {
      const saved = await window.m3utools.setSettings({ ...state.settings })
      state.settings = { ...state.settings, ...saved }
    } catch (_) {}
  }, 250)
}

watch(() => state.settings, persist, { deep: true })

onMounted(async () => {
  try {
    state.settings = { ...state.settings, ...(await window.m3utools.getSettings()) }
    state.info = { ...state.info, ...(await window.m3utools.info()) }
  } catch (_) {}
})

function resetDefaults() {
  state.settings = {
    updateHours: 24,
    concurrency: 20,
    timeout: 5,
    engine: 'http',
    ipv6: false,
    filterForeign: true
  }
  toast('已恢复默认设置', 'ok')
}

function clearList() {
  if (!state.list.length) {
    toast('列表已经是空的')
    return
  }
  if (!window.confirm(`确定清空 ${state.list.length} 条频道？`)) return
  state.list = []
  toast('已清空', 'ok')
}
</script>

<template>
  <div class="page">
    <section class="panel">
      <div class="row" style="margin-bottom: 4px">
        <span class="label-strong" style="font-size: 14px">检测与仓库</span>
        <div class="spacer"></div>
        <button class="btn sm" @click="resetDefaults">恢复默认</button>
      </div>

      <div class="field">
        <div class="field-label">仓库更新间隔</div>
        <input
          v-model.number="state.settings.updateHours"
          type="number"
          min="1"
          max="720"
          class="input"
          style="width: 90px"
        />
        <span class="field-hint">小时（1–720）。点「更新仓库」永远立即拉取，不受此限制。</span>
      </div>

      <div class="field">
        <div class="field-label">检测并发数</div>
        <input
          v-model.number="state.settings.concurrency"
          type="number"
          min="1"
          max="100"
          class="input"
          style="width: 90px"
        />
        <span class="field-hint">建议 10–30；过大容易被源站限速。</span>
      </div>

      <div class="field">
        <div class="field-label">单个超时</div>
        <input
          v-model.number="state.settings.timeout"
          type="number"
          min="1"
          max="60"
          class="input"
          style="width: 90px"
        />
        <span class="field-hint">秒。ffprobe 探测会在低于 10 秒时自动放宽到 10 秒（首次握手较慢）。</span>
      </div>

      <div class="field">
        <div class="field-label">检测方式</div>
        <select v-model="state.settings.engine" class="input" style="width: 150px">
          <option value="http">HTTP 探测（快）</option>
          <option value="ffmpeg">ffprobe 探测（准）</option>
        </select>
        <span class="field-hint">
          HTTP 探测成功后会异步补取分辨率；ffprobe 探测能同时读到编码 / 帧率，但更慢，需要程序目录下有 ffmpeg 包。
        </span>
      </div>

      <div class="field">
        <div class="field-label">IPv6 源</div>
        <label class="row" style="gap: 6px">
          <input v-model="state.settings.ipv6" type="checkbox" />
          <span class="field-hint">在搜索与检测中包含 IPv6 地址的源</span>
        </label>
      </div>

      <div class="field">
        <div class="field-label">过滤外国频道</div>
        <label class="row" style="gap: 6px">
          <input v-model="state.settings.filterForeign" type="checkbox" />
          <span class="field-hint">导入 / 搜索时丢弃 CNN、BBC 等非大陆港澳台频道</span>
        </label>
      </div>

      <div class="field">
        <div class="field-label">检测列表</div>
        <button class="btn sm danger" @click="clearList">清空列表</button>
        <span class="field-hint">当前 {{ state.list.length }} 条，列表保存在本机，不上传任何服务器。</span>
      </div>
    </section>

    <section class="panel">
      <div class="row" style="margin-bottom: 8px">
        <span class="label-strong" style="font-size: 14px">运行信息</span>
      </div>
      <div class="kv">
        <b>版本</b><span>{{ state.info.version || '-' }}</span>
        <b>搜索服务</b><span>http://127.0.0.1:{{ state.info.searchPort || 8765 }}/api/tv</span>
        <b>仓库目录</b><span class="tiny">{{ state.info.sourcesDir || '-' }}</span>
        <b>数据目录</b><span class="tiny">{{ state.info.userData || '-' }}</span>
        <b>ffprobe</b><span class="tiny">{{ state.info.ffprobe || '未找到（可用 HTTP 探测）' }}</span>
      </div>
    </section>
  </div>
</template>
