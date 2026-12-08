// 为 electron-builder 准备 staging 目录：把应用代码布局成与绿色版一致的结构
// 输出 _installer/app（进 asar）与 _installer/resources（extraResources）
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const STAGE = path.join(ROOT, '_installer')
const APP = path.join(STAGE, 'app')
const RES = path.join(STAGE, 'resources')

function rm(p) { fs.rmSync(p, { recursive: true, force: true }) }
function copyDir(src, dest) {
  if (!fs.existsSync(src)) throw new Error('缺少目录：' + src)
  fs.mkdirSync(dest, { recursive: true })
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name)
    const d = path.join(dest, e.name)
    if (e.isDirectory()) copyDir(s, d)
    else fs.copyFileSync(s, d)
  }
}

rm(STAGE)
fs.mkdirSync(APP, { recursive: true })
fs.mkdirSync(RES, { recursive: true })

// asar 内：electron/ 主进程代码、renderer/ 前端、package.json、assets、许可文本
copyDir(path.join(ROOT, 'electron'), path.join(APP, 'electron'))
copyDir(path.join(ROOT, 'dist'), path.join(APP, 'renderer'))
// assets 只放图标；ffmpeg 走 extraResources，避免重复打包进 asar
fs.mkdirSync(path.join(APP, 'assets'), { recursive: true })
for (const f of ['app.ico', 'app.png']) {
  fs.copyFileSync(path.join(ROOT, 'assets', f), path.join(APP, 'assets', f))
}
for (const f of ['LICENSE', 'THIRD-PARTY-NOTICES.md', 'LGPL-3.0.txt', 'GPL-3.0.txt']) {
  const src = path.join(ROOT, f)
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(APP, f))
}
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const appPkg = {
  name: pkg.name,
  productName: pkg.productName,
  version: pkg.version,
  description: pkg.description,
  license: pkg.license,
  main: 'electron/main.cjs'
}
fs.writeFileSync(path.join(APP, 'package.json'), JSON.stringify(appPkg, null, 2))

// extraResources：ffmpeg 二进制 + 空的 sources 目录
const ffmpegDir = path.join(ROOT, 'assets', 'ffmpeg')
if (!fs.existsSync(ffmpegDir) || !['ffprobe.exe', 'ffplay.exe'].every((f) => fs.existsSync(path.join(ffmpegDir, f)))) {
  console.error('[prepare-installer] 缺少 assets/ffmpeg 下的 ffprobe.exe / ffplay.exe，请先 npm run fetch:ffmpeg')
  process.exit(1)
}
copyDir(ffmpegDir, path.join(RES, 'packages', 'exec', 'ffmpeg'))
fs.mkdirSync(path.join(RES, 'sources'), { recursive: true })

console.log('[prepare-installer] staging 完成：' + STAGE)
