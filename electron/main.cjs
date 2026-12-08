// M3U工具箱 —— 主进程（MIT，无任何第三方闭源代码）
const { app, BrowserWindow, ipcMain, dialog, shell, clipboard, session } = require('electron');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { URL } = require('url');

const { SOURCES, BUILTIN_FILES, loadCustom, saveCustom, allSources, customPath } = require('./sources.cjs');
const { parseM3uText, isStreamUrl } = require('./m3u.cjs');
const { httpProbe, ffprobeProbe, findFfprobe, cancel, cancelAll } = require('./probe.cjs');
const { search, ensureIndex } = require('./search.cjs');
const { checkUpdate } = require('./update.cjs');

app.setName('m3utools');

const APP_DIR = __dirname;
const APP_ROOT = path.dirname(APP_DIR); // resources/app
const RESOURCE_ROOT = path.dirname(APP_ROOT); // resources
const USER_DIR = app.getPath('userData');

// 内部标识由 yisheng-m3u 改为 m3utools：首次运行时把旧用户数据迁过来
function migrateLegacyUserData() {
  const oldDir = path.join(path.dirname(USER_DIR), 'yisheng-m3u');
  if (oldDir === USER_DIR) return;
  for (const name of ['store.json', 'custom-sources.json', 'sources-updated.txt']) {
    const from = path.join(oldDir, name);
    const to = path.join(USER_DIR, name);
    try {
      if (!fs.existsSync(to) && fs.existsSync(from)) fs.copyFileSync(from, to);
    } catch (_) {}
  }
}
migrateLegacyUserData();

const SOURCES_DIR = process.env.M3UTOOLS_SOURCES_DIR
  ? process.env.M3UTOOLS_SOURCES_DIR
  : path.join(RESOURCE_ROOT, 'sources');
const STORE_FILE = path.join(USER_DIR, 'store.json');
const STAMP_FILE = path.join(USER_DIR, 'sources-updated.txt');
const LOG_FILE = path.join(USER_DIR, 'main.log');

const DEFAULTS = {
  updateHours: 24,
  concurrency: 20,
  timeout: 5,
  engine: 'http', // http | ffmpeg
  ipv6: false,
  filterForeign: true
};

// ---------- 日志 ----------
function log(msg) {
  try {
    fs.appendFileSync(LOG_FILE, new Date().toISOString() + ' ' + msg + '\n');
  } catch (_) {}
}
process.on('uncaughtException', (err) => log('UNCAUGHT ' + ((err && err.stack) || err)));

// ---------- 设置 ----------
let store = {};
try {
  store = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')) || {};
} catch (_) {
  store = {};
}
function saveStore() {
  try {
    fs.mkdirSync(path.dirname(STORE_FILE), { recursive: true });
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2));
  } catch (_) {}
}
function getSettings() {
  const out = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) {
    if (store[k] !== undefined) out[k] = store[k];
  }
  out.updateHours = Math.min(720, Math.max(1, Math.round(Number(out.updateHours) || 24)));
  out.concurrency = Math.min(100, Math.max(1, Math.round(Number(out.concurrency) || 20)));
  out.timeout = Math.min(60, Math.max(1, Math.round(Number(out.timeout) || 5)));
  out.engine = out.engine === 'ffmpeg' ? 'ffmpeg' : 'http';
  out.ipv6 = !!out.ipv6;
  out.filterForeign = out.filterForeign !== false;
  return out;
}
function setSettings(patch) {
  const cur = getSettings();
  const next = { ...cur, ...(patch || {}) };
  store = { ...store, ...next };
  saveStore();
  return getSettings();
}

// ---------- 仓库下载与更新 ----------
let updating = false;

function sendProgress(payload) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('sources:progress', payload);
  }
}

