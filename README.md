# 手语公开课 · 可离线分发的分段课程系统（fe-sec-015）

社区手语公开课的从零实现：学员通过链接在线选课、进入指定分段，按
**分段视频 → 文字提示 → 练习图** 的顺序上课；教师可下载自包含教学包，
在没有网络的教室用本机地址（`http://127.0.0.1`）完整上完一课。
系统同时提供两版真实发布产物、半途更新的原子性保障、同名视频的课件身份核对，
以及与公开产物严格隔离的内部排障核验工具。

## 目录结构

```
src/
  app/                  前端运行时【原工程源码】（esbuild 打包后才发布）
    main.js             启动 + hash 路由（#/、#/course/:id、…/segment/:sid、#/offline）
    data.js             相对路径加载 course-manifest.json + data/courses.json
    player-controller.js 视频/VTT 字幕/画面指纹/失败记录
    report.js           真实播放失败记录（含堆栈、课件标识、HTTP 探测）
    views/              选课页、分段列表、学习页、身份核对卡、离线下载页
    styles.css
  build/                构建脚本：内容事实来源、合成媒体、打包、zip、排障材料
  server/static-server.mjs  零依赖静态服务器（Range/HEAD/前缀/下载头/JSONL 日志，仅绑 127.0.0.1）
content/                （预留）课程内容
tools/
  fonts/                构建期中文字体（不进任何产物）
  update-package.mjs    教师侧文件级增量更新器（staging+哈希校验+中断安全）
site/                   【公开网站构建产物】= 最新 1.1.0 包 + downloads/ + update/
release/
  slc-course-greetings-1.0.0/(.zip)   第一次真实发布（旧版，seg-02 旧动作）
  slc-course-greetings-1.1.0/(.zip)   第二次真实发布（seg-02 一小节修订）
fixtures/fictional/     三段虚构课件 fable-a/b/c（仅 Chrome 核对与换包测试，不公开）
internal/               【内部，绝不发布】
  registry.json         课件标识 → 产物/分段/排障材料索引
  diagnostics/<课件>-<版本>/  app.js.map + diagnostic-manifest.json + package-manifest.json
  incidents/            Chrome 跑出的真实播放失败记录
  tools/diagnose.mjs            排障核验 CLI（绑定校验 + source map 还原 + 缺段判定）
  tools/verify-swap-matrix.mjs 换包矩阵
verify/                 Playwright/Chromium 端到端核对套件与实测证据
  run-verify.mjs        主核对脚本（联网/前缀/下载/离线/半途更新/故障/换包/虚构课件）
  reports/              results.json、metrics.json、scope-scan.json、HAR、日志、截图、EVIDENCE 数据
EVIDENCE.md             本次实测的全部数字与结论（运行 npm run verify 重新生成）
```

## 快速开始

```bash
npm install
npm run build      # 生成媒体、site/、两个发布 zip、三个虚构课件、内部排障材料
npm run verify     # 用真实 Chromium 跑全部核对并刷新 EVIDENCE.md（约 3–6 分钟）
npm start          # 公开网站 http://127.0.0.1:8080/
npm run start:prefix   # 前缀方式 http://127.0.0.1:8080/slc/
npm run diagnose   # 用最新失败记录 + 正确排障材料做内部诊断
npm run diagnose:swap  # 换包矩阵（正确材料可查、别包材料“无法核实”）
```

无 root 的 Linux 环境若 Chromium 缺少系统库，`bash verify/lib/setup-chrome-libs.sh`
会把 Debian 依赖 deb 解压到 `~/.local/chrome-libs`，验证脚本自动加入 `LD_LIBRARY_PATH`。

## 产品行为对照需求

- **根路径与路径前缀均可打开**：全站使用相对路径 + hash 路由，`npm run start:prefix`
  以 `/slc` 挂载；验证同时覆盖 `http://127.0.0.1:8110/` 与 `http://127.0.0.1:8111/slc/`。
- **顺序学习**：每个分段按 视频（播放到 ended 解锁）→ 文字提示（逐条确认）→
  练习图（加载后才可完成）推进；分段列表也可直接进入任意指定分段。
- **离线独立完课**：zip 自包含（脚本/数据/字幕/视频/练习图/清单）。解包后
  `python3 -m http.server` 或本仓库服务器指向解包目录，Chrome 打开本机地址即可；
  验证用全新浏览器上下文并 `route.abort` 所有非 loopback 请求。
- **半途更新安全**：`tools/update-package.mjs` 只写独立 `--out` 目录，未变化文件按
  哈希复用，变化文件先下 `.part`、sha256 校验通过才就位；`--abort-after-bytes`
  模拟中断时退出码 10，当前旧包目录只读未改，Chrome 中旧版 seg-02 仍可播放且
  画面指纹不变；全部文件校验通过后新版才可使用。
- **同名视频核对**：`media/seg-02-wave.mp4` 在两版中同名但内容不同（画面角标
  `S02 · V1.0` 蓝黄 vs `S02 · V1.1` 紫红、字幕“掌心向前” vs “掌心朝向自己”、
  练习图与画面指纹/练习图指纹均不同）。学习页右侧“课件核对”卡常驻显示
  课件标识、版本、构建号、包指纹、脚本名、当前分段/同名文件、实时画面指纹与
  主色、当前可见字幕、练习图指纹，供教师现场核对。
- **公开范围**：`site/` 与 zip 内只有运行时材料；构建前源码 `src/`、source map、
  `internal/` 排障材料、`verify/`、`tools/` 均不进入公开响应/解包内容；
  source map 只写入 `internal/diagnostics/`；服务器对 `.map` 与敏感路径返回 404。
- **内部排障闭环**：Chrome 对“删除 seg-03 媒体的 v1 包”跑出真实失败记录
  （错误码、HTTP 404 探测、真实压缩堆栈、课件标识），归档到
  `internal/incidents/`。`diagnose.mjs` 校验记录与排障材料的
  coursewareId/version/buildId/脚本名/map 哈希绑定，通过后：
  1. 经 `internal/registry.json` 查出 `slc-course-greetings 1.0.0` 的
     `seg-03「数字一到五」` 期望文件 `media/seg-03-numbers.mp4`；
  2. 对教师包副本做存在性/哈希判定（缺失）；
  3. 用 source map 把堆栈还原到 `src/app/player-controller.js`、
     `src/app/report.js` 等原工程位置。
  换上 v1.1 或 fable-a/b/c 的材料（或把别包材料拷入固定材料目录）→
  退出码 2 并提示“无法核实”；换回正确材料立即恢复可查。

## 体积与预算（本次实测，详见 EVIDENCE.md）

- 两包 zip 均约 0.28–0.29 MiB（限 4 MiB）；每版合成媒体约 0.28 MiB（限 2 MiB）。
- 在线初访脚本正文约 20 KiB 量级（预算 180 KiB）。
- 一小节变更的增量更新传输量、离线包首段 playing 时间均由 `npm run verify`
  实测写入 `EVIDENCE.md` 与 `verify/reports/metrics.json`。

## 说明

所有视频与练习图均为构建脚本用 ImageMagick + ffmpeg 生成的**合成教学材料**
（带版本角标与配色，用于区分课件产物），不含任何外部网络资源或第三方脚本。
