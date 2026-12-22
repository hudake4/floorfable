import type { PieceMesh } from "./build-piece.ts";
import { vectorBounds } from "./vectors.ts";
import type { Vector } from "./vectors.ts";

type BufferView = { buffer: 0; byteOffset: number; byteLength: number; target: number };
type Accessor = {
  componentType: number;
  count: number;
  type: "VEC3" | "VEC4" | "SCALAR";
  normalized?: true;
  min?: Vector;
  max?: Vector;
};
type Attribute = { data: Buffer; target: number; accessor: Accessor };

const CORNERS = 34_962;
const INDICES = 34_963;
const BYTE = 5121;
const SHORT = 5123;
const FLOAT = 5126;
const OPAQUE = 255;

export function writeGltf(pieces: PieceMesh[]): string {
  const attributes = pieces.flatMap((piece) => [positionsOf(piece), colorsOf(piece), indicesOf(piece)]);
  const { body, bufferViews } = joinBuffers(attributes);
  return JSON.stringify({
    asset: { version: "2.0", generator: "floorfable", copyright: "CC0, Kenney (www.kenney.nl)" },
    scene: 0,
    scenes: [{ nodes: pieces.map((_, index) => index) }],
    nodes: pieces.map(({ type }, index) => ({ name: type, mesh: index })),
    materials: [{ pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.9 } }],
    meshes: pieces.map(({ type }, index) => ({
      name: type,
      primitives: [
        { attributes: { POSITION: index * 3, COLOR_0: index * 3 + 1 }, indices: index * 3 + 2, material: 0 },
      ],
    })),
    accessors: attributes.map(({ accessor }, index) => ({ bufferView: index, ...accessor })),
    bufferViews,
    buffers: [{ byteLength: body.length, uri: `data:application/octet-stream;base64,${body.toString("base64")}` }],
  });
}

function joinBuffers(attributes: Attribute[]): { body: Buffer; bufferViews: BufferView[] } {
  const chunks: Buffer[] = [];
  const bufferViews: BufferView[] = [];
  let byteOffset = 0;
  for (const { data, target } of attributes) {
    const padding = Buffer.alloc((4 - (data.length % 4)) % 4);
    bufferViews.push({ buffer: 0, byteOffset, byteLength: data.length, target });
    chunks.push(data, padding);
    byteOffset += data.length + padding.length;
  }
  return { body: Buffer.concat(chunks), bufferViews };
}

function positionsOf({ positions }: PieceMesh): Attribute {
  const stored = positions.map(([x, y, z]): Vector => [Math.fround(x), Math.fround(y), Math.fround(z)]);
  const { low, high } = vectorBounds(stored);
  return {
    data: Buffer.from(new Float32Array(positions.flat()).buffer),
    target: CORNERS,
    accessor: { componentType: FLOAT, count: positions.length, type: "VEC3", min: low, max: high },
  };
}

function colorsOf({ colors }: PieceMesh): Attribute {
  return {
    data: Buffer.from(colors.flatMap((color) => [...toLinearBytes(color), OPAQUE])),
    target: CORNERS,
    accessor: { componentType: BYTE, normalized: true, count: colors.length, type: "VEC4" },
  };
}

function indicesOf({ indices }: PieceMesh): Attribute {
  return {
    data: Buffer.from(new Uint16Array(indices).buffer),
    target: INDICES,
    accessor: { componentType: SHORT, count: indices.length, type: "SCALAR" },
  };
}

function toLinearBytes(hex: string): number[] {
  return [1, 3, 5].map((start) => {
    const share = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    const linear = share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    return Math.round(255 * linear);
  });
}
