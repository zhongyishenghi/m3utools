// 直播源探测：HTTP 探测（看响应头 / 耗时）与 ffprobe 探测（看真实视频流参数）
const http = require('http');
const https = require('https');
const net = require('net');
const dns = require('dns');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { URL } = require('url');

const VIDEO_TYPES = ['video/', 'audio/', 'application/vnd.apple.mpegurl', 'application/x-mpegurl'];
const active = new Map();

function isVideoType(type) {
  const t = String(type || '').toLowerCase();
  return VIDEO_TYPES.some((v) => t.includes(v));
}

function findFfprobe(resourceRoot) {
  const candidates = [
    process.env.M3UTOOLS_FFPROBE,
    // 独立运行目录自带的 ffmpeg 包
    resourceRoot ? path.join(resourceRoot, 'packages', 'exec', 'ffmpeg', 'ffprobe.exe') : '',
    resourceRoot ? path.join(resourceRoot, 'packages', 'exec', 'ffmpeg', 'ffprobe') : '',
    'ffprobe'
  ].filter(Boolean);
  for (const c of candidates) {
    try {
      if (c === 'ffprobe' || fs.existsSync(c)) return c;
    } catch (_) {}
  }
  return '';
}

function httpProbe(rawUrl, timeoutMs, id) {
  const total = Math.max(1000, timeoutMs || 5000);
  const t0 = Date.now();
  let settled = false;
  let current = null;
  let timer = null;
  let ipType = ''; // 实际连接所用 IP 的类型：IPv4 / IPv6
  // URL 里直接写 IP 时，即使没连上也能静态判断类型
  let staticIpType = '';
  try {
    const host = new URL(rawUrl).hostname.replace(/^\[|\]$/g, '');
    const v = net.isIP(host);
    if (v === 4) staticIpType = 'IPv4';
    else if (v === 6) staticIpType = 'IPv6';
  } catch (_) {}

  return new Promise((resolve) => {
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      active.delete(id);
      resolve(Object.assign({}, r, { ipType: ipType || staticIpType }));
    };
    timer = setTimeout(() => {
      try {
        if (current) current.destroy();
      } catch (_) {}
      finish({ ok: false, note: '超时' });
    }, total);

    const attempt = (raw, depth) => {
      let u;
      try {
        u = new URL(raw);
      } catch (_) {
        finish({ ok: false, note: '地址无效' });
        return;
      }
      if (!/^https?:$/.test(u.protocol)) {
        finish({ ok: false, note: '非 http(s) 地址' });
        return;
      }
      const lib = u.protocol === 'https:' ? https : http;
      const method = /\.m3u8?(\?|$)/i.test(u.pathname + u.search) ? 'GET' : 'HEAD';
      const req = lib.request(
        {
          protocol: u.protocol,
          hostname: u.hostname,
          port: u.port || undefined,
          path: u.pathname + u.search,
          method,
          rejectUnauthorized: false,
          headers: { 'User-Agent': 'm3utools/2.0', 'Cache-Control': 'no-cache', Accept: '*/*' }
        },
        (res) => {
          const code = res.statusCode || 0;
          const type = res.headers['content-type'] || '';
          const loc = res.headers.location;
          // 记录实际连接所用的 IP 类型（域名可能同时有 v4/v6，以真实连接为准）
          const remote = (res.socket && res.socket.remoteAddress) || '';
          const ipVer = net.isIP(remote);
          if (ipVer === 4) ipType = 'IPv4';
          else if (ipVer === 6) ipType = 'IPv6';
          // 只取响应头，不下载正文
          res.destroy();
          if (code >= 300 && code < 400 && loc && depth < 3) {
            attempt(new URL(loc, u).href, depth + 1);
            return;
          }
          const ok = code >= 200 && code < 400 && (isVideoType(type) || code === 204 || code === 206);
          finish({
            ok,
            speed: Date.now() - t0,
            status: code,
            contentType: type,
            note: ok ? '' : 'content-type: ' + (type || '无') + ' / ' + code
          });
        }
      );
      current = req;
      active.set(id, {
        type: 'http',
        kill: () => {
          try {
            req.destroy();
          } catch (_) {}
        }
      });
      req.setTimeout(total, () => {
        try {
          req.destroy();
        } catch (_) {}
        finish({ ok: false, note: '超时' });
      });
      req.on('error', (err) => {
        if (current !== req) return; // 跳转时上一条连接的报错忽略
        finish({ ok: false, note: String(err.message || err) });
      });
      req.end();
    };

    attempt(rawUrl, 0);
  });
}

