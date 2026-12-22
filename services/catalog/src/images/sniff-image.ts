export type ImageType = "image/jpeg" | "image/png" | "image/webp" | "image/avif";

const JPEG = Buffer.from("ffd8ff", "hex");
const PNG = Buffer.from("89504e470d0a1a0a", "hex");

export function sniffImage(bytes: Buffer): ImageType | null {
  if (startsWith(bytes, JPEG)) {
    return "image/jpeg";
  }
  if (startsWith(bytes, PNG)) {
    return "image/png";
  }
  const [container, kind, brand] = [textAt(bytes, 0), textAt(bytes, 4), textAt(bytes, 8)];
  if (container === "RIFF" && brand === "WEBP") {
    return "image/webp";
  }
  return kind === "ftyp" && (brand === "avif" || brand === "avis") ? "image/avif" : null;
}

function startsWith(bytes: Buffer, signature: Buffer): boolean {
  return bytes.subarray(0, signature.length).equals(signature);
}

function textAt(bytes: Buffer, start: number): string {
  return bytes.toString("latin1", start, start + 4);
}
