// 组装可运行目录：用 npm 安装的 Electron 运行时，写入自己的应用、图标与 ffmpeg
// 用法：node scripts/assemble.mjs [--runtime <Electron 目录>]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DIST = path.join(ROOT, 'dist')
const OUT = path.join(ROOT, 'build')
const RES = path.join(OUT, 'resources')
const APP = path.join(RES, 'app')
const ASSETS = path.join(ROOT, 'assets')

const PRODUCT = 'M3U工具箱'
const EXE_NAME = PRODUCT + '.exe'

const argv = process.argv.slice(2)
const runtimeArgIdx = argv.indexOf('--runtime')
const NPM_ELECTRON = path.join(ROOT, 'node_modules', 'electron', 'dist')
const RUNTIME =
  runtimeArgIdx >= 0
    ? path.resolve(argv[runtimeArgIdx + 1])
    : process.env.M3UTOOLS_RUNTIME || NPM_ELECTRON

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.copyFileSync(src, dest)
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true })
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name)
    const d = path.join(dest, ent.name)
    if (ent.isDirectory()) copyDir(s, d)
    else copyFile(s, d)
  }
}

function ensureRuntime() {
  if (!fs.existsSync(RUNTIME)) {
    console.error('[assemble] 找不到 Electron 运行时：' + RUNTIME)
    console.error('  先运行 npm install，或用 --runtime <目录> 指定')
    process.exit(1)
  }
  const exe = fs.readdirSync(RUNTIME).find((f) => f.toLowerCase().endsWith('.exe'))
  if (!exe) {
    console.error('[assemble] 运行时目录里没有 .exe')
    process.exit(1)
  }
  // 复制 Electron 外壳（跳过 resources/build/backup），exe 稍后单独改名写入
  for (const ent of fs.readdirSync(RUNTIME, { withFileTypes: true })) {
    if (ent.name === 'resources' || ent.name === 'build' || ent.name === 'backup' || ent.name.startsWith('backup-')) continue
    const src = path.join(RUNTIME, ent.name)
    const dest = path.join(OUT, ent.name)
    if (ent.isDirectory()) {
      if (['locales'].includes(ent.name)) copyDir(src, dest)
    } else if (ent.isFile() && !ent.name.toLowerCase().endsWith('.exe')) {
      copyFile(src, dest)
    }
  }
  // 把主程序 exe 改成自己的产品名
  copyFile(path.join(RUNTIME, exe), path.join(OUT, EXE_NAME))
  return exe
}

function brandExe() {
  const target = path.join(OUT, EXE_NAME)
  const ico = path.join(ASSETS, 'app.ico')
  // rcedit 的 Node API 批量写 version-string 会在中文末尾留下多余的 NUL 字符，
  // 改用 CLI 逐项设置，稳定可靠。
  const cli = path.join(ROOT, 'node_modules', 'rcedit', 'bin', 'rcedit-x64.exe')
  if (!fs.existsSync(cli)) {
    console.warn('[assemble] 未找到 rcedit，跳过 exe 图标/版本信息写入')
    return
  }
  const pairs = [
    ['--set-version-string', 'CompanyName', 'Yisheng'],
    ['--set-version-string', 'FileDescription', PRODUCT],
    ['--set-version-string', 'ProductName', PRODUCT],
    ['--set-version-string', 'InternalName', 'm3utools'],
    ['--set-version-string', 'OriginalFilename', EXE_NAME],
    ['--set-version-string', 'LegalCopyright', 'Copyright (c) 2026 Yisheng. MIT License.'],
    ['--set-file-version', pkg.version],
    ['--set-product-version', pkg.version],
    ['--set-icon', ico]
  ]
  for (const args of pairs) {
    execFileSync(cli, [target, ...args], { stdio: 'ignore' })
  }
  console.log('[assemble] 已写入 exe 图标与产品信息')
}

function main() {
  if (!fs.existsSync(DIST)) {
    console.error('[assemble] 还没有 dist，先跑 npm run build')
    process.exit(1)
  }
  const ffmpegDir = path.join(ASSETS, 'ffmpeg')
  const hasFfmpeg = fs.existsSync(ffmpegDir) && ['ffmpeg.exe', 'ffprobe.exe', 'ffplay.exe']
    .every((f) => fs.existsSync(path.join(ffmpegDir, f)))
  if (!hasFfmpeg) {
    console.error('[assemble] 缺少 FFmpeg 组件：' + ffmpegDir)
    console.error('  先运行 npm run fetch:ffmpeg（或用 --zip 指定本地包）')
    process.exit(1)
  }
  ensureRuntime()

  // 清掉旧的 app 目录，避免残留
  fs.rmSync(APP, { recursive: true, force: true })
  fs.mkdirSync(APP, { recursive: true })

  copyDir(path.join(ROOT, 'electron'), path.join(APP, 'electron'))
  copyDir(DIST, path.join(APP, 'renderer'))
  // 窗口图标随应用打包
  copyFile(path.join(ASSETS, 'app.ico'), path.join(APP, 'assets', 'app.ico'))
  copyFile(path.join(ASSETS, 'app.png'), path.join(APP, 'assets', 'app.png'))
  // 自带 ffmpeg（ffprobe 探测引擎用）
  copyDir(ffmpegDir, path.join(RES, 'packages', 'exec', 'ffmpeg'))
  // 随程序附带第三方许可声明与 FFmpeg 的 LGPL/GPL 许可证全文
  copyFile(path.join(ROOT, 'THIRD-PARTY-NOTICES.md'), path.join(OUT, 'THIRD-PARTY-NOTICES.md'))
  for (const lic of ['LGPL-3.0.txt', 'GPL-3.0.txt']) {
    const src = path.join(ROOT, lic)
    if (fs.existsSync(src)) copyFile(src, path.join(OUT, lic))
  }

  const appPkg = {
    name: pkg.name,
    productName: PRODUCT,
    version: pkg.version,
    description: pkg.description,
    license: pkg.license,
    main: 'electron/main.cjs'
  }
  fs.writeFileSync(path.join(APP, 'package.json'), JSON.stringify(appPkg, null, 2))
  copyFile(path.join(ROOT, 'LICENSE'), path.join(APP, 'LICENSE'))

  fs.mkdirSync(path.join(RES, 'sources'), { recursive: true })

  brandExe()
  console.log('[assemble] 完成：' + OUT)
  console.log('  启动：' + path.join(OUT, EXE_NAME))
}

main()