function fetchBuffer(rawUrl, timeoutMs, redirects) {
  return new Promise((resolve, reject) => {
    let u;
    try {
      u = new URL(rawUrl);
    } catch (err) {
      reject(err);
      return;
    }
    const lib = u.protocol === 'https:' ? require('https') : http;
    const req = lib.get(
      {
        protocol: u.protocol,
        hostname: u.hostname,
        port: u.port || undefined,
        path: u.pathname + u.search,
        rejectUnauthorized: false,
        headers: { 'User-Agent': 'm3utools/2.0' }
      },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && (redirects || 0) < 5) {
          res.resume();
          resolve(fetchBuffer(new URL(res.headers.location, u).href, timeoutMs, (redirects || 0) + 1));
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks)));
        res.on('error', reject);
      }
    );
    req.setTimeout(timeoutMs || 30000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function currentSources() {
  return allSources(USER_DIR);
}

function sourceStatus() {
  return currentSources().map((s) => {
    const file = path.join(SOURCES_DIR, s.file);
    let size = 0;
    let mtime = 0;
    try {
      const st = fs.statSync(file);
      size = st.size;
      mtime = st.mtimeMs;
    } catch (_) {}
    return { ...s, size, mtime, ready: size > 1024 };
  });
}

async function updateSources(opts) {
  const force = !(opts && opts.force === false);
  const hours = Math.min(720, Math.max(1, Math.round(Number(opts && opts.hours) || 24)));
  const sources = currentSources();
  const total = sources.length;

  if (updating) return { ok: 0, total, skipped: true, reason: 'running' };

  if (!force) {
    try {
      const last = Number(fs.readFileSync(STAMP_FILE, 'utf8').trim() || 0);
      if (last > 0 && Date.now() - last < hours * 3600 * 1000) {
        return { ok: 0, total, skipped: true, reason: 'recent' };
      }
    } catch (_) {}
  }

  updating = true;
  log('UPDATE_BEGIN' + (force ? ' force' : ' auto'));
  sendProgress({ done: 0, total, file: '', ok: false, phase: 'begin' });

  let ok = 0;
  let done = 0;
  const failed = [];
  try {
    fs.mkdirSync(SOURCES_DIR, { recursive: true });
  } catch (_) {}

  for (const s of sources) {
    let success = false;
    try {
      const buf = await fetchBuffer(s.url, 30000);
      if (buf.length < 1024) throw new Error('too small ' + buf.length);
      if (!buf.toString('utf8').includes('#EXTM3U')) throw new Error('not m3u');
      const tmp = path.join(SOURCES_DIR, s.file + '.tmp');
      fs.writeFileSync(tmp, buf);
      fs.renameSync(tmp, path.join(SOURCES_DIR, s.file));
      ok++;
      success = true;
      log('UPDATE_OK ' + s.file + ' ' + buf.length);
    } catch (err) {
      failed.push({ file: s.file, error: String((err && err.message) || err) });
      log('UPDATE_FAIL ' + s.file + ' ' + ((err && err.message) || err));
      try {
        fs.rmSync(path.join(SOURCES_DIR, s.file + '.tmp'), { force: true });
      } catch (_) {}
    }
    done++;
    sendProgress({ done, total, file: s.file, ok: success, phase: 'file' });
  }

  if (ok > 0) {
    try {
      fs.writeFileSync(STAMP_FILE, String(Date.now()));
    } catch (_) {}
    ensureIndex(SOURCES_DIR);
  }
  updating = false;
  log('UPDATE_DONE ok=' + ok + '/' + total);
  sendProgress({ done: total, total, file: '', ok: ok > 0, phase: 'done' });
  return { ok, total, skipped: false, failed };
}

function importSources(files) {
  const allFiles = currentSources().map((s) => s.file);
  const wanted = Array.isArray(files) && files.length ? files.filter((f) => allFiles.includes(f)) : allFiles;
  const items = [];
  const missing = [];
  const invalid = [];
  for (const file of wanted) {
    const abs = path.join(SOURCES_DIR, file);
    if (!fs.existsSync(abs)) {
      missing.push(file);
      continue;
    }
    const parsed = parseM3uText(fs.readFileSync(abs, 'utf8'), '@' + file.replace(/\.(m3u|m3u8|txt)$/i, ''), {
      filterForeign: getSettings().filterForeign
    });
    if (!parsed.items.length) invalid.push(file);
    items.push(...parsed.items);
  }
  log('IMPORT files=' + wanted.length + ' items=' + items.length + ' missing=' + missing.length);
  return { items, missing, invalid, total: items.length };
}

// ---------- 本地搜索服务（兼容 http://127.0.0.1:8765/api/tv） ----------
const SEARCH_PORT = 8765;
function startSearchServer() {
  const server = http.createServer((req, res) => {
    const headers = {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': '*'
    };
    if (req.method === 'OPTIONS') {
      res.writeHead(204, headers);
      res.end();
      return;
    }
    let u;
    try {
      u = new URL(req.url, 'http://127.0.0.1');
    } catch (_) {
      res.writeHead(400, headers);
      res.end('{}');
      return;
    }
    if (u.pathname.replace(/\/$/, '') === '/api/update') {
      updateSources({ force: true, hours: getSettings().updateHours }).then((r) => {
        res.writeHead(200, headers);
        res.end(JSON.stringify({ code: 0, data: r }));
      });
      return;
    }
    if (u.pathname.replace(/\/$/, '') !== '/api/tv') {
      res.writeHead(404, headers);
      res.end(JSON.stringify({ code: 404, msg: 'not found', data: [] }));
      return;
    }
    const keyword = (u.searchParams.get('tvName') || '').trim();
    const ipv6 = u.searchParams.get('isIpv6') === '1';
    const r = search(SOURCES_DIR, keyword, { ipv6 });
    const body = Buffer.from(JSON.stringify({ code: 0, msg: null, data: r.data, total: r.total }), 'utf8');
    headers['Content-Length'] = String(body.length);
    res.writeHead(200, headers);
    res.end(body);
  });
  server.on('error', (err) => log('SEARCH_SERVER_ERROR ' + err.message));
  server.listen(SEARCH_PORT, '127.0.0.1', () => log('SEARCH_SERVER ' + SEARCH_PORT));
  return server;
}

// ---------- 播放（沿用旧版：ffprobe 预检 + ffplay 播放） ----------
function findPlayerBin(name) {
  const file = process.platform === 'win32' ? name + '.exe' : name;
  const bundled = path.join(RESOURCE_ROOT, 'packages', 'exec', 'ffmpeg', file);
  try {
    if (fs.existsSync(bundled)) return bundled;
  } catch (_) {}
  return file; // 退回 PATH，找不到时由 spawn 报错
}

let playing = null; // { id, child }

function broadcastPlayerState(payload) {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send('player:state', payload);
  }
}

