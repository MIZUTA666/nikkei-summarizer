import * as esbuild from "esbuild";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

// dist/extension … Chrome拡張（chrome://extensions で読み込む）
// dist/web       … スマホ用Webアプリ（GitHub Pages などに置く）
const watch = process.argv.includes("--watch");

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist/extension", { recursive: true });
mkdirSync("dist/web", { recursive: true });
cpSync("static", "dist/extension", { recursive: true });
cpSync("web", "dist/web", { recursive: true });
cpSync("static/styles.css", "dist/web/styles.css");

// Web版は公開のたびに版番号を付けて、古いファイルがキャッシュから使われないようにする
const buildTime = new Date().toISOString();
const version = buildTime.replace(/\D/g, "").slice(0, 14);
for (const file of ["dist/web/index.html", "dist/web/settings.html"]) {
  const html = readFileSync(file, "utf8").replace(/(src|href)="(app\.js|settings\.js|styles\.css)"/g, `$1="$2?v=${version}"`);
  writeFileSync(file, html);
}
writeFileSync("dist/web/sw.js", readFileSync("dist/web/sw.js", "utf8").replaceAll("__BUILD_VERSION__", version));

const common = {
  bundle: true,
  format: "esm",
  platform: "browser",
  sourcemap: true,
  minify: !watch,
  logLevel: "info",
};

const builds = [
  {
    ...common,
    entryPoints: { background: "src/background.ts", sidepanel: "src/sidepanel.ts", options: "src/options.ts" },
    outdir: "dist/extension",
    target: "chrome120",
  },
  {
    ...common,
    entryPoints: { app: "src/web/app.ts", settings: "src/web/settings.ts" },
    outdir: "dist/web",
    define: { __BUILD_TIME__: JSON.stringify(buildTime) },
    target: ["chrome120", "safari16"],
  },
];

if (watch) {
  for (const b of builds) await (await esbuild.context(b)).watch();
} else {
  await Promise.all(builds.map((b) => esbuild.build(b)));
}
