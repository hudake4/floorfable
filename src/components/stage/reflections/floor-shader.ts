export const FIND_REFLECTION = `
uniform sampler2D roomPicture;
uniform mat4 toRoomPicture;
uniform float indoors;
uniform bool isSeen;

vec2 inRoomPicture( vec3 at ) {
  vec4 found = toRoomPicture * vec4( at, 1.0 );
  return found.xy / found.w;
}

vec3 roomInFloor( vec3 at, vec3 toEye, vec3 up, vec3 bumps, float rough ) {
  float rise = dot( toEye, up );
  vec3 ray = reflect( - toEye, up );
  vec3 across = normalize( cross( ray, up ) );
  vec3 along = cross( across, ray );

  vec2 seen = inRoomPicture( at );
  float gradual = textureLod( roomPicture, seen, 2.0 ).a;
  float sharp = textureLod( roomPicture, seen, 0.0 ).a;
  float beyond = min( min( gradual, sharp ), 0.9 );
  float far = length( at ) * beyond / ( 1.0 - beyond );
  vec3 hit = at + ray * far;

  float scatter = rough * rough * 0.3;
  float lowest = rise / sqrt( 1.0 - min( rise * rise, 0.99 ) );
  vec3 tilt = ( bumps - up * dot( bumps, up ) ) * 0.25;
  vec2 center = inRoomPicture( hit + ( tilt - ray * dot( tilt, ray ) ) * far * min( 1.0, lowest ) );
  vec2 base = inRoomPicture( hit );
  vec2 tall = inRoomPicture( hit + along * far * min( scatter, lowest * 0.6 ) ) - base;
  vec2 wide = inRoomPicture( hit + across * far * scatter * rise ) - base;

  vec2 size = vec2( textureSize( roomPicture, 0 ) );
  vec2 higher = ( inRoomPicture( at + along * length( at ) * 0.01 ) - seen ) * size;
  center += normalize( higher ) / size;

  float level = log2( max( 1.0, max( length( tall * size ) * 0.6, length( wide * size ) * 0.8 ) ) );
  vec3 sum = vec3( 0.0 );
  float total = 0.0;
  for ( int i = - 3; i <= 3; i ++ ) {
    for ( int j = - 1; j <= 1; j ++ ) {
      vec2 offset = vec2( i, j ) * vec2( 0.6, 0.9 );
      float share = exp( - 0.5 * dot( offset, offset ) );
      sum += textureLod( roomPicture, center + tall * offset.x + wide * offset.y, level ).rgb * share;
      total += share;
    }
  }
  return sum / total;
}
`;

export const ADD_REFLECTION = `
vec3 floorUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
float floorRise = dot( geometryViewDir, floorUp );
if ( isSeen && floorRise > 0.0 ) {
  float mirrored = REFLECTS * mix( mix( 0.3, 0.12, indoors ), 1.0, pow( 1.0 - floorRise, 3.0 ) );
  vec3 room = roomInFloor( geometryPosition, geometryViewDir, floorUp, geometryNormal, roughness );
  reflectedLight.indirectSpecular = room * mirrored;
  reflectedLight.indirectDiffuse *= 1.0 - mirrored * indoors;
  reflectedLight.directDiffuse *= 1.0 - mirrored * indoors;
}
`;
