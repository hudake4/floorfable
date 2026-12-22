// Copies the files pdf.js loads while it runs (its worker, fonts and decoders) to
// public/pdfjs, so the browser gets them from this app. Runs before `dev` and `build`.
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

const from = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const to = new URL("../public/pdfjs/", import.meta.url);
const stamp = new URL("version.txt", to);

const { version } = JSON.parse(await readFile(new URL("package.json", from), "utf8"));
const copied = await readFile(stamp, "utf8").catch(() => null);

// Leave current files alone: an app that is already running may be using them.
if (copied !== version) {
  await rm(to, { recursive: true, force: true });
  await mkdir(to, { recursive: true });
  await cp(new URL("build/pdf.worker.min.mjs", from), new URL("pdf.worker.min.mjs", to));
  for (const folder of ["cmaps", "iccs", "standard_fonts", "wasm"]) {
    await cp(new URL(folder, from), new URL(folder, to), { recursive: true });
  }
  await writeFile(stamp, version);
}
