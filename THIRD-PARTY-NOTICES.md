# 第三方组件声明（THIRD-PARTY NOTICES）

本项目源码采用 [MIT 协议](./LICENSE)。以下第三方组件不属于本项目原创，其版权与授权归各自权利人所有。

## 开发/运行时依赖（通过 npm 安装，不随源码仓库分发二进制）

| 组件 | 许可 | 项目 |
|---|---|---|
| Electron 31 | MIT | https://github.com/electron/electron |
| Vue 3 | MIT | https://github.com/vuejs/core |
| Vite 5 | MIT | https://github.com/vitejs/vite |
| @vitejs/plugin-vue | MIT | https://github.com/vuejs/plugins |
| rcedit | MIT | https://github.com/electron/rcedit |
| electron-builder | MIT | https://github.com/electron-userland/electron-builder |

Electron 运行时内还包含 Chromium、Node.js 等组件，其各自的许可文本随 npm 包一起分发，可在
`node_modules/electron/LICENSE` 及 `node_modules/electron/dist/LICENSES.chromium.html` 查看。

## FFmpeg 组件（随打包产物分发，不随源码仓库分发）

`assets/ffmpeg/` 下的 `ffmpeg.exe`、`ffprobe.exe`、`ffplay.exe` 及 DLL 来自
[FFmpeg-Builds](https://github.com/FFmpeg-Builds/FFmpeg-Builds) 的
**master / win64 / LGPL / shared** 构建（文件名 `ffmpeg-master-latest-win64-lgpl-shared.zip`）。

- 授权：**LGPL v3**（构建参数含 `--enable-version3`，**不含** `--enable-gpl`，未编译 libx264/libx265/libfdk-aac 等 GPL/非自由组件）。
- 源码：
  - FFmpeg 上游：https://github.com/FFmpeg/FFmpeg
  - 该二进制的构建配方与脚本：https://github.com/FFmpeg-Builds/FFmpeg-Builds
- 许可证全文随仓库与打包产物附带：`LGPL-3.0.txt`（本组件主许可）与 `GPL-3.0.txt`
  （LGPL v3 第 6 条引用 GPL v3 的条款，故一并附上）。
- 完整构建参数可在本地执行 `ffmpeg.exe -version` 查看。
- 构建中包含的第三方库（如 libopenh264、libvpx、libass、libmp3lame 等）按其各自许可授权，
  清单见 FFmpeg 官方 https://ffmpeg.org/legal.html ；其中 OpenH264 采用 BSD 2-Clause 许可。

**重要**：源码仓库不含 FFmpeg 二进制。克隆后运行 `npm run fetch:ffmpeg` 下载（脚本会校验 sha256）。
如果你要分发包含 FFmpeg 的可执行程序，请遵守 LGPL v3：随程序提供本声明、FFmpeg 许可证文本
（https://www.gnu.org/licenses/lgpl-3.0.txt ）以及获取对应源码的途径。本项目将 ffprobe/ffplay
作为**独立进程**调用，不与其静态链接。

## 直播源仓库

`electron/sources.builtin.json` 默认为空数组，源码不内置任何直播源地址。
README「推荐仓库」章节列出的第三方公开仓库仅供参考，内容由各自作者维护，版权归各自作者所有。
用户自行添加的仓库地址只保存在本机 userData，不随源码分发。
本项目不提供、不存储、不转播任何音视频内容。
