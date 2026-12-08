# M3U工具箱

一款桌面端 **M3U 直播源整理、检测与搜索工具**：把 m3u / m3u8 / txt 清单导入列表，批量探测哪些地址可用、响应多快、分辨率与编码如何，再把可用的源导出成新的 m3u 文件。你也可以在「仓库管理」里添加公开仓库，按频道名快速找到源地址。

- 只处理**源头文件**：不提供直播内容、不转播音视频；内置 ffplay 仅用于预览用户自己导入的源。
- 完全在本机运行：不上传检测数据、无需注册登录、搜索服务只监听 `127.0.0.1`。
- Vue 3 + Vite + Electron，源码 MIT 开源；随程序分发的 FFmpeg 为 LGPL v3 构建，不随源码仓库分发。

## 下载

到 [**Releases**](https://github.com/zhongyishenghi/m3utools/releases/latest) 下载最新版本：

| 版本 | 文件 | 说明 |
|---|---|---|
| 安装版（推荐） | `M3U-Toolbox-2.0.0-Setup-x64.exe` | NSIS 安装向导，自动创建开始菜单与桌面快捷方式，可在控制面板卸载；卸载不删你的列表和设置 |
| 绿色版（免安装） | `M3U-Toolbox-2.0.0-Portable-x64.zip` | 解压到任意目录，双击 `M3U工具箱.exe` 即用，不写注册表 |

> 文件名里的 **Portable** 就是绿色版（免安装版）；Release 页面上也直接标注了「绿色版」。

仅支持 **Windows 10 / 11 x64**。程序未购买代码签名证书，首次运行 SmartScreen 会提示「Windows 已保护你的电脑」，点 **更多信息 → 仍要运行** 即可。

安装版与绿色版共用同一份用户数据（`%APPDATA%\m3utools`），可随时互换。

## 功能

- **导入**：文件选择、剪贴板、直接粘贴文本，支持 m3u / m3u8 / txt（含「名称,地址」）。
- **检测**：HTTP 响应头探测 / ffprobe 真实解码探测两种引擎，可调并发与超时；HTTP 探测成功后会异步补取视频分辨率，随时停止、重检全部。
- **列表**：双击重命名、删除、去重、删除失败、清空，状态自动保存在本机。
- **导出**：支持 m3u / m3u8 / txt 三种格式，可按分辨率、分组与状态筛选；按央视 / 卫视 / 省内 / 地方 / 香港 / 台湾 / 澳门分组导出，也可导出到剪贴板。
- **播放**：检测列表与搜索结果可一键预览（ffplay 独立窗口），随时停止播放。
- **搜索**：已添加仓库的本地索引，支持中文别名（央视 / 湖南 / 卫视）与按来源筛选。
- **仓库管理**：一键更新仓库并显示进度，单个或全部导入检测列表，支持自行添加、删除自定义仓库。**程序默认不内置任何仓库地址**，需要哪个就自己加（推荐清单见下）。
- **检查更新**：「关于」页有「检查更新」按钮，手动点击才联网读取 GitHub Releases 的最新版本号，发现新版可跳转下载。不上传任何数据、不后台自动检查。更新源地址在 `electron/update.json` 的 `repo` 字段（当前为 `zhongyishenghi/m3utools`），fork 后改成自己的即可。

## 推荐仓库（自行添加）

程序源码不内置任何直播源地址。以下是 12 个公开仓库，按需在「仓库管理 → 添加仓库」中填入 **raw 地址**即可使用。
这些仓库的内容由各自作者维护，版权归各自作者所有；是否使用、如何使用请自行判断并遵守当地法律法规。

| # | 仓库 | raw 地址 | 说明 |
|---|---|---|---|
| 1 | [Guovin/iptv-api](https://github.com/Guovin/iptv-api) | `https://raw.githubusercontent.com/Guovin/iptv-api/gd/output/result.m3u` | 每日 6:00 / 18:00 更新，央视、卫视、地方台齐全，附带 EPG 与台标 |
| 2 | [CCSH/IPTV](https://github.com/CCSH/IPTV) | `https://raw.githubusercontent.com/CCSH/IPTV/main/live_lite.m3u` | GitHub Actions 每天多次更新，含中国香港/澳门/台湾共 400+ 条，体积小 |
| 3 | [jiangnan1224/iptv_ipv4_live](https://github.com/jiangnan1224/iptv_ipv4_live) | `https://raw.githubusercontent.com/jiangnan1224/iptv_ipv4_live/main/live.m3u` | 纯 IPv4 国内源，每日更新，适合不开 IPv6 的用户 |
| 4 | [hujingguang/ChinaIPTV](https://github.com/hujingguang/ChinaIPTV) | `https://raw.githubusercontent.com/hujingguang/ChinaIPTV/main/cnTV2_GuoNei.m3u8` | 纯卫视源，每小时更新，数量不多但可用率高 |
| 5 | [best-fan/iptv-sources（央视）](https://github.com/best-fan/iptv-sources) | `https://raw.githubusercontent.com/best-fan/iptv-sources/main/cn_cctv.m3u8` | 央视各频道专场，Jenkins 每日构建 |
| 6 | [best-fan/iptv-sources（地方）](https://github.com/best-fan/iptv-sources) | `https://raw.githubusercontent.com/best-fan/iptv-sources/main/cn_province.m3u8` | 省级、地方台专场，Jenkins 每日构建 |
| 7 | [jn950/live](https://github.com/jn950/live) | `https://raw.githubusercontent.com/jn950/live/main/tv/holive.m3u` | 中国港澳台 + 地方台混编，每日自动更新 |
| 8 | [akiralereal/iptv](https://github.com/akiralereal/iptv) | `https://raw.githubusercontent.com/akiralereal/iptv/main/IPTV.m3u` | 央视频 / 咪咕聚合，800+ 条，更新较慢但条数多 |
| 9 | [iptv-org/iptv（中国大陆）](https://github.com/iptv-org/iptv) | `https://raw.githubusercontent.com/iptv-org/iptv/master/streams/cn.m3u` | iptv-org 官方分地区列表，只取 cn |
| 10 | [iptv-org/iptv（中国香港）](https://github.com/iptv-org/iptv) | `https://raw.githubusercontent.com/iptv-org/iptv/master/streams/hk.m3u` | iptv-org 官方分地区列表，只取 hk |
| 11 | [iptv-org/iptv（中国澳门）](https://github.com/iptv-org/iptv) | `https://raw.githubusercontent.com/iptv-org/iptv/master/streams/mo.m3u` | iptv-org 官方分地区列表，只取 mo |
| 12 | [iptv-org/iptv（中国台湾）](https://github.com/iptv-org/iptv) | `https://raw.githubusercontent.com/iptv-org/iptv/master/streams/tw.m3u` | iptv-org 官方分地区列表，只取 tw |

如果你想恢复成"打开就有"的内置仓库，把上面任意条目按 `{ "file": "自定义文件名.m3u", "repo": "...", "desc": "...", "url": "raw 地址" }` 的格式填进 `electron/sources.builtin.json` 数组即可。

## 从源码构建

```bash
npm install                 # 安装依赖（含 Electron、rcedit）
npm run fetch:ffmpeg        # 下载 LGPL 版 FFmpeg 到 assets/ffmpeg/（约 80MB，仓库不含二进制）
npm run build               # Vite 构建前端到 dist/
npm run assemble            # 组装可运行目录到 build/（含图标与 ffprobe）
# 或跳过前两步之后：npm run dist
```

启动：`build/M3U工具箱.exe`（Windows）。绿色版免安装，解压即用。

### 安装版（Windows）

不想用绿色版的话，可以打一个标准安装包（开始菜单 + 桌面快捷方式 + 控制面板卸载）：

```bash
npm run fetch:ffmpeg           # 若还没下载 FFmpeg
npm run installer              # 构建前端 + staging + NSIS 打包
```

产物在 `installer_output/M3U工具箱-安装版-<版本>.exe`。安装后程序数据仍放在用户目录（`%APPDATA%\m3utools`），卸载不会删除你的列表与设置。

安装包首次启动会自带一份空的 sources 目录；从「仓库管理」更新仓库即可开始搜索。

`fetch:ffmpeg` 从 FFmpeg-Builds 下载 LGPL shared 构建并校验 sha256。网络不通时可手动下载
`ffmpeg-master-latest-win64-lgpl-shared.zip` 后执行 `npm run fetch:ffmpeg -- --zip <本地 zip 路径>`。

组装脚本会把 `assets/app.ico` 写进 exe 图标与产品信息，并把 `assets/ffmpeg/` 下的 ffprobe / ffplay 打包进去。「HTTP 探测」无需 ffprobe；「ffprobe 探测」引擎和一键播放需要它们，缺失时 assemble 会明确提示先下载。

开发模式：`npm run dev` 启动 Vite，再用 `M3UTOOLS_DEV_URL=http://localhost:5173 npm start` 让 Electron 加载它。内部标识统一为 `m3utools`（app id / 存储键 / UA / exe InternalName），产品显示名仍为「M3U工具箱」。

## 目录结构

- `src/`：前端源码（检测 / 仓库管理 / 设置 / 关于四个页面）
- `electron/`：主进程与白名单 preload（仓库、探测、搜索、IPC）
- `assets/`：图标（ico/png）；`assets/ffmpeg/` 为按需下载的二进制（不进仓库）
- `electron/sources.builtin.json`：内置仓库清单，默认为空 `[]`；推荐地址见上方章节
- `scripts/assemble.mjs`：组装与 exe 品牌化脚本
- `scripts/fetch-ffmpeg.mjs`：FFmpeg 下载与校验脚本

## 隐私与安全

所有数据（列表、设置、仓库）都保存在本机 userData 目录，不上传、不联网上报。唯一的联网行为是「关于」页手动点击「检查更新」——它只向 GitHub Releases 发一个只读请求获取最新版本号，不上传你的任何信息，也不会在后台自动执行。程序默认不内置任何仓库地址；你添加的仓库均为公开 GitHub 项目，其内容由各自作者维护。Electron 侧关闭 nodeIntegration、开启 webSecurity 与沙箱，preload 只暴露白名单方法。

### 关于安装量统计

本程序**不含任何统计或埋点代码**，不会统计安装量、使用次数或任何行为数据。如需了解安装规模，请以 GitHub Releases 各版本的**下载次数**为准（发布后在仓库 Releases 页面即可看到）——这样既能掌握数据量，又完全不触碰用户隐私。

## 开源与授权

本项目源码以 [MIT](./LICENSE) 协议发布。第三方组件（Electron / Vue / Vite / rcedit / FFmpeg）
的许可与来源见 [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)。

源码仓库不包含 FFmpeg 二进制。仓库与打包产物均已附带 `THIRD-PARTY-NOTICES.md`、
`LGPL-3.0.txt` 与 `GPL-3.0.txt` 全文，并给出 FFmpeg 上游与构建配方的源码地址。
源码不内置任何直播源地址：内置清单默认为空，README 中的推荐仓库由用户自行添加，添加记录只存在本机 userData。

## 免责声明

本工具仅用于整理、检测用户自行提供的直播源文件，不存储、不转播任何音视频内容。请仅将检测结果用于合法用途，并遵守你所在地区的法律法规与各源站的条款。软件按 MIT 协议「按现状」提供，不对源的可用性与合法性作任何担保。
