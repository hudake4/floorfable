import { Effect } from "postprocessing";
import { Uniform, Vector2 } from "three";

const SPREAD_CORNER = `
uniform vec2 corner;
void mainUv( inout vec2 uv ) {
  uv = min( uv * corner, corner - 0.5 * texelSize );
}
`;

export class CornerOfPicture extends Effect {
  readonly corner = new Vector2(1, 1);

  constructor() {
    super("CornerOfPicture", SPREAD_CORNER);
    this.uniforms.set("corner", new Uniform(this.corner));
  }
}
