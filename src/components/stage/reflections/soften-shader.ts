import { WALL_HEIGHT } from "../../../lib/plan/walls.ts";

const ALMOST_CEILING = (WALL_HEIGHT - 0.01).toFixed(2);

export const SOFTEN = `
#define SKY_BOOST 2.2
#define SKY_HEIGHT 1.5
uniform mat4 fromPicture;
uniform float eyeHeight;
uniform float indoors;

vec4 roomAt( vec2 uv ) {
  vec3 color = texture2D( inputBuffer, uv ).rgb;
  float depth = texture2D( depthBuffer, uv ).r;
  vec4 at = fromPicture * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 );
  float height = max( at.y / at.w, 0.0 );
  bool isSky = depth == 1.0;
  if ( isSky ) {
    color *= SKY_BOOST;
  }
  if ( isSky || height > ${ALMOST_CEILING} ) {
    color *= indoors;
  }
  if ( isSky ) {
    height = SKY_HEIGHT;
  }
  return vec4( color, height / ( eyeHeight + height ) );
}

void main() {
  vec2 near = 0.6 / vec2( textureSize( inputBuffer, 0 ) );
  vec4 sum = vec4( 0.0 );
  float total = 0.0;
  for ( int x = - 1; x <= 1; x += 2 ) {
    for ( int y = - 1; y <= 1; y += 2 ) {
      vec4 room = roomAt( vUv + near * vec2( x, y ) );
      float share = 1.0 / ( room.a + 0.02 );
      sum += room * share;
      total += share;
    }
  }
  gl_FragColor = sum / total;
}
`;
