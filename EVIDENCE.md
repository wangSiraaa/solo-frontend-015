# 手语公开课 · 交付与核对证据（自动生成）

- 生成时间：2026-12-09T15:20:51.621Z
- 核对方式：Playwright 驱动真实 Chromium（headless），全新浏览器上下文；离线/故障场景阻断本机之外的所有网络访问
- 结论：**38/38 项检查通过**

## 1. 包体积与性能预算（保留的实测数据）

| v1.0.0 完整教学包 zip | 292810 字节（285.9 KiB），上限 4 MiB；sha256 c9d1fbbdb2b91da566ea997c… |
| v1.1.0 完整教学包 zip | 287825 字节（281.1 KiB），上限 4 MiB；sha256 02de3d74a3399e2d496dedb8… |
| v1.0.0 合成媒体合计 | 285899 字节（279.2 KiB），上限 2 MiB |
| v1.1.0 合成媒体合计 | 280576 字节（274 KiB），上限 2 MiB |
| 在线初访脚本正文（Resource Timing decodedBodySize） | 32190 字节（31.4 KiB），预算 180 KiB；脚本文件 assets/app.6b4c23b42b.js 磁盘 31.4 KiB |
| 打开课页→分段列表可点（页面内 performance.now） | 474 ms；Node 墙钟 选课卡 439 ms / 分段列表 580 ms |
| 打开可用包→第一段实际 playing（离线 v1 深链实测） | canplay 634 ms；**playing 688 ms**（Node 墙钟 751 ms） |
| 一小节变更（1.0.0→1.1.0 仅 seg-02）增量更新传输量 | 载荷 113096 字节（110.4 KiB），变化文件 7 个、复用未变文件 10 个；含通道/清单的 /update/ HTTP 字节 117925（115.2 KiB）；整包 v2 为 287825 字节，增量约为整包的 39.3% |

变化文件清单：

```json
[
  {
    "path": "assets/app.6b4c23b42b.js",
    "bytes": 32190,
    "sha256": "6b4c23b42bfaf1f98cc6f8b36776a469dcf9c41da800d9e033fc24a28c0eeb16"
  },
  {
    "path": "data/courses.json",
    "bytes": 5956,
    "sha256": "937910e8cc66c29a3701bbfc8e611f4f13a88f5eaf3d177ea169f526e3685c61"
  },
  {
    "path": "index.html",
    "bytes": 519,
    "sha256": "3d524277bedd2f721729db56ac7f1c775107de90505219413d13e5aaedcb538a"
  },
  {
    "path": "media/seg-02-wave.mp4",
    "bytes": 11527,
    "sha256": "c17ef705758377bba5f041558a1ea8ac3789297a910664e8064cc0aa7058e567"
  },
  {
    "path": "practice/seg-02-wave.png",
    "bytes": 62065,
    "sha256": "46efdebf208d8796874160f9f586a04f1ca1ac5959d69a66c9a98c5d98bd2083"
  },
  {
    "path": "subtitles/seg-02-wave.vtt",
    "bytes": 259,
    "sha256": "373d57df728ef6954cc08324fe01576c4dfb7922bf77ca7cf50bbc7e80113d04"
  },
  {
    "path": "离线使用说明.txt",
    "bytes": 580,
    "sha256": "2c60968c08631e2afd9aee71f95f395b3b1c0e7e91442d0b277e1cbcec520be8"
  }
]
```

## 2. 两次真实产物在 Chrome 中的核对矩阵

| 场景 | 结果 | 关键实测 |
| --- | --- | --- |
| 在线根路径 / | ✅ 学完 4 段 | 各段 playing(ms)：seg-01=3693, seg-02=8035, seg-03=14134, seg-04=17997 |
| 在线前缀 /slc/ | ✅ | seg-01 playing 4016 ms；请求前缀化：true |
| 离线 v1 解包包（全新会话+断外网） | ✅ 学完 4 段 | 各段：seg-01@1.0.0 fp=6089bada；seg-02@1.0.0 fp=47a7761a；seg-03@1.0.0 fp=c7af2841；seg-04@1.0.0 fp=afcad9a2 |
| 离线 v2 解包包 | ✅ seg-02 核对 | 1.1.0 规范帧 fp=c3cb33e2 |
| 半途更新中断 | ✅ 旧包完好可播 | 中断传输 38665 B 后退出码 10；旧版 seg-02 指纹一致：true |
| 完整增量更新后 | ✅ 新包可播且同 v2 | 指纹一致：true；哈希一致：true |
| 真实失败记录→内部诊断 | ✅ | inc-20261209T15202-4c8f0c；缺段 seg-03；HTTP 404 |
| 三段虚构课件 | ✅ | fable-a(fable-sign-alpha@0.1.0) fp=1872942d；fable-b(fable-sign-beta@0.2.0) fp=e9b2ed42；fable-c(fable-sign-gamma@0.3.0) fp=c8b6706f |