function stopPlayback() {
  if (!playing) return false;
  const cur = playing;
  playing = null;
  try {
    cur.child.kill();
  } catch (_) {}
  broadcastPlayerState({ id: cur.id, playing: false, stopped: true });
  log('PLAY_STOP ' + cur.id);
  return true;
}

// ---------- IPC ----------
function registerIpc() {
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    userData: USER_DIR,
    sourcesDir: SOURCES_DIR,
    searchPort: SEARCH_PORT,
    ffprobe: findFfprobe(RESOURCE_ROOT),
    ffplay: findPlayerBin('ffplay'),
    platform: process.platform
  }));

  ipcMain.handle('settings:get', () => getSettings());
  ipcMain.handle('settings:set', (_e, patch) => setSettings(patch));

  ipcMain.handle('sources:list', () => sourceStatus());
  ipcMain.handle('sources:update', (_e, opts) => updateSources(opts));
  ipcMain.handle('sources:import', (_e, files) => importSources(files));
  ipcMain.handle('sources:ready', () => sourceStatus().some((s) => s.ready));

  // 添加自定义仓库：file 省略时从 URL 自动推导，须为唯一合法文件名
  ipcMain.handle('sources:add', (_e, payload) => {
    const p = payload || {};
    let url = String(p.url || '').trim();
    let repo = String(p.repo || '').trim();
    let desc = String(p.desc || '').trim();
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: '仓库地址必须是 http(s) 开头' };
    if (!repo) repo = '自定义仓库';
    const existing = currentSources();
    let file = String(p.file || '').trim();
    if (!file) {
      // 从 URL 路径末段推导文件名
      let name = 'custom';
      try {
        const seg = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
        name = seg.replace(/\.(m3u8?|txt)$/i, '').replace(/[^A-Za-z0-9_\-\u4e00-\u9fa5]/g, '_') || 'custom';
      } catch (_) {}
      file = name + '.m3u';
      let n = 2;
      while (existing.some((s) => s.file === file)) file = name + '-' + (n++) + '.m3u';
    }
    if (!/^[A-Za-z0-9_\-\u4e00-\u9fa5]+\.(m3u|m3u8|txt)$/i.test(file)) {
      return { ok: false, error: '文件名不合法（仅字母数字下划线连字符中文，且以 .m3u/.m3u8/.txt 结尾）' };
    }
    if (existing.some((s) => s.file === file)) return { ok: false, error: '文件名已存在：' + file };
    const custom = loadCustom(USER_DIR);
    custom.push({ file, repo, desc, url, builtin: false });
    try {
      saveCustom(USER_DIR, custom);
    } catch (err) {
      return { ok: false, error: '保存失败：' + (err.message || err) };
    }
    log('SOURCE_ADD ' + file + ' ' + url);
    return { ok: true, item: { file, repo, desc, url, builtin: false } };
  });

  // 删除自定义仓库：仅允许删自己加的，内置仓库不可删；同时删除已下载文件
  ipcMain.handle('sources:remove', (_e, payload) => {
    const file = String((payload && payload.file) || '');
    const custom = loadCustom(USER_DIR);
    const idx = custom.findIndex((s) => s.file === file);
    if (idx < 0) return { ok: false, error: '内置仓库不可删除，或仓库不存在' };
    custom.splice(idx, 1);
    try {
      saveCustom(USER_DIR, custom);
    } catch (err) {
      return { ok: false, error: '保存失败：' + (err.message || err) };
    }
    // 删除已下载的 m3u 及索引缓存，让搜索立即反映变化
    try {
      fs.rmSync(path.join(SOURCES_DIR, file), { force: true });
      fs.rmSync(path.join(SOURCES_DIR, file + '.tmp'), { force: true });
      ensureIndex(SOURCES_DIR);
    } catch (_) {}
    log('SOURCE_REMOVE ' + file);
    return { ok: true };
  });

  ipcMain.handle('search:tv', (_e, payload) => {
    const p = payload || {};
    const r = search(SOURCES_DIR, p.keyword || '', { ipv6: p.ipv6 !== false });
    return r;
  });

  ipcMain.handle('probe:one', async (_e, payload) => {
    const p = payload || {};
    const id = String(p.id || Math.random().toString(36).slice(2));
    if (!isStreamUrl(p.url)) return { ok: false, note: '地址无效' };
    const timeout = Math.min(60, Math.max(1, Number(p.timeout) || 5)) * 1000;
    if (p.engine === 'ffmpeg') {
      // ffprobe 首次握手比 HTTP 慢，给个 10 秒下限，避免冷启动误判
      return ffprobeProbe(p.url, Math.max(timeout, 10000), id, p.ffprobe || findFfprobe(RESOURCE_ROOT));
    }
    return httpProbe(p.url, timeout, id);
  });
  // HTTP 探测成功后补取分辨率：不阻塞检测流程，结果由页面回填到对应行
  ipcMain.handle('probe:resolution', (_e, payload) => {
    const p = payload || {};
    const url = String(p.url || '').trim();
    if (!isStreamUrl(url)) return Promise.resolve({ ok: false, note: '地址无效' });
    const timeout = Math.max(5, Number(p.timeout) || 5) * 1000;
    const id = String(p.id || Math.random().toString(36).slice(2));
    return ffprobeProbe(url, Math.max(timeout, 10000), id, p.ffprobe || findFfprobe(RESOURCE_ROOT));
  });

  ipcMain.handle('probe:cancel', (_e, id) => cancel(String(id)));
  ipcMain.handle('probe:cancelAll', () => {
    cancelAll();
    return true;
  });

  ipcMain.handle('player:play', async (_e, payload) => {
    const p = payload || {};
    const url = String(p.url || '').trim();
    if (!isStreamUrl(url)) return { ok: false, error: '播放地址无效' };
    const id = String(p.id || url);
    if (playing) stopPlayback();
    const ffplay = findPlayerBin('ffplay');
    if (!ffplay || !fs.existsSync(ffplay)) return { ok: false, error: '未找到 ffplay，无法播放' };

    // 立即启动，不做阻塞式预检：ffplay 会自行判断有无视频流（有则播画面，纯音频则显示波形）。
    // 旧版先跑 ffprobe 预检要好几秒，用户常以为没点上又点第二次。
    const title = (String(p.name || '直播').replace(/[\r\n\t]/g, '').replace(/\s+/g, '') || '直播').slice(0, 80);
    const args = ['-x', '960', '-y', '540', '-window_title', title, url];

    let child;
    try {
      child = spawn(ffplay, args, { shell: false, detached: true, stdio: 'ignore', windowsHide: false });
    } catch (err) {
      return { ok: false, error: '播放器启动失败：' + ((err && err.message) || err) };
    }
    playing = { id, child };
    const clearIfCurrent = () => {
      if (playing && playing.child === child) {
        playing = null;
        broadcastPlayerState({ id, playing: false });
      }
    };
    child.on('error', clearIfCurrent);
    child.on('close', clearIfCurrent);
    broadcastPlayerState({ id, playing: true });
    log('PLAY_START ' + id + ' ' + url);
    return { ok: true, id };
  });

  ipcMain.handle('player:stop', () => stopPlayback());

  ipcMain.handle('file:pick', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: '选择直播源文件',
      properties: ['openFile'],
      filters: [
        { name: '直播源', extensions: ['m3u', 'm3u8', 'txt'] },
        { name: '全部文件', extensions: ['*'] }
      ]
    });
    if (canceled || !filePaths.length) return null;
    const text = fs.readFileSync(filePaths[0], 'utf8');
    return { path: filePaths[0], text };
  });

  ipcMain.handle('m3u:parse', (_e, payload) => {
    const p = payload || {};
    const parsed = parseM3uText(p.text || '', '', { filterForeign: getSettings().filterForeign });
    return { items: parsed.items, epg: parsed.epg };
  });

  ipcMain.handle('file:export', async (_e, payload) => {
    const p = payload || {};
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: '导出直播源',
      defaultPath: String(p.name || 'm3utools-export.m3u'),
      filters: [{ name: 'M3U', extensions: ['m3u', 'm3u8', 'txt'] }]
    });
    if (canceled || !filePath) return null;
    fs.writeFileSync(filePath, String(p.content || ''));
    return filePath;
  });

  ipcMain.handle('clipboard:read', () => clipboard.readText());
  ipcMain.handle('clipboard:write', (_e, text) => {
    clipboard.writeText(String(text || ''));
    return true;
  });

  ipcMain.handle('app:checkUpdate', () => checkUpdate(app.getVersion()));

  ipcMain.handle('app:openExternal', (_e, url) => {
    if (!/^https?:\/\//i.test(String(url || ''))) return false;
    shell.openExternal(url);
    return true;
  });
}

