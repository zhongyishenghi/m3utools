// 检查更新：只读请求 GitHub Releases API，比较版本号，不上传任何数据
const https = require('https');
const fs = require('fs');
const path = require('path');

const CONFIG_FILE = path.join(__dirname, 'update.json');

function getRepo() {
  try {
    const cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    const repo = String(cfg.repo || '').trim();
    return /^[\w.-]+\/[\w.-]+$/.test(repo) ? repo : '';
  } catch (_) {
    return '';
  }
}

function getJson(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'm3utools/2.0',
        'Accept': 'application/vnd.github+json'
      },
      timeout: 8000
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        return getJson(res.headers.location, redirects + 1).then(resolve, reject);
      }
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(body)); } catch (e) { reject(new Error('bad json')); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
  });
}

function parseVer(v) {
  const m = String(v || '').match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function cmp(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }
  return 0;
}

async function checkUpdate(currentVersion) {
  const repo = getRepo();
  if (!repo) {
    return { ok: false, error: '尚未配置更新仓库，请在 electron/update.json 填写 repo' };
  }
  try {
    const data = await getJson('https://api.github.com/repos/' + repo + '/releases/latest');
    const latestTag = data.tag_name || '';
    const latest = parseVer(latestTag);
    const cur = parseVer(currentVersion);
    const hasUpdate = !!(latest && cur && cmp(latest, cur) > 0);
    return {
      ok: true,
      hasUpdate,
      latest: latestTag || (data.name || ''),
      current: currentVersion,
      url: data.html_url || ('https://github.com/' + repo + '/releases/latest'),
      publishedAt: data.published_at || '',
      notes: String(data.body || '').slice(0, 800)
    };
  } catch (e) {
    return { ok: false, error: '检查失败：' + (e.message || '网络错误') };
  }
}

module.exports = { checkUpdate, getRepo };
