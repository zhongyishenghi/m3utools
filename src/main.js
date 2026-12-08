import { createApp } from 'vue'
import App from './App.vue'
import './styles.css'
import { restore, state } from './store.js'

restore()

const app = createApp(App)
app.mount('#app')

// 播放器由主进程管理，窗口关闭时都会收到状态通知
if (window.m3utools.onPlayerState) {
  window.m3utools.onPlayerState((s) => {
    if (!s.playing && (!s.id || s.id === state.player.id)) {
      state.player.id = ''
      state.player.name = ''
      state.player.busy = false
    }
  })
}

// 主进程是设置的权威来源（存在 userData，不依赖浏览器存储）
;(async () => {
  try {
    const [info, settings] = await Promise.all([window.m3utools.info(), window.m3utools.getSettings()])
    state.info = info || {}
    state.settings = { ...state.settings, ...(settings || {}) }
  } catch (_) {}
})()