## 3. 同名视频四要素核对（seg-02-wave.mp4 在两版中同名不同内容）

| 要素 | v1.0.0（旧版） | v1.1.0（新版） |
| --- | --- | --- |
| 课件标识 | slc-course-greetings@1.0.0 / slc-course-greetings-1.0.0 | slc-course-greetings@1.1.0 / slc-course-greetings-1.1.0 |
| 脚本 | assets/app.1bb857da98.js | assets/app.6b4c23b42b.js |
| 实际画面指纹（t=1.5 规范帧） | 47a7761a（蓝/黄，角标 S02·V1.0） | c3cb33e2（紫红/粉，角标 S02·V1.1） |
| 可见字幕 | 第二个动作：挥手问好 / 手掌张开，五指并拢，掌心向前 / 以肘部带动，左右摆动三次 | 第二个动作：挥手问好（修订版） / 手掌张开，掌心朝向自己，指尖朝上 / 以手腕带动，左右轻摆三次，幅度小而清晰 |
| 当前练习图指纹 | 0d96248d | 535b825f |
| 同名视频 sha256 | 004e29e399b40be3fbb56122… | c17ef705758377bba5f04155… |

差异判定（全部为 true 才通过）：{
  "version": true,
  "buildId": true,
  "script": true,
  "frameFp": true,
  "practiceFp": true,
  "videoBytes": true,
  "practiceBytes": true,
  "captionText": true,
  "v1HasOldWording": true,
  "v2HasNewWording": true
}

## 4. 教室场景请求来源

{
  "hosts": {
    "127.0.0.1:8120": 24
  },
  "allLoopback": true,
  "dataFromLocal": 2,
  "mediaFromLocal": true,
  "logSummary": {
    "entries": 25,
    "bytes": 404289,
    "byPath": {
      "/": {
        "count": 3,
        "bytes": 1557,
        "statuses": {
          "200": 3
        }
      },
      "/assets/app.da60ec1b71.css": {
        "count": 2,
        "bytes": 22720,
        "statuses": {
          "200": 2
        }
      },
      "/assets/app.1bb857da98.js": {
        "count": 2,
        "bytes": 64380,
        "statuses": {
          "200": 2
        }
      },
      "/course-manifest.json": {
        "count": 2,
        "bytes": 6792,
        "statuses": {
          "200": 2
        }
      },
      "/data/courses.json": {
        "count": 2,
        "bytes": 11678,
        "statuses": {
          "200": 2
        }
      },
      "/subtitles/seg-01-intro.vtt": {
        "count": 2,
        "bytes": 372,
        "statuses": {
          "200": 2
        }
      },
      "/media/seg-01-intro.mp4": {
        "count": 2,
        "bytes": 20288,
        "statuses": {
          "206": 2
        }
      },
      "/practice/seg-01-intro.png": {
        "count": 1,
        "bytes": 60574,
        "statuses": {
          "200": 1
        }
      },
      "/subtitles/seg-02-wave.vtt": {
        "count": 1,
        "bytes": 217,
        "statuses": {
          "200": 1
        }
      },
      "/media/seg-02-wave.mp4": {
        "count": 1,
        "bytes": 16319,
        "statuses": {
          "206": 1
        }
      },
      "/practice/seg-02-wave.png": {
        "count": 1,
        "bytes": 62596,
        "statuses": {
          "200": 1
        }
      },
      "/subtitles/seg-03-numbers.vtt": {
        "count": 1,
        "bytes": 274,
        "statuses": {
          "200": 1
        }
      },
      "/media/seg-03-numbers.mp4": {
        "count": 1,
        "bytes": 6741,
        "statuses": {
          "206": 1
        }
      },
      "/practice/seg-03-numbers.png": {
        "count": 1,
        "bytes": 52135,
        "statuses": {
          "200": 1
        }
      },
      "/subtitles/seg-04-thanks.vtt": {
        "count": 1,
        "bytes": 256,
        "statuses": {
          "200": 1
        }
      },
      "/media/seg-04-thanks.mp4": {
        "count": 1,
        "bytes": 12307,
        "statuses": {
          "206": 1
        }
      },
      "/practice/seg-04-thanks.png": {
        "count": 1,
        "bytes": 65083,
        "statuses": {
          "200": 1
        }
      }
    }
  },
  "note": "教室场景的课程数据、清单、视频、字幕、练习图全部来自解包目录经 127.0.0.1:8120 提供的本机请求；浏览器记录中无任何外部主机。"
}

