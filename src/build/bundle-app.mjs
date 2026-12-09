/**
 * 运行时打包：esbuild 把 src/app 打包压缩为单个带内容 hash 的脚本，
 * 并把 source map 重定向到【内部排障材料目录】——公开 outDir 中绝不保留 .map。
 */
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, rmSync, copyFileSync } from 'node:fs';
import path from 'node:path';

const APP_ENTRY = path.resolve(import.meta.dirname, '../app/main.js');
const CSS_SRC = path.resolve(import.meta.dirname, '../app/styles.css');

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

/**
 * @param {object} o
 * @param {string} o.outDir        公开包/站点的根目录（脚本写入 outDir/assets）
 * @param {string} o.coursewareId
 * @param {string} o.version
 * @param {string} o.theme        主题标识 v1/v2/fable/...
 * @param {string} o.buildId
 * @param {string} [o.mapOut]     内部 source map 输出完整路径（app.<hash>.js.map）
 * @returns {Promise<{jsFile:string,cssFile:string,jsSha256:string,cssSha256:string,mapFile:string|null}>}
 */
export async function bundleRuntime(o) {
  const assetsDir = path.join(o.outDir, 'assets');
  mkdirSync(assetsDir, { recursive: true });

  const tmpJs = path.join(assetsDir, '.bundle.tmp.js');
  const tmpMap = tmpJs + '.map';
  rmSync(tmpJs, { force: true });
  rmSync(tmpMap, { force: true });

  await build({
    entryPoints: [APP_ENTRY],
    outfile: tmpJs,
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['chrome110', 'es2020'],
    sourcemap: true,
    sourcesContent: true,
    legalComments: 'none',
    define: {
      __SL_BUILD_ID__: JSON.stringify(o.buildId),
      __SL_COURSEWARE_ID__: JSON.stringify(o.coursewareId),
      __SL_VERSION__: JSON.stringify(o.version),
    },
    logLevel: 'warning',
  });

  let js = readFileSync(tmpJs, 'utf8');
  // 去掉公开脚本末尾的 sourceMappingURL 引用（map 只保存在内部）
  js = js.replace(/\/\/# sourceMappingURL=\.bundle\.tmp\.js\.map\s*$/g, '').trimEnd() + '\n';
  const jsBuf = Buffer.from(js, 'utf8');
  const jsHash = sha256(jsBuf).slice(0, 10);
  const jsFile = `app.${jsHash}.js`;
  writeFileSync(path.join(assetsDir, jsFile), jsBuf);
  rmSync(tmpJs, { force: true });

  let mapFile = null;
  if (o.mapOut) {
    const map = JSON.parse(readFileSync(tmpMap, 'utf8'));
    map.file = jsFile;
    // sources 规范化为仓库内相对路径形式（../../src/app/... -> src/app/...）
    map.sources = (map.sources || []).map((s) => s.replace(/^(\.\.\/)+/, ''));
    mkdirSync(path.dirname(o.mapOut), { recursive: true });
    mapFile = path.basename(o.mapOut);
    writeFileSync(o.mapOut, JSON.stringify(map, null, 2));
  }
  rmSync(tmpMap, { force: true });

  // CSS 同样按内容 hash 命名
  const cssBuf = readFileSync(CSS_SRC);
  const cssHash = sha256(cssBuf).slice(0, 10);
  const cssFile = `app.${cssHash}.css`;
  writeFileSync(path.join(assetsDir, cssFile), cssBuf);

  return {
    jsFile,
    cssFile,
    jsSha256: sha256(jsBuf),
    cssSha256: sha256(cssBuf),
    mapFile,
  };
}

export function writeIndexHtml(outDir, { jsFile, cssFile, title, lang = 'zh-CN' }) {
  const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <title>${title}</title>
  <link rel="stylesheet" href="assets/${cssFile}" />
</head>
<body>
  <div id="app">
    <div class="loading"><div class="spin"></div><div>正在打开手语公开课…</div></div>
  </div>
  <script src="assets/${jsFile}"></script>
</body>
</html>
`;
  writeFileSync(path.join(outDir, 'index.html'), html);
}

export { copyFileSync };
