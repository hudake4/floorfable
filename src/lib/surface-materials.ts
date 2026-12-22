import * as THREE from "three";
import { floorFor, pictureUrl, SURFACES, type Surface, type SurfaceName } from "./materials.ts";
import type { RoomKind } from "./plan/schema.ts";
import { drawRisen } from "./rising-walls.ts";

export type LoadPicture = (url: string) => Promise<TexImageSource>;

/** The materials of one home. Rooms share them, so each picture is loaded and kept once. */
export type SurfaceMaterials = {
  floor: (kind: RoomKind) => THREE.MeshStandardMaterial;
  walls: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  /** Swaps each plain colour for its picture as it arrives. Returns a way to stop. */
  load: (loadPicture: LoadPicture, onArrival: () => void) => () => void;
  dispose: () => void;
};

export function makeSurfaceMaterials(kinds: RoomKind[]): SurfaceMaterials {
  // Until the real pictures arrive, every material holds these single dots. Swapping one picture
  // for another needs no new shader, so nothing is recompiled and nothing can go stale.
  const flat = dot(128, 128, 255);
  const owned = new Set<{ dispose: () => void }>([flat]);

  const make = (name: SurfaceName, extra: THREE.MeshStandardMaterialParameters) => {
    const { plain, meters, roughness, bumps, variety } = SURFACES[name];
    // The shader places the bumps by the colour picture's scale, so the dot needs the true one
    // too. Otherwise bumps that arrive first, or alone, show at the wrong size.
    const white = dot(255, 255, 255);
    white.repeat.setScalar(1 / meters);
    owned.add(white);
    const material = new THREE.MeshStandardMaterial({ color: plain, roughness, map: white, normalMap: flat, normalScale: new THREE.Vector2(bumps, bumps), ...extra });
    if (variety) vary(material, variety);
    owned.add(material);
    return material;
  };

  const floors = new Map<SurfaceName, THREE.MeshStandardMaterial>();
  for (const name of new Set(kinds.map(floorFor))) floors.set(name, make(name, { side: THREE.DoubleSide }));
  // Seen only from below, so the camera can look and fly in through it from above.
  const ceiling = make("plaster", { side: THREE.FrontSide });
  // White here, because the walls' corners carry their own colours.
  const walls = drawRisen(make("plaster", { color: "#ffffff", vertexColors: true, shadowSide: THREE.DoubleSide }));
  const uses = [...floors, ["plaster", ceiling], ["plaster", walls]] as [SurfaceName, THREE.MeshStandardMaterial][];

  return {
    floor: (kind) => floors.get(floorFor(kind))!,
    walls,
    ceiling,
    load(loadPicture, onArrival) {
      let stopped = false;
      const fetchPart = async (name: SurfaceName, part: "color" | "normal") => {
        let picture: TexImageSource;
        try {
          picture = await loadPicture(pictureUrl(name, part));
        } catch {
          return; // The plain colour stays, and the home still works.
        }
        if (stopped) return;
        const texture = asTexture(picture, part, SURFACES[name].meters);
        owned.add(texture);
        for (const [used, material] of uses) {
          if (used !== name) continue;
          if (part === "normal") material.normalMap = texture;
          else {
            material.map = texture;
            material.color.copy(tint(SURFACES[name], material === walls ? "#ffffff" : SURFACES[name].plain));
          }
        }
        onArrival();
      };
      for (const name of new Set(uses.map(([name]) => name))) {
        void fetchPart(name, "color");
        void fetchPart(name, "normal");
      }
      return () => {
        stopped = true;
      };
    },
    dispose: () => owned.forEach((made) => made.dispose()),
  };
}

/** What to multiply a picture by to make its average the plain colour. The home then keeps its brightness when pictures arrive. */
export function tint({ average }: Surface, plain: string): THREE.Color {
  const [want, have] = [new THREE.Color(plain), new THREE.Color(average)];
  return new THREE.Color(want.r / have.r, want.g / have.g, want.b / have.b);
}

