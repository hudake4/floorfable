import type { MeshStandardMaterial } from "three";

import type { Surface } from "../../lib/materials.ts";

type Variety = NonNullable<Surface["variety"]>;

const VARIETY = `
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
    float patchAt = cloud( uv * 2.3 ) * 8.0;
    spots.a += pickAt( vec2( floor( patchAt ), 3.0 ) );
    spots.b += pickAt( vec2( floor( patchAt ) + 1.0, 3.0 ) );
    spots.share = smoothstep( 0.2, 0.8, fract( patchAt ) );
  #else
    #ifdef STAGGERED
      uv.x += pickAt( vec2( floor( uv.y * PIECES.y ), 7.0 ) ).x;
    #endif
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

const VARIED_COLOR = `
Spots spots = findSpots( vMapUv );
diffuseColor *= sampleSpots( map, spots );
`;

const VARIED_BUMPS = `
vec3 mapN = sampleSpots( normalMap, spots ).xyz * 2.0 - 1.0;
mapN.xy *= normalScale;
normal = normalize( tbn * mapN );
`;

export function hideRepeats(material: MeshStandardMaterial, variety: Variety): void {
  material.defines = { ...material.defines, ...describeVariety(variety) };
  material.onBeforeCompile = addVariety;
}

function describeVariety(variety: Variety): Record<string, string> {
  if (variety === "blend") {
    return { BLEND: "" };
  }
  const { columns, rows, staggered } = variety;
  const pieces = { PIECES: `vec2( ${columns.toFixed(1)}, ${rows.toFixed(1)} )` };
  return staggered ? { ...pieces, STAGGERED: "" } : pieces;
}

function addVariety(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${VARIETY}`)
    .replace("#include <map_fragment>", VARIED_COLOR)
    .replace("#include <normal_fragment_maps>", VARIED_BUMPS);
}
