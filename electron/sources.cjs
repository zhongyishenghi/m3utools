// 内置直播源仓库清单单独放在 sources.builtin.json，便于按需修改或清空。
// 所有条目均为公开 GitHub 仓库，其内容与本项目无关，版权归各自作者。
const fs = require('fs');
const path = require('path');

const SOURCES = JSON.parse(
  fs.readFileSync(path.join(__dirname, 'sources.builtin.json'), 'utf8')
);

const BUILTIN_FILES = SOURCES.map((s) => s.file);

// 自定义仓库存在 userData，可增删改；内置仓库只读、不可删
function customPath(userDir) {
  return path.join(userDir, 'custom-sources.json');
}

function loadCustom(userDir) {
  try {
    const data = JSON.parse(fs.readFileSync(customPath(userDir), 'utf8'));
    return Array.isArray(data) ? data.filter((s) => s && s.file && s.url) : [];
  } catch (_) {
    return [];
  }
}

function saveCustom(userDir, list) {
  fs.mkdirSync(userDir, { recursive: true });
  fs.writeFileSync(customPath(userDir), JSON.stringify(list, null, 2), 'utf8');
}

// 内置 + 自定义合并后的完整清单
function allSources(userDir) {
  const custom = loadCustom(userDir);
  return SOURCES.concat(custom.map((s) => ({ ...s, builtin: false })))
    .map((s) => ({ ...s, builtin: s.builtin !== false }));
}

module.exports = { SOURCES, BUILTIN_FILES, loadCustom, saveCustom, allSources, customPath };