// 域名解析出实际 IP 类型（优先 IPv4；带超时，失败则留空）
function resolveIpType(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.replace(/^\[|\]$/g, '');
    const v = net.isIP(host);
    if (v === 4) return Promise.resolve('IPv4');
    if (v === 6) return Promise.resolve('IPv6');
    return new Promise((resolve) => {
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(val);
      };
      const timer = setTimeout(() => finish(''), 2500);
      try {
        dns.lookup(host, { all: true }, (err, addresses) => {
          if (err || !addresses || !addresses.length) return finish('');
          const has4 = addresses.some((a) => Number(a.family) === 4);
          const has6 = addresses.some((a) => Number(a.family) === 6);
          finish(has4 ? 'IPv4' : has6 ? 'IPv6' : '');
        });
      } catch (_) {
        finish('');
      }
    });
  } catch (_) {
    return Promise.resolve('');
  }
}

function ffprobeProbe(rawUrl, timeoutMs, id, ffprobeBin) {
  return new Promise((resolve) => {
    if (!ffprobeBin) {
      resolve({ ok: false, note: '未找到 ffprobe' });
      return;
    }
    const started = Date.now();
    const args = [
      '-select_streams', 'v',
      '-show_format',
      '-show_streams',
      '-v', 'quiet',
      '-of', 'json',
      '-i', String(rawUrl)
    ];
    let child;
    try {
      child = spawn(ffprobeBin, args, { windowsHide: true });
    } catch (err) {
      resolve({ ok: false, note: String(err.message || err) });
      return;
    }
    let out = '';
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      active.delete(id);
      resolve(r);
    };
    const timer = setTimeout(() => {
      try { child.kill(); } catch (_) {}
      finish({ ok: false, note: '超时' });
    }, Math.max(2000, timeoutMs || 8000));

    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', () => {});
    child.on('error', (err) => finish({ ok: false, note: String(err.message || err) }));
    child.on('close', () => {
      clearTimeout(timer); // 探测已结束，后续解析 IP 类型不应再被超时打断
      let streams = [];
      try {
        streams = (JSON.parse(out) || {}).streams || [];
      } catch (_) {
        finish({ ok: false, note: '无视频流' });
        return;
      }
      if (!streams.length) {
        finish({ ok: false, note: '无视频流' });
        return;
      }
      const s = streams[0] || {};
      const resolution = s.width && s.height ? s.width + 'x' + s.height : '';
      const fpsRaw = String(s.avg_frame_rate || s.r_frame_rate || '');
      let fps = '';
      const m = fpsRaw.match(/^(\d+)\/(\d+)$/);
      if (m && Number(m[2]) > 0) fps = (Number(m[1]) / Number(m[2])).toFixed(2).replace(/\.00$/, '');
      resolveIpType(rawUrl).then((ipType) => finish({
        ok: true,
        speed: Date.now() - started,
        resolution,
        codec: s.codec_name || '',
        pixFmt: s.pix_fmt || '',
        fps,
        ipType
      }));
    });
    active.set(id, {
      type: 'proc',
      kill: () => {
        try { child.kill(); } catch (_) {}
      }
    });
  });
}

function cancel(id) {
  const a = active.get(id);
  if (!a) return false;
  try { a.kill(); } catch (_) {}
  active.delete(id);
  return true;
}

function cancelAll() {
  for (const id of Array.from(active.keys())) cancel(id);
}

module.exports = { httpProbe, ffprobeProbe, findFfprobe, cancel, cancelAll, active };
