// Build a standalone review of the public story using an explicit asset list.
// This entry has no network client or API target. Never package the whole repo.
import { build } from "vite";
import react from "@vitejs/plugin-react";
import { copyFile, mkdir, readdir, readFile, rename, stat } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const output = resolve(process.argv[2] || join(root, "dist/showcase"));
if (await stat(output).then(info => info.isDirectory(), () => false)) {
  const contents = await readdir(output);
  if (contents.length) throw new Error("Choose an empty output directory for the standalone review build.");
}
// Only ship copy used by the public review. Keep all plural forms of a key.
const sources = [
  "showcase.jsx", "components/LanguageSwitcher.jsx", "components/section/Footer.jsx",
  ...["Home", "Hero", "Story", "Approaches", "Lookbook", "ProjectStudio", "WorkspaceDemo", "Proofs", "WorldClock"]
    .map(name => "pages/Home/" + name + ".jsx"),
];
const copy = (await Promise.all(sources.map(file => readFile(join(root,"src",file), "utf8")))).join("\n");
const reviewLanguages = {
  name: "standalone-languages",
  enforce: "pre",
  async load(id) {
    if (!/\/src\/i18n\/(?:en|fr|ar)\.json$/.test(id)) return null;
    const all = JSON.parse(await readFile(id, "utf8"));
    return JSON.stringify(Object.fromEntries(Object.entries(all).filter(([key]) =>
      copy.includes(JSON.stringify(key.replace(/_(?:zero|one|two|few|many|other)$/, ""))))));
  },
};
await build({
  configFile: false, envFile: false, root,
  plugins: [reviewLanguages, react()],
  build: {
    outDir:output, emptyOutDir:false, copyPublicDir:false,
    rollupOptions: {
      input: join(root, "showcase.html"),
      output: { manualChunks: { motion: ["gsap", "gsap/ScrollTrigger", "gsap/Flip"] } },
      plugins: [{
        name: "check-showcase-boundary",
        generateBundle() {
          for (const id of this.getModuleIds()) {
            if (/\/(?:src\/(?:context|firebase|utils\/newRequest)|node_modules\/(axios|firebase|socket.io-client))[/.]/.test(id)) {
              throw new Error("Unexpected backend client in showcase: " + id);
            }
          }
        },
      }],
    },
  },
});
await rename(join(output,"showcase.html"),join(output,"index.html"));
for (const path of [
  "logo.png",
  ...["instrument-latin", "instrument-latin-ext", "logo-dancing", "playfair-italic-latin", "playfair-italic-latin-ext",
    "playfair-latin", "playfair-latin-ext", "plex-arabic-400", "plex-arabic-600","amiri-bold-arabic"].map(f => "studio/"+f+".woff2"),
  "studio/fonts-LICENSE.txt",
  ...["red","eyes","photographer","aperture","hand","fitting","paper","set","designer","wardrobe","look"].map(f=>"film/"+f+".webp"),
  "film/in-the-right-hands.mp4", "film/studio-loop.mp4", "film/en.vtt", "film/fr.vtt", "film/ar.vtt",
]) {
  const dest = join(output, path);
  await mkdir(dirname(dest),{recursive:true});
  await copyFile(join(root,"public",path),dest);
}
console.log("Standalone review build ready.");