function asTexture(picture: TexImageSource, part: "color" | "normal", meters: number): THREE.Texture {
  const texture = new THREE.Texture(picture as HTMLImageElement);
  if (part === "color") texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  // Shapes give their texture positions in metres.
  texture.repeat.setScalar(1 / meters);
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

function dot(...rgb: [number, number, number]): THREE.DataTexture {
  const texture = new THREE.DataTexture(new Uint8Array([...rgb, 255]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

/** Hides that a picture repeats while drawing it, without extra passes or larger pictures. */
function vary(material: THREE.MeshStandardMaterial, variety: NonNullable<Surface["variety"]>) {
  // Defines are part of how three.js tells shaders apart, so materials that need different code never share one.
  if (variety === "blend") material.defines!.BLEND = "";
  else {
    material.defines!.PIECES = `vec2( ${variety.columns.toFixed(1)}, ${variety.rows.toFixed(1)} )`;
    if (variety.staggered) material.defines!.STAGGERED = "";
  }
  material.onBeforeCompile = addVariety;
}

function addVariety(shader: { fragmentShader: string }) {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${VARIETY}`)
    .replace("#include <map_fragment>", "Spots spots = findSpots( vMapUv );\ndiffuseColor *= sampleSpots( map, spots );")
    .replace(
      "#include <normal_fragment_maps>",
      "vec3 mapN = sampleSpots( normalMap, spots ).xyz * 2.0 - 1.0;\nmapN.xy *= normalScale;\nnormal = normalize( tbn * mapN );",
    );
}

/**
 * Looks up a picture at up to two places. The slopes come from the unbroken position, or the
 * jump from one board to the next would pick a tiny version of the picture and draw a line.
 */
const VARIETY = /* glsl */ `
struct Spots { vec2 a; vec2 b; float share; vec2 dx; vec2 dy; };

vec2 pickAt( vec2 cell ) {
  vec3 p = fract( cell.xyx * vec3( 0.1031, 0.1030, 0.0973 ) );
  p += dot( p, p.yzx + 33.33 );
  return fract( ( p.xx + p.yz ) * p.zy );
}

#ifdef BLEND
  float cloud( vec2 at ) {
    vec2 cell = floor( at );
    vec2 t = smoothstep( 0.0, 1.0, at - cell );
    return mix(
      mix( pickAt( cell ).x, pickAt( cell + vec2( 1.0, 0.0 ) ).x, t.x ),
      mix( pickAt( cell + vec2( 0.0, 1.0 ) ).x, pickAt( cell + 1.0 ).x, t.x ),
      t.y );
  }
#endif

Spots findSpots( vec2 uv ) {
  Spots spots = Spots( uv, uv, 0.0, dFdx( uv ), dFdy( uv ) );
  #ifdef BLEND
    // Soft patches, each showing a different part of the picture.
    float patchAt = cloud( uv * 2.3 ) * 8.0;
    spots.a += pickAt( vec2( floor( patchAt ), 3.0 ) );
    spots.b += pickAt( vec2( floor( patchAt ) + 1.0, 3.0 ) );
    spots.share = smoothstep( 0.2, 0.8, fract( patchAt ) );
  #else
    #ifdef STAGGERED
      uv.x += pickAt( vec2( floor( uv.y * PIECES.y ), 7.0 ) ).x;
    #endif
    // Moving by whole pieces swaps one for another and leaves the joints where they are.
    vec2 other = floor( pickAt( floor( uv * PIECES ) ) * PIECES );
    spots.a = spots.b = uv + other / PIECES;
  #endif
  return spots;
}

vec4 sampleSpots( sampler2D picture, Spots spots ) {
  vec4 a = textureGrad( picture, spots.a, spots.dx, spots.dy );
  #ifdef BLEND
    return mix( a, textureGrad( picture, spots.b, spots.dx, spots.dy ), spots.share );
  #else
    return a;
  #endif
}
`;
