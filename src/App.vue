<script setup>
import { computed } from 'vue'
import { state } from './store.js'
import CheckView from './views/Check.vue'
import SourcesView from './views/Sources.vue'
import SettingsView from './views/Settings.vue'
import AboutView from './views/About.vue'

const NAV = [
  { key: 'check', label: '检测' },
  { key: 'sources', label: '仓库管理' },
  { key: 'settings', label: '系统设置' },
  { key: 'about', label: '关于' }
]

const current = computed(() => {
  if (state.view === 'sources') return SourcesView
  if (state.view === 'settings') return SettingsView
  if (state.view === 'about') return AboutView
  return CheckView
})

function go(key) {
  state.view = key
}
</script>

<template>
  <div class="layout">
    <aside class="sidebar">
      <img class="logo-img" src="./assets/app.png" alt="M3U工具箱" />
      <button
        v-for="item in NAV"
        :key="item.key"
        class="nav-item"
        :class="{ active: state.view === item.key }"
        @click="go(item.key)"
      >
        <svg v-if="item.key === 'check'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 5h16M4 12h16M4 19h10" stroke-linecap="round" />
        </svg>
        <svg v-else-if="item.key === 'sources'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <ellipse cx="12" cy="5" rx="8" ry="3" />
          <path d="M4 5v6c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 11v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" stroke-linecap="round" />
        </svg>
        <svg v-else-if="item.key === 'settings'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 0 1 0-4 1.7 1.7 0 0 0 1.4-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4.6a2 2 0 0 1 4 0 1.7 1.7 0 0 0 2.9 1.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 0 1 0 4z" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" stroke-linecap="round" />
        </svg>
        <span>{{ item.label }}</span>
      </button>
      <div class="sidebar-foot">v{{ state.info.version || '2.0' }}<br />MIT</div>
    </aside>

    <main class="main">
      <component :is="current" />
    </main>

    <div v-if="state.toast" class="toast" :class="state.toast.type">{{ state.toast.message }}</div>
  </div>
</template>
