// 按需下载 LGPL 版 FFmpeg（BtbN 官方构建）到 assets/ffmpeg/。
// 仓库不跟踪二进制，克隆后先跑：npm run fetch:ffmpeg
// 用法：node scripts/fetch-ffmpeg.mjs [--force] [--zip <本地 zip 路径>]
//   --force      即使已有文件也重新下载覆盖
//   --zip        使用本地已下载的 zip（离线 / 网络不通时）
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import https from 'node:https'
import crypto from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const TARGET = path.join(ROOT, 'assets', 'ffmpeg')
const ZIP_NAME = 'ffmpeg-master-latest-win64-lgpl-shared.zip'
const BASE = 'https://github.com/FFmpeg-Builds/FFmpeg-Builds/releases/download/latest/'
const ZIP_URL = BASE + ZIP_NAME
const SUM_URL = BASE + 'checksums.sha256'
const EXES = ['ffmpeg.exe', 'ffprobe.exe', 'ffplay.exe']

const argv = process.argv.slice(2)
const force = argv.includes('--force')
const zipIdx = argv.indexOf('--zip')
const localZip = zipIdx >= 0 ? path.resolve(argv[zipIdx + 1]) : null

function complete() {
  if (!fs.existsSync(TARGET)) return false
  const files = fs.readdirSync(TARGET)
  return EXES.every((f) => files.includes(f)) && files.some((f) => f.endsWith('.dll'))
}

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'm3utools-build-fetch' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        if (redirects >= 5) return reject(new Error('重定向次数过多'))
        return download(res.headers.location, dest, redirects + 1).then(resolve, reject)
      }
      if (res.statusCode !== 200) {
        res.resume()
        return reject(new Error('HTTP ' + res.statusCode + '：' + url))
      }
      const tmp = dest + '.part'
      const out = fs.createWriteStream(tmp)
      let bytes = 0
      res.on('data', (chunk) => {
        bytes += chunk.length
        process.stdout.write('\r下载中 ' + (bytes / 1048576).toFixed(1) + ' MB')
      })
      res.pipe(out)
      out.on('finish', () => {
        out.close()
        process.stdout.write('\n')
        fs.renameSync(tmp, dest)
        resolve()
      })
      out.on('error', reject)
    }).on('error', reject)
  })
}

function extract(zip, dir) {
  fs.mkdirSync(dir, { recursive: true })
  if (process.platform === 'win32') {
    execFileSync('powershell', [
      '-NoProfile', '-Command',
      'Expand-Archive -LiteralPath "' + zip + '" -DestinationPath "' + dir + '" -Force'
    ], { stdio: 'inherit' })
  } else {
    execFileSync('tar', ['-xf', zip, '-C', dir], { stdio: 'inherit' })
  }
}

function collect(dir, found = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name)
    if (ent.isDirectory()) collect(p, found)
    else if (/\.(exe|dll)$/i.test(ent.name)) found.push(p)
  }
  return found
}

async function main() {
  if (complete() && !force && !localZip) {
    console.log('[ffmpeg] 已存在且完整，跳过（需要覆盖请加 --force）')
    return
  }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'm3u-ffmpeg-'))
  const zip = localZip || path.join(tmp, ZIP_NAME)
  try {
    if (localZip) {
      console.log('[ffmpeg] 使用本地 zip：' + zip)
    } else {
      console.log('[ffmpeg] 下载 ' + ZIP_URL)
      await download(ZIP_URL, zip)
      // 校验 sha256（BtbN 随 release 提供 checksums.sha256）
      try {
        const sumFile = path.join(tmp, 'checksums.sha256')
        await download(SUM_URL, sumFile)
        const line = fs.readFileSync(sumFile, 'utf8').split(/\r?\n/)
          .find((s) => s.trim().endsWith(ZIP_NAME))
        const expected = line && line.trim().split(/\s+/)[0]
        const actual = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex')
        if (!expected) console.warn('[ffmpeg] checksums 中未找到该文件，跳过校验')
        else if (expected.toLowerCase() !== actual.toLowerCase()) {
          throw new Error('sha256 校验失败（ release 已更新？请重试或用 --zip 指定本地文件）')
        } else console.log('[ffmpeg] sha256 校验通过')
      } catch (e) {
        if (String(e.message).includes('sha256 校验失败')) throw e
        console.warn('[ffmpeg] 无法获取 checksums，跳过校验：' + e.message)
      }
    }
    console.log('[ffmpeg] 解压…')
    extract(zip, path.join(tmp, 'unzipped'))
    const files = collect(path.join(tmp, 'unzipped'))
    const picked = files.filter((f) => {
      const n = path.basename(f).toLowerCase()
      return EXES.includes(n) || n.endsWith('.dll')
    })
    if (!EXES.every((e) => picked.some((p) => path.basename(p).toLowerCase() === e)) || !picked.some((p) => p.endsWith('.dll'))) {
      throw new Error('解压后没找到完整的 ffmpeg / ffprobe / ffplay + dll')
    }
    fs.mkdirSync(TARGET, { recursive: true })
    // 覆盖前清掉旧版本 exe/dll，防止新旧版本混装
    for (const f of fs.readdirSync(TARGET)) {
      if (/\.(exe|dll)$/i.test(f)) fs.rmSync(path.join(TARGET, f), { force: true })
    }
    for (const f of picked) fs.copyFileSync(f, path.join(TARGET, path.basename(f)))
    console.log('[ffmpeg] 完成：' + TARGET)
    console.log('[ffmpeg] 来源：FFmpeg-Builds LGPL shared 构建（LGPL v3），详见 THIRD-PARTY-NOTICES.md')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

main().catch((e) => {
  console.error('[ffmpeg] 失败：' + e.message)
  console.error('  可手动下载 ' + ZIP_URL + ' 后用 --zip <路径> 指定本地文件')
  process.exit(1)
})
