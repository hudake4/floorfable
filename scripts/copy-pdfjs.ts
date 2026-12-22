import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";

import { z } from "zod";

const RUNTIME_FOLDERS = ["cmaps", "iccs", "standard_fonts", "wasm"];
const source = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const destination = new URL("../public/pdfjs/", import.meta.url);
const versionFile = new URL("version.txt", destination);

const manifest = await readFile(new URL("package.json", source), "utf8");
const { version } = z.object({ version: z.string() }).parse(JSON.parse(manifest));

if ((await readCopiedVersion()) !== version) {
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  await cp(new URL("build/pdf.worker.min.mjs", source), new URL("pdf.worker.min.mjs", destination));
  await Promise.all(
    RUNTIME_FOLDERS.map(async (folder) =>
      cp(new URL(folder, source), new URL(folder, destination), { recursive: true }),
    ),
  );
  await writeFile(versionFile, version);
}

async function readCopiedVersion(): Promise<string | null> {
  try {
    return await readFile(versionFile, "utf8");
  } catch {
    return null;
  }
}
