// 本地搜源：把已下载的仓库文件解析成内存索引，按频道名 / 来源标记检索
const fs = require('fs');
const path = require('path');
const { parseM3uText, isIpv6Url } = require('./m3u.cjs');

// iptv-org 频道名多为英文，补中文别名；另支持「按来源搜」：大陆 / 港澳 / 卫视 / 地方台
const ALIAS = {
  央视: ['cctv', '中央', 'china central'], 中央: ['cctv', '央视'], cctv: ['央视', '中央'],
  凤凰: ['phoenix'],
  湖南: ['hunan'], 湖北: ['hubei'], 北京: ['beijing'], 上海: ['shanghai'],
  广东: ['guangdong'], 江苏: ['jiangsu'], 浙江: ['zhejiang'], 山东: ['shandong'],
  四川: ['sichuan'], 河南: ['henan'], 河北: ['hebei'], 福建: ['fujian'],
  安徽: ['anhui'], 辽宁: ['liaoning'], 黑龙江: ['heilongjiang'], 陕西: ['shaanxi'],
  山西: ['shanxi'], 江西: ['jiangxi'], 广西: ['guangxi'], 云南: ['yunnan'],
  贵州: ['guizhou'], 重庆: ['chongqing'], 天津: ['tianjin'], 海南: ['hainan'],
  吉林: ['jilin'], 内蒙古: ['inner mongolia'], 新疆: ['xinjiang'], 西藏: ['tibet'],
  青海: ['qinghai'], 宁夏: ['ningxia'], 甘肃: ['gansu'],
  香港: ['hong kong', 'hk'], 台湾: ['taiwan'], 澳门: ['macau'],
  东方卫视: ['dragon tv'], 深圳卫视: ['shenzhen tv'],
  大陆: ['@cn', '@guovin', '@bestfan', '@ccsh', '@jiangnan', '@hujingguo', '@jn950', '@akira'],
  国内: ['@cn', '@guovin', '@bestfan', '@ccsh', '@jiangnan', '@hujingguo', '@jn950', '@akira'],
  港澳: ['@hk', '@mo'], 地方台: ['@bestfan-province', '@ccsh', '@jiangnan', '@jn950'],
  卫视: ['@hujingguo', '@bestfan-province']
};

let cache = { mtime: -1, items: [], epg: '' };

function ensureIndex(dir) {
  let mt = -1;
  try {
    mt = fs.statSync(dir).mtimeMs;
  } catch (_) {
    cache = { mtime: -1, items: [], epg: '' };
    return cache;
  }
  if (mt === cache.mtime) return cache;
  const items = [];
  let epg = '';
  let files = [];
  try {
    files = fs.readdirSync(dir).filter((f) => /\.(m3u|m3u8|txt)$/i.test(f)).sort();
  } catch (_) {}
  for (const f of files) {
    try {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      const tag = '@' + f.replace(/\.(m3u|m3u8|txt)$/i, '').toLowerCase();
      const parsed = parseM3uText(text, tag);
      if (!epg && parsed.epg) epg = parsed.epg;
      for (const it of parsed.items) items.push(it);
    } catch (_) {}
  }
  cache = { mtime: mt, items, epg, files: files.length };
  return cache;
}

function search(dir, keyword, opts) {
  const allowIpv6 = !!(opts && opts.ipv6);
  const idx = ensureIndex(dir);
  const keys = [];
  for (const part of String(keyword || '').split('|')) {
    const k = part.trim().toLowerCase();
    if (!k) continue;
    keys.push(k);
    for (const a of ALIAS[k] || []) keys.push(a);
  }
  const seen = new Set();
  const data = [];
  for (const it of idx.items) {
    if (seen.has(it.url)) continue;
    if (!allowIpv6 && isIpv6Url(it.url)) continue;
    if (keys.length) {
      const nm = it.name.toLowerCase();
      const tag = (it.tag || '').toLowerCase();
      if (!keys.some((k) => nm.includes(k) || tag.includes(k))) continue;
    }
    seen.add(it.url);
    data.push({ name: it.name, url: it.url, group: '', tag: it.tag || '' });
  }
  return { data, total: idx.items.length, epg: idx.epg || '' };
}

module.exports = { search, ensureIndex, ALIAS };
