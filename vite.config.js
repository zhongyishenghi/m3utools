import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// Electron 里用 file:// 加载，base 必须是相对路径
export default defineConfig({
  base: './',
  plugins: [vue()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 900
  },
  server: { port: 5273 }
})
