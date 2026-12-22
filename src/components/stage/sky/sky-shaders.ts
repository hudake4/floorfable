import { common, definitions, runtime } from "@takram/three-atmosphere/shaders/bruneton";

import { BRIGHTEST_SKY } from "./sky-light.ts";

export const SKY_VERTEX = `
precision highp float;
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 eye;
in vec3 position;
out vec3 ray;
out float ahead;
void main() {
  #ifdef HAZE
    vec4 place = modelMatrix * vec4( position, 1.0 );
    vec4 seen = viewMatrix * place;
    ray = place.xyz - eye;
    gl_Position = projectionMatrix * seen;
  #else
    vec4 seen = vec4( mat3( viewMatrix ) * position, 1.0 );
    vec4 onScreen = projectionMatrix * seen;
    float farthest = onScreen.w;
    ray = position;
    gl_Position = vec4( onScreen.xy, farthest, onScreen.w );
  #endif
  ahead = -seen.z;
}`;

const INPUTS = `
uniform AtmosphereParameters ATMOSPHERE;
uniform vec3 SUN_SPECTRAL_RADIANCE_TO_LUMINANCE;
uniform vec3 SKY_SPECTRAL_RADIANCE_TO_LUMINANCE;
uniform sampler2D transmittance_texture;
uniform sampler3D scattering_texture;
uniform sampler2D irradiance_texture;
uniform sampler3D single_mie_scattering_texture;
uniform sampler3D higher_order_scattering_texture;
`;

const DRAW_SKY = `
uniform mat4 worldToECEFMatrix;
uniform vec3 sunDirection;
uniform vec3 exposure;
uniform vec3 disc;
uniform vec3 flatSky;
uniform float night;
uniform float shown;
uniform vec2 fade;
in vec3 ray;
in float ahead;
layout(location = 0) out vec4 outputColor;

vec3 hideBands( vec3 color ) {
  float noise = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5;
  vec3 seen = pow( color, vec3( 1.0 / 2.4 ) );
  return pow( max( seen + noise / 200.0, 0.0 ), vec3( 2.4 ) );
}

vec3 levelOff( vec3 sky ) {
  return sky / ( 1.0 + dot( sky, vec3( 0.2126, 0.7152, 0.0722 ) ) / ${BRIGHTEST_SKY.toFixed(2)} );
}

vec3 airLight( vec3 view ) {
  vec3 aboveHorizon = normalize( vec3( view.x, max( view.y, 0.0 ), view.z ) );
  vec3 ground = vec3( 0.0, ATMOSPHERE.bottom_radius, 0.0 );
  vec3 clear;
  return GetSkyRadiance( ground, aboveHorizon, 0.0, sunDirection, clear );
}

vec3 sunLight( vec3 view ) {
  float off = distance( view, sunDirection );
  float edge = fwidth( off );
  float size = ATMOSPHERE.sun_angular_radius;
  float glare = 0.03 * exp( -off * 50.0 );
  return disc * ( 1.0 - smoothstep( size - edge, size + edge, off ) + glare );
}

void main() {
  float opacity = 1.0;
  #ifdef HAZE
    opacity = smoothstep( fade.x, fade.y, ahead );
    if ( opacity == 0.0 ) discard;
  #endif
  vec3 color = flatSky;
  if ( shown > 0.0 ) {
    vec3 view = normalize( mat3( worldToECEFMatrix ) * ray );
    vec3 sky = mix( levelOff( airLight( view ) * exposure ), flatSky, night ) + sunLight( view );
    color = mix( flatSky, hideBands( sky ), shown );
  }
  outputColor = vec4( color, opacity );
}`;

export const SKY_FRAGMENT = [
  "precision highp float;",
  "precision highp sampler3D;",
  definitions,
  INPUTS,
  common,
  runtime,
  DRAW_SKY,
].join("\n");
