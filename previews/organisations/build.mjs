import { build } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const root = process.cwd();
const result = await build({
  configFile: false,
  plugins: [vue()],
  resolve: { alias: { "~": root, "@": root } },
  define: { "process.env.NODE_ENV": '"production"' },
  build: {
    write: false,
    minify: true,
    lib: {
      entry: resolve("previews/organisations/main.js"),
      name: "OrganisationPreview",
      formats: ["iife"],
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
const js = result[0].output.find((x) => x.type === "chunk").code;
const css = await readFile("previews/organisations/styles.css", "utf8");
await mkdir("previews/organisations/dist", { recursive: true });
await writeFile(
  "previews/organisations/dist/organisation-preview.html",
  `<!doctype html><html class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>launchctl — Organisation component preview</title><style>${css}</style></head><body><div id="app"></div><script>${js.replaceAll("</script", "<\\/script")}</script></body></html>`,
);