// ---------- 窗口 ----------
let mainWindow = null;
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 760,
    minWidth: 980,
    minHeight: 640,
    title: 'M3U工具箱',
    backgroundColor: '#f4f2fb',
    icon: path.join(APP_ROOT, 'assets', 'app.ico'),
    show: false,
    webPreferences: {
      preload: path.join(APP_DIR, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false
    }
  });

  mainWindow.setMenu(null);
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.on('did-finish-load', () => log('PAGE_LOADED'));
  mainWindow.webContents.on('render-process-gone', (_e, d) => log('RENDER_GONE ' + JSON.stringify(d)));
  mainWindow.webContents.on('console-message', (_e, level, message) => log('CONSOLE ' + level + ' ' + message));

  const devUrl = process.env.M3UTOOLS_DEV_URL;
  if (devUrl) mainWindow.loadURL(devUrl);
  else mainWindow.loadFile(path.join(APP_ROOT, 'renderer', 'index.html'));

  // 禁止页面内导航 / 新窗口，外链走系统浏览器
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  log('APP_READY version=' + app.getVersion() + ' resources=' + RESOURCE_ROOT);
  session.defaultSession.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  try {
    fs.mkdirSync(SOURCES_DIR, { recursive: true });
  } catch (_) {}
  registerIpc();
  startSearchServer();
  createWindow();
  app.on('activate', () => {
    if (!BrowserWindow.getAllWindows().length) createWindow();
  });
});

app.on('window-all-closed', () => {
  stopPlayback();
  cancelAll();
  if (process.platform !== 'darwin') app.quit();
});
