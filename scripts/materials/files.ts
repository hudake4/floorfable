import { mkdir, writeFile } from "node:fs/promises";

const FOLDER = new URL("../../public/materials/", import.meta.url);
const SOURCE = "https://dl.polyhaven.org/file/ph-assets";

export async function createMaterialsFolder(): Promise<void> {
  await mkdir(FOLDER, { recursive: true });
}

export async function download(path: string): Promise<Buffer> {
  const response = await fetch(`${SOURCE}/${path}`);
  if (!response.ok) {
    throw new Error(`${path}: ${response.status}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

export async function save(name: string, bytes: Uint8Array): Promise<void> {
  await writeFile(new URL(name, FOLDER), bytes);
  console.info(`${name}  ${(bytes.length / 1024).toFixed(0)} KB`);
}
