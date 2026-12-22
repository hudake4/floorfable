import { BlendFunction, Effect } from "postprocessing";

const COLOR_LIKE_FILM = `
void mainImage( const in vec4 inputColor, const in vec2 uv, out vec4 outputColor ) {
  vec3 seen = pow( clamp( inputColor.rgb, 0.0, 1.0 ), vec3( 1.0 / 2.2 ) );
  seen = mix( seen, seen * seen * ( 3.0 - 2.0 * seen ), 0.1 );
  vec3 dark = ( 1.0 - seen ) * ( 1.0 - seen );
  seen += 0.03 * dark * dark;
  float brightness = dot( seen, vec3( 0.2126, 0.7152, 0.0722 ) );
  vec3 tint = mix( vec3( -0.004, 0.0, 0.006 ), vec3( 0.008, 0.003, -0.008 ), brightness );
  seen = mix( vec3( brightness ), seen, 1.03 ) + tint;
  outputColor = vec4( pow( clamp( seen, 0.0, 1.0 ), vec3( 2.2 ) ), 1.0 );
}
`;

export class FilmColor extends Effect {
  constructor() {
    super("FilmColor", COLOR_LIKE_FILM, { blendFunction: BlendFunction.SRC });
  }
}
