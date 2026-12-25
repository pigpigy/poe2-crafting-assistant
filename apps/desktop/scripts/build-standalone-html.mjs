import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = dirname(fileURLToPath(import.meta.url));
const desktopDir = resolve(scriptDir, "..");
const repoRoot = resolve(desktopDir, "../..");
const distDir = resolve(desktopDir, "dist");
const assetsDir = resolve(distDir, "assets");
const viteBin = resolve(repoRoot, "node_modules/.bin/vite");
const esbuildBin = resolve(repoRoot, "node_modules/.bin/esbuild");
const outHtmlPath = resolve(repoRoot, "poe2-crafting-simulator.html");

execFileSync(viteBin, ["build"], {
  cwd: desktopDir,
  stdio: "inherit",
});

const assetFiles = readdirSync(assetsDir);
const jsFile = assetFiles.find((name) => name.endsWith(".js"));
const cssFile = assetFiles.find((name) => name.endsWith(".css"));

if (!jsFile || !cssFile) {
  throw new Error(`未在 ${assetsDir} 找到完整的 JS/CSS 构建产物`);
}

const rawCss = readFileSync(resolve(assetsDir, cssFile), "utf8");
const safeCss = rawCss.replace(/<\/style/gi, "<\\/style");

const iifeJs = execFileSync(
  esbuildBin,
  [
    resolve(assetsDir, jsFile),
    "--bundle",
    "--format=iife",
    "--minify",
    "--charset=utf8",
  ],
  {
    cwd: repoRoot,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  },
);

const safeJs = iifeJs.replace(/<\/script/gi, "<\\/script");

const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#0b0b0e" />
    <meta
      name="description"
      content="POE2 1.0.1 模拟做装工坊：基于 @poe2/engine 与 @poe2/parser 的离线概率模拟与制作指引原型。"
    />
    <title>POE2 1.0.1 模拟做装工坊（离线单文件版）</title>
    <style>${safeCss}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>${safeJs}</script>
  </body>
</html>
`;

writeFileSync(outHtmlPath, html, "utf8");
const sizeKb = (Buffer.byteLength(html, "utf8") / 1024).toFixed(1);
console.log(`已生成离线单文件 HTML：${outHtmlPath} (${sizeKb} KB)`);
