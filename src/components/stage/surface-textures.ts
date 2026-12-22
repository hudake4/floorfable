import { Color, DataTexture, RepeatWrapping, SRGBColorSpace, Texture } from "three";

import type { PicturePart, Surface } from "../../lib/materials.ts";

export function createDot(red: number, green: number, blue: number): DataTexture {
  const texture = new DataTexture(new Uint8Array([red, green, blue, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

export function createSurfaceTexture(picture: TexImageSource, part: PicturePart, meters: number): Texture {
  const texture = new Texture<TexImageSource>(picture);
  if (part === "color") {
    texture.colorSpace = SRGBColorSpace;
  }
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.setScalar(1 / meters);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

export function tintFor({ average }: Surface, plain: string): Color {
  const wanted = new Color(plain);
  const present = new Color(average);
  return new Color(wanted.r / present.r, wanted.g / present.g, wanted.b / present.b);
}