HAR 与逐请求记录：`verify/reports/har/offline-v1.har`、`verify/reports/logs/offline-v1.access.jsonl`。

## 5. 公开范围与下载响应

- 下载响应：v1: HTTP 200 application/zip / attachment; filename="slc-course-greetings-1.0.0.zip" / 292810B 哈希一致=true；
  v2: HTTP 200 application/zip / attachment; filename="slc-course-greetings-1.1.0.zip" / 287825B 哈希一致=true
- zip 条目清单：`verify/reports/results.json` 中 `scenarios.zipEntries_v1/v2`；扫描结果 `verify/reports/scope-scan.json`
- 结论：site/ 与两个 zip 只含 index.html、assets/app.*.js/css、data/courses.json、course-manifest.json、subtitles/*.vtt、media/*.mp4、practice/*.png、离线使用说明.txt（站点另含 downloads/ 与 update/ 发布通道）；**不含 src/、*.map、internal/、diagnostics/、verify/、tools/、排障记录或构建脚本**；公开服务器对这些路径返回 404。

## 6. 内部排障核验与换包

- 正确材料诊断结果：`verify/reports/diagnosis-correct.txt`（JSON：`diagnosis-correct.json`）
- 换包矩阵：`verify/reports/swap-matrix.json` 与 `swap-matrix-script.txt`
- 行为：正确材料 → 核验通过，定位 `seg-03「数字一到五」` 缺失 `media/seg-03-numbers.mp4`，堆栈经 source map 还原到 `src/app/player-controller.js`、`src/app/report.js` 等原工程位置；换上 v1.1 或 fable-a/b/c 材料 → 退出码 2、“无法核实”；固定目录换入 fable-a 再换回正确材料 → 恢复可查。

## 7. 全部检查项

| 结果 | ID | 检查 | 实测/明细 |
| --- | --- | --- | --- |
| ✅ | SIZE-1 | 每版合成媒体 ≤ 2 MiB | {"v1MediaKiB":279.2,"v2MediaKiB":274} |
| ✅ | SIZE-2 | 完整教学包 ≤ 4 MiB | {"v1ZipKiB":285.9,"v2ZipKiB":281.1} |
| ✅ | DL-1 | 下载响应 200 且为 application/zip + attachment | {"v1":{"url":"http://127.0.0.1:8110/downloads/slc-course-greetings-1.0.0.zip","status":200,"ms":307,"contentType":"application/zip","contentDisposition":"attachment; filename=\"slc-course-greetings-1.0.0.zip\"","contentL |
| ✅ | DL-2 | 下载响应体与发布 zip 逐字节一致 | {"v1":true,"v2":true} |
| ✅ | SCOPE-ZIP-v1 | v1 zip 条目无源码/排障/映射材料 | [] |
| ✅ | SCOPE-TREE-v1 | v1 解包内容无构建前源码/排障材料/sourcemap 引用 | {"path":[],"content":[]} |
| ✅ | SCOPE-ZIP-v2 | v2 zip 条目无源码/排障/映射材料 | [] |
| ✅ | SCOPE-TREE-v2 | v2 解包内容无构建前源码/排障材料/sourcemap 引用 | {"path":[],"content":[]} |
| ✅ | SCOPE-SITE | 公开网站 site/ 无源码/排障/map | {"path":[],"content":[]} |
| ✅ | SCOPE-HTTP | 公开服务器不提供源码/排障/map（均 404） | {"/internal/registry.json":404,"/src/app/main.js":404,"/internal/diagnostics/slc-course-greetings-1.0.0/app.js.map":404,"/assets/app.d23cd1a615.js.map":404,"/../package.json":404} |
| ✅ | DL-CHROME | Chrome 离线页点击下载得到正确 zip（文件名+哈希） | {"suggested":"slc-course-greetings-1.0.0.zip","sha":"c9d1fbbdb2b91da5","errors":[]} |
| ✅ | PERF-SCRIPT | 初访到分段可选只加载脚本正文 ≤ 180 KiB | {"catalogWallMs":439,"segmentListWallMs":580,"segmentListInPageMs":474,"scriptBytesFromTiming":32190,"scriptKiB":31.4,"scriptCount":4,"jsFile":"assets/app.6b4c23b42b.js","jsDiskBytes":32190,"jsDiskKiB":31.4,"budgetKiB":1 |
| ✅ | ONLINE-NAV | 根路径选课→分段列表可用 | {"catalogWallMs":439,"segmentListWallMs":580} |
| ✅ | ONLINE-FLOW | 根路径 4 个分段均真实播放并完成视频/提示/练习顺序 | [{"id":"seg-01","playingMs":3693},{"id":"seg-02","playingMs":8035},{"id":"seg-03","playingMs":14134},{"id":"seg-04","playingMs":17997}] |
| ✅ | ONLINE-SEG02-CUE | 在线 v1.1 第 2 段可见字幕为修订文案 | [{"expected":"第二个动作：挥手问好（修订版）","observed":"第二个动作：挥手问好（修订版）","match":true},{"expected":"手掌张开，掌心朝向自己，指尖朝上","observed":"手掌张开，掌心朝向自己，指尖朝上","match":true},{"expected":"以手腕带动，左右轻摆三次，幅度小而清晰","observed":"以手腕带动，左右轻摆三次，幅度小而清晰","mat |
| ✅ | PREFIX-FLOW | 带路径前缀 /slc 下选课→分段→视频/提示/练习走通 | {"playingMs":4016,"allPrefixed":true} |
| ✅ | PREFIX-URL | 前缀场景所有请求都在 /slc/ 下且为本机 | ["/slc/","/slc/assets/app.6b4c23b42b.js","/slc/assets/app.da60ec1b71.css","/slc/course-manifest.json","/slc/data/courses.json","/slc/subtitles/seg-01-intro.vtt","/slc/media/seg-01-intro.mp4","/slc/practice/seg-01-intro.p |
| ✅ | TTP-OFFLINE | 打开可用包到第一段实际可播放（playing）有实测时间 | {"nodeWallMs":751,"firstCanPlayInPageMs":634,"firstPlayingInPageMs":688} |
| ✅ | OFFLINE-V1-FLOW | 下载包解包后全新会话无网上完 4 段 | ["seg-01","seg-02","seg-03","seg-04"] |
| ✅ | PROVENANCE | 教室场景数据来自解包包的本机请求（data/manifest/media 均 200，无外部主机） | {"hosts":{"127.0.0.1:8120":24},"dataPaths":["/data/courses.json","/course-manifest.json"],"mediaCount":4} |
| ✅ | IDENTITY-DIFF | 同名 seg-02 在两包中：课件标识/画面指纹/字幕/练习全部可区分 | {"version":true,"buildId":true,"script":true,"frameFp":true,"practiceFp":true,"videoBytes":true,"practiceBytes":true,"captionText":true,"v1HasOldWording":true,"v2HasNewWording":true} |
| ✅ | DELTA-CONTENT | 仅第 2 小节材料变化，其余分段媒体逐字节相同 | {"sameNameVideoV1":"004e29e399b40be3fbb56122a29eb74ef4dcf2cfcc72021f09bd0a1651bd1a62","sameNameVideoV2":"c17ef705758377bba5f041558a1ea8ac3789297a910664e8064cc0aa7058e567","seg02VideoDifferent":true,"practiceV1":"a86043d0 |
| ✅ | UPDATE-ABORT | 新版下载中断时更新器非零退出并报告中断 | {"exit":10,"bytes":38665} |
| ✅ | UPDATE-OLD-INTACT | 中断后教师旧版 v1 清单与 seg-02 媒体哈希不变 | {"version":"1.0.0"} |
| ✅ | UPDATE-OLD-PLAY | 中断后 Chrome 中旧版 seg-02 仍可播放且画面/练习指纹不变 | {"playingMs":2481,"segmentId":"seg-02","frameFp":"47a7761a","expectedFp":"47a7761a","fpMatch":true,"practiceFp":"0d96248d","expectedPracticeFp":"0d96248d","pfMatch":true,"version":"1.0.0"} |
| ✅ | UPDATE-OK | 新版材料到齐后增量更新成功且全部哈希校验通过 | {"transferredBytes":113096,"files":["assets/app.6b4c23b42b.js","data/courses.json","index.html","media/seg-02-wave.mp4","practice/seg-02-wave.png","subtitles/seg-02-wave.vtt","离线使用说明.txt"],"reused":10} |
| ✅ | UPDATE-DELTA-SIZE | 一小节变更的增量传输量显著小于整包 | {"deltaPayloadBytes":113096,"deltaPayloadKiB":110.4,"changedFiles":[{"path":"assets/app.6b4c23b42b.js","bytes":32190,"sha256":"6b4c23b42bfaf1f98cc6f8b36776a469dcf9c41da800d9e033fc24a28c0eeb16"},{"path":"data/courses.json |
| ✅ | UPDATE-NEW-PLAY | 更新到齐后的 v1.1.0 安装目录可播放且画面与发布 v2 一致 | {"version":"1.1.0","frameFp":"c3cb33e2","publishedV2Fp":"c3cb33e2","fpMatch":true,"manifestOk":true,"mediaShaOk":true} |
| ✅ | INCIDENT-REAL | Chrome 对缺段包产生真实失败记录（含错误码/404 探测/真实堆栈）并归档 | {"recordId":"inc-20261209T15202-4c8f0c","recordPath":"internal/incidents/playback-failure-inc-20261209T15202-4c8f0c.json","segmentId":"seg-03","mediaError":{"code":4,"name":"MEDIA_ERR_SRC_NOT_SUPPORTED","message":"MEDIA_ |
| ✅ | DIAG-OK | 正确排障材料核验通过：查出 seg-03 缺失且堆栈还原到原工程 | {"exit":0,"artifact":"missing","origin":["src/app/report.js","src/app/report.js","src/app/player-controller.js"]} |
| ✅ | DIAG-SWAP-slc-course-greetings-1.1.0 | 换上别包材料 slc-course-greetings-1.1.0 提示无法核实 | {"exit":2,"reasons":["版本不一致：记录=1.0.0，材料=1.1.0","构建号不一致：记录=slc-course-greetings-1.0.0，材料=slc-course-greetings-1.1.0"]} |
| ✅ | DIAG-SWAP-fable-sign-alpha-0.1.0 | 换上别包材料 fable-sign-alpha-0.1.0 提示无法核实 | {"exit":2,"reasons":["课件标识不一致：记录=slc-course-greetings，材料=fable-sign-alpha","版本不一致：记录=1.0.0，材料=0.1.0"]} |
| ✅ | DIAG-SWAP-fable-sign-beta-0.2.0 | 换上别包材料 fable-sign-beta-0.2.0 提示无法核实 | {"exit":2,"reasons":["课件标识不一致：记录=slc-course-greetings，材料=fable-sign-beta","版本不一致：记录=1.0.0，材料=0.2.0"]} |
| ✅ | DIAG-SWAP-fable-sign-gamma-0.3.0 | 换上别包材料 fable-sign-gamma-0.3.0 提示无法核实 | {"exit":2,"reasons":["课件标识不一致：记录=slc-course-greetings，材料=fable-sign-gamma","版本不一致：记录=1.0.0，材料=0.3.0"]} |
| ✅ | DIAG-DIR-SWAP | 固定材料目录：换别包→无法核实；换回正确→仍可查 | [{"step":"放入正确材料","exit":0,"ok":true},{"step":"换上 fable-a 材料","exit":2,"ok":true,"reasons":["课件标识不一致：记录=slc-course-greetings，材料=fable-sign-alpha","版本不一致：记录=1.0.0，材料=0.1.0","构建号不一致：记录=slc-course-greetings-1.0.0，材料=fable-s |
| ✅ | DIAG-MATRIX-SCRIPT | verify-swap-matrix 全矩阵通过 | ✅ 换包核验行为符合预期：别包材料均提示无法核实，正确材料可查。 |
| ✅ | FABLES | 三段虚构课件均在 Chrome 中完整可学，标识/画面/练习指纹各自不同且无错误 | [{"dir":"fable-a","badge":"fable-sign-alpha · 0.1.0","frameFp":"1872942d","practiceFp":"2a73dc01","cues":2,"errs":0},{"dir":"fable-b","badge":"fable-sign-beta · 0.2.0","frameFp":"e9b2ed42","practiceFp":"cb401930","cues": |
| ✅ | NO-PAGE-ERRORS | 正常场景浏览器控制台/页面无未捕获错误 | [] |

## 8. 复现方式

```bash
npm install
npm run build      # 生成 site/、release/*.zip、fixtures/fictional、internal/diagnostics
npm run verify     # 重新执行本核对并刷新 EVIDENCE.md
npm run diagnose   # 用最新真实记录 + 正确材料做一次内部诊断
npm run diagnose:swap
npm start          # 本机 127.0.0.1:8080 打开公开站点
npm run start:prefix   # 以 /slc 前缀打开
```

截图：`verify/reports/screenshots/`（在线/离线/前缀/中断后/更新安装/故障面板/三段虚构课件）。
