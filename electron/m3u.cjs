// M3U / TXT 直播源解析：单一实现，主进程与渲染层共用（渲染层通过 IPC 调用）
const URL_RE = /^(https?|rtmp|rtsp):\/\//i;

// 混入的外国频道一律过滤掉（本工具面向大陆 / 港澳台）
const FOREIGN =
  /\b(CNN|BBC|VOA|NHK|KBS|MBC|SBS|HBO|ESPN|Discovery|National Geographic|France 24|Deutsche Welle|DW English|Russia Today|RT News|Sky News|Fox News|ABC News|NBC News|CBS News|Al Jazeera|TF1|ARD|ZDF|Rai |Mediaset|Canal Plus|ANTV|Vietnam|Thailand|Singapore|Malaysia|Indonesia|Philippines|Australia|Canada|Brazil|Germany|France|Italy|Spain|Turkey|India|Japan|Korea|USA|UK)\b/i;

function cleanChannelName(raw) {
  return String(raw || '')
    .replace(/tvg-[^=]*="?[^"]*"?\s*/g, '')
    .replace(/group-title="[^"]*"/g, '')
    .replace(/,/g, '')
    .trim();
}

function isForeignChannel(name) {
  return FOREIGN.test(String(name || ''));
}

function isStreamUrl(url) {
  return URL_RE.test(String(url || '').trim());
}

function isIpv6Url(url) {
  return /:\/\/\[[0-9a-fA-F:]+\]/.test(String(url || ''));
}

/**
 * 解析一段 m3u / m3u8 / txt 文本
 * @param {string} text
 * @param {string} tag 来源标记（一般用不带扩展名的文件名）
 * @param {{filterForeign?: boolean}} [opts]
 * @returns {{items: {name:string,url:string,tag:string}[], epg: string}}
 */
function parseM3uText(text, tag, opts) {
  const filterForeign = !(opts && opts.filterForeign === false);
  const items = [];
  let epg = '';
  const src = String(text || '').replace(/^\uFEFF/, '');
  const seen = new Set();
  let pending = null;
  let pendingGroup = '';

  for (const raw of src.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;

    if (/^#EXTM3U/i.test(line)) {
      const m = line.match(/x-tvg-url="?([^"\s]+)"?/i) || line.match(/url-tvg="?([^"\s]+)"?/i);
      if (m && !epg) epg = m[1];
      continue;
    }
    if (/^#EXTINF/i.test(line)) {
      const gm = line.match(/group-title="([^"]*)"/i);
      pendingGroup = gm ? gm[1].trim() : '';
      const i = line.indexOf(',');
      pending = cleanChannelName(i >= 0 ? line.slice(i + 1) : line.slice(7));
      continue;
    }
    if (line.startsWith('#')) continue;

    if (pending !== null) {
      const url = line.split('#')[0].trim();
      if (isStreamUrl(url) && !(filterForeign && isForeignChannel(pending)) && !seen.has(url)) {
        seen.add(url);
        items.push({ name: pending || '未命名频道', url, tag: tag || '', group: pendingGroup });
      }
      pending = null;
      pendingGroup = '';
      continue;
    }

    // 「名称,地址」这种 csv 格式的 txt 源
    const m = line.match(/^([^,]{1,80}),\s*(\S+)$/);
    if (m && isStreamUrl(m[2])) {
      const nm = cleanChannelName(m[1]);
      const url = m[2].split('#')[0].trim();
      if (!(filterForeign && isForeignChannel(nm)) && !seen.has(url)) {
        seen.add(url);
        items.push({ name: nm || '未命名频道', url, tag: tag || '' });
      }
    }
  }
  return { items, epg };
}

module.exports = { parseM3uText, cleanChannelName, isForeignChannel, isStreamUrl, isIpv6Url };
