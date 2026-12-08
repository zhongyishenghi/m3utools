<script setup>
import { computed, ref } from 'vue'
import { state } from '../store.js'

const version = computed(() => state.info.version || '2.0')
const checking = ref(false)
const updateResult = ref(null)

async function checkUpdate() {
  if (checking.value) return
  checking.value = true
  updateResult.value = null
  try {
    updateResult.value = await window.m3utools.checkUpdate()
  } catch (e) {
    updateResult.value = { ok: false, error: '检查失败：' + (e.message || '未知错误') }
  } finally {
    checking.value = false
  }
}

function openRelease() {
  if (updateResult.value?.url) window.m3utools.openExternal(updateResult.value.url)
}
</script>

<template>
  <div class="page">
    <section class="panel about scroll-y" style="max-height: calc(100vh - 96px)">
      <!-- 品牌头 -->
      <div class="brand">
        <img class="brand-logo" src="../assets/app.png" alt="M3U工具箱" />
        <div>
          <h1 class="brand-name">M3U工具箱</h1>
          <p class="brand-sub">M3U 直播源的整理、检测与搜索工具</p>
          <p class="tiny muted">版本 v{{ version }} · MIT 开源 · 完全离线运行</p>
          <div class="update-box">
            <button class="btn sm" :disabled="checking" @click="checkUpdate">
              {{ checking ? '检查中…' : '检查更新' }}
            </button>
            <span v-if="updateResult && updateResult.ok && updateResult.hasUpdate" class="update-msg has-new">
              发现新版本 v{{ updateResult.latest }}
              <a href="#" @click.prevent="openRelease">前往下载 →</a>
            </span>
            <span v-else-if="updateResult && updateResult.ok" class="update-msg ok">已是最新版本</span>
            <span v-else-if="updateResult" class="update-msg err">{{ updateResult.error }}</span>
            <span v-else class="update-msg muted">手动检查，不上传任何数据</span>
          </div>
        </div>
      </div>

      <h2>这是什么</h2>
      <p>
        <b>M3U工具箱</b> 是一款桌面端 M3U 工具：把直播源清单（m3u / m3u8 / txt）导入列表，
        批量检测哪些地址可用、响应多快、分辨率与编码如何，再把可用的源导出成一份新的 m3u 文件。
        它还能搜索你自行添加的公开仓库，按频道名快速找到源地址。
      </p>
      <div class="notice">
        本软件<b>只处理源头文件</b>：不提供任何直播内容、不转播音视频；内置的 ffplay 仅用于预览你自己导入的源。
        程序完全在你的本机运行，不上传你的检测数据，也不需要注册或登录。
      </div>

      <h2>主要功能</h2>
      <ol>
        <li><b>导入</b>：文件选择、剪贴板、直接粘贴文本，支持 m3u / m3u8 / txt（含「名称,地址」格式）。</li>
        <li><b>检测</b>：HTTP 响应头探测与 ffprobe 真实解码探测两种引擎，可调并发与超时；可用源会自动补取视频分辨率，随时停止、重检全部。</li>
        <li><b>列表管理</b>：双击重命名、删除、去重、删除失败、清空，状态自动保存在本机。</li>
        <li><b>导出</b>：支持 m3u / m3u8 / txt 三种格式，可按分辨率与分组筛选，按央视 / 卫视 / 省内 / 地方 / 港澳台等分组导出。</li>
        <li><b>播放</b>：检测列表与搜索结果均可一键预览，用 ffplay 打开独立播放窗口，可随时停止。</li>
        <li><b>搜索</b>：已添加仓库的本地索引，支持中文别名（央视 / 湖南 / 卫视）与按来源搜索（大陆 / 港澳）。</li>
        <li><b>仓库管理</b>：一键更新仓库、单个或全部导入检测列表，并支持自行添加、删除自定义仓库。</li>
      </ol>

      <h2>快速上手</h2>
      <ol>
        <li>到「仓库管理」添加你需要的仓库（推荐地址见项目 README），再点「更新仓库」下载到本地。</li>
        <li>回到「检测」页，用「搜一搜」按频道名查找，或直接导入自己的 m3u 文件。</li>
        <li>点「开始检测」，等待结果后可点每行「播放」预览，或「导出 m3u」交给任意播放器使用。</li>
      </ol>

      <h2>隐私与安全</h2>
      <ul>
        <li>所有数据（列表、设置、仓库）都保存在本机，不上传、不联网上报。</li>
        <li>搜索服务内置于程序（<code>http://127.0.0.1:8765/api/tv</code>），只监听本机回环地址。</li>
        <li>Electron 侧关闭 nodeIntegration、开启 webSecurity，进程隔离并只暴露必要接口。</li>
      </ul>

      <h2>技术说明</h2>
      <p class="tiny">
        基于 Vue 3 + Vite + Electron 构建，源码以 MIT 协议开放。程序不内置任何直播源地址；
        你添加的仓库均为公开 GitHub 项目，其版权与内容由各自作者所有。
        探测与预览播放使用 FFmpeg 项目的 ffprobe / ffplay（LGPL 构建，随附其授权文件）。
      </p>

      <h2>免责声明</h2>
      <p class="tiny muted">
        本工具仅用于整理、检测用户自行提供的直播源文件，不存储、不转播任何音视频内容。
        请仅将检测结果用于合法用途，并遵守你所在地区的法律法规与各源站的条款。
        软件按 MIT 协议「按现状」提供，不对源的可用性与合法性作任何担保。
      </p>

      <div class="row" style="margin-top: 14px">
        <button class="btn" @click="state.view = 'sources'">添加仓库 →</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.update-box {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 10px;
}
.update-msg {
  font-size: 12px;
}
.update-msg.ok { color: #2e7d32; }
.update-msg.err { color: #b3261e; }
.update-msg.has-new { color: #f0821e; font-weight: 600; }
.update-msg a {
  color: #f0821e;
  text-decoration: underline;
  margin-left: 4px;
  cursor: pointer;
}
</style>
