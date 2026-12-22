import sharp from "sharp";
import { Color, SRGBColorSpace } from "three";

export async function averageColor(picture: Buffer): Promise<Color> {
  const { data, info } = await sharp(picture).raw().toBuffer({ resolveWithObject: true });
  const sum = new Color(0, 0, 0);
  const pixel = new Color();
  for (let start = 0; start < data.length; start += info.channels) {
    const [red, green, blue] = [start, start + 1, start + 2].map((index) => data.readUInt8(index) / 255);
    sum.add(pixel.setRGB(red ?? 0, green ?? 0, blue ?? 0, SRGBColorSpace));
  }
  return sum.multiplyScalar(info.channels / data.length);
}
