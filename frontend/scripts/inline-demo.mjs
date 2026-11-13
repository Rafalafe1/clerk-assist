// Turns the demo build (dist-demo/) into one self-contained HTML page for hosting as an artifact.
import fs from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist-demo");
const out = path.resolve(process.argv[3] ?? "../demo/clerk-assist-demo.html");
const html = fs.readFileSync(path.join(dist, "index.html"), "utf8");

const js = [...html.matchAll(/<script[^>]*src="([^"]+)"[^>]*><\/script>/g)].map((m) => fs.readFileSync(path.join(dist, m[1]), "utf8"));
const css = [...html.matchAll(/<link[^>]*rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g)].map((m) => fs.readFileSync(path.join(dist, m[1]), "utf8"));

const page = [
  "<title>Clerk Assist</title>",
  `<style>${css.join("\n")}</style>`,
  '<div id="root"></div>',
  `<script type="module">${js.join("\n").replace(/<\/script/gi, "<\\/script")}</script>`,
  "",
].join("\n");

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`Wrote ${path.relative(process.cwd(), out)} (${(page.length / 1024).toFixed(0)} KB)`);
