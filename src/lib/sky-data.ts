import { z } from "zod";

export const SKY_DATA_URL = "/sky/sky.json";
export const SKY_COLUMNS = 256;
export const SKY_ROWS = 64;
export const SKY_CHANNELS = 4;
export const SKY_NUMBER_BYTES = 2;

export type SkyData = { scattering: Uint16Array<ArrayBuffer>; sunlight: Uint16Array<ArrayBuffer> };

const SCATTERING_CHECKSUM = 2_571_051_383;
const SUNLIGHT_CHECKSUM = 985_081_776;
const CHECKSUM_STEP = 31;
const CHECKSUM_LIMIT = 4_294_967_291;
const ROW_NUMBERS = SKY_COLUMNS * SKY_CHANNELS;

const skyFile = z.object({
  scattering: packedNumbers(ROW_NUMBERS * SKY_ROWS, SCATTERING_CHECKSUM),
  sunlight: packedNumbers(ROW_NUMBERS, SUNLIGHT_CHECKSUM),
});

export function readSkyData(file: unknown): SkyData {
  return skyFile.parse(file);
}

export function findChecksum(bytes: Uint8Array): number {
  return bytes.reduce((sum, byte) => (sum * CHECKSUM_STEP + byte) % CHECKSUM_LIMIT, 1);
}

function packedNumbers(count: number, checksum: number): z.ZodType<Uint16Array<ArrayBuffer>> {
  return z
    .base64()
    .transform((packed) => Uint8Array.from(atob(packed), (letter) => letter.codePointAt(0) ?? 0))
    .refine((bytes) => bytes.length === count * SKY_NUMBER_BYTES, "The sky's data is incomplete.")
    .refine((bytes) => findChecksum(bytes) === checksum, "The sky's data is damaged.")
    .transform((bytes) => new Uint16Array(bytes.buffer));
}
