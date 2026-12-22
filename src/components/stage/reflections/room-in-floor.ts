import { Matrix4, Uniform } from "three";
import type { MeshStandardMaterial, Texture } from "three";

import { ADD_REFLECTION, FIND_REFLECTION } from "./floor-shader.ts";

export type RoomInFloor = {
  roomPicture: Uniform<Texture | null>;
  toRoomPicture: Uniform<Matrix4>;
  indoors: Uniform<number>;
  isSeen: Uniform<boolean>;
};
export type SwitchReflection = (isOn: boolean) => void;

export function createRoomInFloor(): RoomInFloor {
  return {
    roomPicture: new Uniform(null),
    toRoomPicture: new Uniform(new Matrix4()),
    indoors: new Uniform(0),
    isSeen: new Uniform(true),
  };
}

export function letReflect(material: MeshStandardMaterial, strongest: number, room: RoomInFloor): SwitchReflection {
  const changeShaderFirst = material.onBeforeCompile.bind(material);
  const earlierKey = material.customProgramCacheKey();
  const plainDefines = material.defines;
  let isReflecting = false;

  material.onBeforeCompile = (shader, renderer) => {
    changeShaderFirst(shader, renderer);
    Object.assign(shader.uniforms, room);
    if (isReflecting) {
      addReflection(shader);
    }
  };
  material.customProgramCacheKey = () => `${earlierKey} reflects`;

  return (isOn) => {
    isReflecting = isOn;
    material.defines = isOn ? { ...plainDefines, REFLECTS: strongest.toFixed(3) } : plainDefines;
    material.needsUpdate = true;
  };
}

function addReflection(shader: { fragmentShader: string }): void {
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${FIND_REFLECTION}`)
    .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\n${ADD_REFLECTION}`);
}
