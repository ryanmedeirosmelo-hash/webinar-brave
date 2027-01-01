// Gera public/vsl/player.js (colado em páginas externas) e hls.js (baixado só quando preciso).
import { build } from "esbuild";

const common = { bundle: true, minify: true, target: "es2019", outdir: "public/vsl", logLevel: "warning" };
await Promise.all([
  build({ ...common, entryPoints: { player: "src/vsl-player/player.ts" }, format: "iife" }),
  build({ ...common, entryPoints: { hls: "src/vsl-player/hls.ts" }, format: "iife", globalName: "__vslHls" }),
]);
