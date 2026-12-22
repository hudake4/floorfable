"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { wallPieces, WALL_HEIGHT, type Plan, type Room, type Spot, type Wall } from "../lib/plan/build.ts";
import type { RoomKind } from "../lib/plan/schema.ts";
import { findRoof } from "../lib/plan/roof.ts";
import { formatArea, type Units } from "../lib/plan/units.ts";
import { placePiece, solidWalls } from "../lib/plan/wall-geometry.ts";
import { findBarriers, findStart, forward, step } from "../lib/plan/walk.ts";
import { daylight, sunAt, sunDirection, type SunSettings } from "../lib/sun.ts";

const MAT = "#1e5a4e";
const MAT_LINE = "#4b8a7a";
const SKY = "#cfe2e8";
const FOAM = "#f4f6f1";
const EYE_HEIGHT = 1.6;
const WALK_SPEED = 2.2;
const TURN_SPEED = 1.8;
const SHADOW_PIXELS = 4096;

type Props = { plan: Plan; mode: "model" | "walk"; units: Units; sun: SunSettings | null; onLeaveWalk: () => void };

export function Stage({ plan, mode, units, sun, onLeaveWalk }: Props) {
  const size = Math.max(plan.width, plan.depth, 4);
  const walking = mode === "walk";
  const held = useRef(new Set<string>());
  const labels = useRef<HTMLDivElement>(null);

  return (
    <>
      <Canvas shadows="percentage" dpr={[1, 2]} frameloop="demand" camera={{ fov: 40, near: 0.05, far: size * 12 }}>
        {sun ? <Sunlight sun={sun} plan={plan} size={size} walking={walking} /> : <EvenLight walking={walking} />}
        <Mat size={size} cell={units === "ft" ? 0.9144 : 1} />
        {sun && !walking && <NorthArrow plan={plan} facing={sun.facing} />}
        <Home plan={plan} walking={walking} />
        {walking ? <Walker plan={plan} held={held.current} onLeave={onLeaveWalk} /> : <Overview plan={plan} size={size} />}
        {!walking && <LabelTracker rooms={plan.rooms} labels={labels} />}
        <RedrawAfterLoss />
      </Canvas>
      {!walking && (
        <div ref={labels} className="room-labels">
          {plan.rooms.map((room, i) => (
            <div key={i}>
              <strong>{room.name}</strong>
              <span>{formatArea(room.area, units)}</span>
            </div>
          ))}
        </div>
      )}
      {walking && <TouchPad held={held.current} />}
    </>
  );
}

/** The browser can take the graphics card away, for example during sleep. Nothing else asks for a frame once it's back. */
function RedrawAfterLoss() {
  const gl = useThree((state) => state.gl);
  useEffect(() => {
    const redraw = () => invalidate();
    gl.domElement.addEventListener("webglcontextrestored", redraw);
    return () => gl.domElement.removeEventListener("webglcontextrestored", redraw);
  }, [gl]);
  return null;
}

/** The same light at any hour, with no shadows. Walls facing different ways get slightly different shades, so corners stay clear. */
function EvenLight({ walking }: { walking: boolean }) {
  return (
    <>
      <color attach="background" args={[walking ? SKY : MAT]} />
      <hemisphereLight args={["#ffffff", walking ? "#f1ede4" : "#b9c4ba", walking ? 2.3 : 2]} />
      <CornerLight color="#ffffff" intensity={0.8} />
    </>
  );
}

/** Shades walls by the way they face, so the corners between white walls can be seen. Casts no shadows. */
function CornerLight({ color, intensity }: { color: string; intensity: number }) {
  return (
    <>
      <directionalLight position={[1, 1.6, 0.4]} color={color} intensity={intensity} />
      <directionalLight position={[-0.3, 0.6, -1]} color={color} intensity={intensity / 2} />
    </>
  );
}

/** Sun and sky for one moment. The roof casts a shadow even when it isn't drawn, so the sun only gets in through openings. */
function Sunlight({ sun, plan, size, walking }: { sun: SunSettings; plan: Plan; size: number; walking: boolean }) {
  const position = sunAt(sun);
  const [x, y, z] = sunDirection(position, sun.facing);
  const light = daylight(position.altitude);
  // Shadows fall along the light, so a box around the home holds them all. It only needs to be long enough for a low sun.
  const reach = Math.hypot(plan.width, plan.depth) / 2 + 2;
  const away = reach * 2;
  const far = away + size * 12;
  const texel = (reach * 2) / SHADOW_PIXELS;
  const lamp = useRef<THREE.DirectionalLight>(null);
  const gl = useThree((state) => state.gl);

  // Shadows depend on the sun and the home, not on where you look from, so they're only
  // drawn again when this renders. Drawing them for every frame of a walk doubled its cost.
  useLayoutEffect(() => {
    lamp.current!.shadow.needsUpdate = true;
  });
  useEffect(() => {
    // Shadows are lost along with the graphics card; see RedrawAfterLoss.
    const redraw = () => {
      if (lamp.current) lamp.current.shadow.needsUpdate = true;
    };
    gl.domElement.addEventListener("webglcontextrestored", redraw);
    return () => gl.domElement.removeEventListener("webglcontextrestored", redraw);
  }, [gl]);

  return (
    <>
      <color attach="background" args={[light.view]} />
      <fog attach="fog" args={[light.view, size * 6, size * 11]} />
      <hemisphereLight args={[light.sky.color, light.sky.bounce, light.sky.intensity]} />
      <CornerLight color={light.sky.color} intensity={light.sky.intensity * 0.3} />
      <directionalLight
        ref={lamp}
        castShadow
        shadow-autoUpdate={false}
        position={[x * away, y * away, z * away]}
        color={light.sun.color}
        intensity={light.sun.intensity}
        shadow-mapSize={[SHADOW_PIXELS, SHADOW_PIXELS]}
        shadow-bias={-0.01 / far}
        shadow-normalBias={texel * 1.5}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={0.1}
        shadow-camera-far={far}
      />
      <Roof plan={plan} />
    </>
  );
}

function Roof({ plan }: { plan: Plan }) {
  const slabs = useMemo(() => findRoof(plan), [plan]);
  return slabs.map((s, i) => (
    // Reaches a little below the wall tops, so no light squeezes through the join. Windows end lower still.
    <mesh key={i} position={[s.x + s.width / 2, WALL_HEIGHT - 0.05, s.z + s.depth / 2]} castShadow>
      <boxGeometry args={[s.width, 0.3, s.depth]} />
      <meshBasicMaterial colorWrite={false} depthWrite={false} shadowSide={THREE.DoubleSide} />
    </mesh>
  ));
}

/** Lies on the mat beside the home, pointing north. */
function NorthArrow({ plan, facing }: { plan: Plan; facing: number }) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#f2b632";
    ctx.beginPath();
    ctx.moveTo(128, 8);
    ctx.lineTo(176, 112);
    ctx.lineTo(128, 88);
    ctx.lineTo(80, 112);
    ctx.fill();
    ctx.font = "700 120px 'Bricolage Grotesque Variable', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("N", 128, 236);
    const made = new THREE.CanvasTexture(canvas);
    made.colorSpace = THREE.SRGBColorSpace;
    made.anisotropy = 8;
    return made;
  }, []);
  useEffect(() => () => texture.dispose(), [texture]);
  const size = Math.max(plan.width, plan.depth) * 0.13;
  return (
    <group position={[plan.width / 2 + size, -0.01, -plan.depth / 2 + size / 2]} rotation-y={(facing * Math.PI) / 180}>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[size, size]} />
        <meshBasicMaterial map={texture} transparent depthWrite={false} />
      </mesh>
    </group>
  );
}

/** Kept apart so that moving the sun doesn't rebuild every wall. */
const Home = memo(function Home({ plan, walking }: { plan: Plan; walking: boolean }) {
  return (
    <>
      {plan.rooms.map((room, i) => (
        <Floor key={i} room={room} ceiling={walking && room.kind !== "outdoor"} />
      ))}
      <Walls walls={plan.walls} />
    </>
  );
});

/** The cutting mat. Its squares are true to scale, so sizes can be read by eye. */
function Mat({ size, cell }: { size: number; cell: number }) {
  const cells = Math.ceil((size * 5) / cell / 2) * 2;
  return (
    <group position-y={-0.03}>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size * 40, size * 40]} />
        <meshStandardMaterial color={MAT} roughness={1} />
      </mesh>
      <gridHelper key={cells} args={[cells * cell, cells, MAT_LINE, MAT_LINE]} position-y={0.005} />
    </group>
  );
}

function Floor({ room, ceiling }: { room: Room; ceiling: boolean }) {
  const shape = useMemo(() => new THREE.Shape(room.corners.map((c) => new THREE.Vector2(c.x, c.z))), [room]);
  const texture = useMemo(() => floorTexture(room.kind), [room.kind]);
  useEffect(() => () => texture.dispose(), [texture]);

  return (
    <>
      <mesh rotation-x={Math.PI / 2} receiveShadow>
        <shapeGeometry args={[shape]} />
        <meshStandardMaterial map={texture} side={THREE.DoubleSide} roughness={0.9} />
      </mesh>
      {ceiling && (
        <mesh rotation-x={Math.PI / 2} position-y={WALL_HEIGHT}>
          <shapeGeometry args={[shape]} />
          <meshStandardMaterial color={FOAM} side={THREE.DoubleSide} />
        </mesh>
      )}
    </>
  );
}

/** Keeps each room's label over the middle of its floor as the camera moves. */
function LabelTracker({ rooms, labels }: { rooms: Room[]; labels: RefObject<HTMLDivElement | null> }) {
  const spots = useMemo(() => rooms.map((r) => labelSpot(r.corners)), [rooms]);
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    spots.forEach((spot, i) => {
      const label = labels.current?.children[i] as HTMLElement | undefined;
      if (!label) return;
      point.set(spot.x, WALL_HEIGHT * 0.6, spot.z).project(camera);
      const [x, y] = [((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height];
      label.style.visibility = point.z < 1 ? "visible" : "hidden";
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
  });
  return null;
}

function Walls({ walls }: { walls: Wall[] }) {
  const solid = useMemo(() => solidWalls(walls), [walls]);
  useEffect(() => () => solid.dispose(), [solid]);
  return (
    <>
      <mesh geometry={solid} castShadow receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} shadowSide={THREE.DoubleSide} />
      </mesh>
      {/* Panes stay separate, so the ones further away are drawn first and show through the nearer ones. */}
      {walls.flatMap((wall, w) =>
        wallPieces(wall)
          .filter((p) => p.material === "glass")
          .map((p, i) => {
            const { position, angle } = placePiece(wall, p);
            return (
              <mesh key={`${w}-${i}`} position={position} rotation-y={angle}>
                <boxGeometry args={[p.to - p.from, p.top - p.bottom, 0.02]} />
                <meshStandardMaterial color="#a9d3e0" transparent opacity={0.35} roughness={0.1} />
              </mesh>
            );
          }),
      )}
    </>
  );
}

function Overview({ plan, size }: { plan: Plan; size: number }) {
  const { camera, size: view } = useThree();
  const placed = useRef(false);

  useEffect(() => {
    if (placed.current || view.width === 0) return;
    placed.current = true;
    // Back off far enough to fit the whole home, whatever the window's shape.
    const lens = camera as THREE.PerspectiveCamera;
    const halfHeight = Math.tan((lens.fov * Math.PI) / 360);
    const reach = Math.max(plan.depth * 0.7, (plan.width * 0.7) / (view.width / view.height)) + 1;
    const distance = reach / halfHeight;
    camera.position.set(distance * 0.12, distance * 0.9, distance * 0.42);
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, view, plan]);

  return <OrbitControls makeDefault enableDamping maxPolarAngle={Math.PI / 2.1} minDistance={2} maxDistance={size * 5} />;
}

const KEY_ACTIONS: Record<string, string> = {
  KeyW: "forward",
  ArrowUp: "forward",
  KeyS: "back",
  ArrowDown: "back",
  KeyA: "left",
  KeyD: "right",
  ArrowLeft: "turn-left",
  ArrowRight: "turn-right",
};

/** Frames are only drawn while something moves. Anything that starts a movement has to ask for the first one. */
function Walker({ plan, held, onLeave }: { plan: Plan; held: Set<string>; onLeave: () => void }) {
  const { camera, gl } = useThree();
  const barriers = useMemo(() => findBarriers(plan), [plan]);
  const start = useMemo(() => findStart(plan, barriers), [plan, barriers]);
  const at = useRef<Spot>(start.at);
  const look = useRef({ heading: start.heading, pitch: 0 });
  const moving = useRef(false);

  useEffect(() => {
    const lens = camera as THREE.PerspectiveCamera;
    const overviewFov = lens.fov;
    lens.fov = 70;
    lens.updateProjectionMatrix();
    invalidate();
    return () => {
      lens.fov = overviewFov;
      lens.updateProjectionMatrix();
    };
  }, [camera]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onLeave();
      const action = KEY_ACTIONS[e.code];
      // Leave keys alone while someone is using a form control, such as the time slider.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!action || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      held.add(action);
      invalidate();
    };
    const up = (e: KeyboardEvent) => {
      const action = KEY_ACTIONS[e.code];
      if (action) held.delete(action);
    };
    const stop = () => held.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", stop);
    return () => {
      stop();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", stop);
    };
  }, [held, onLeave]);

  useEffect(() => {
    const canvas = gl.domElement;
    const drag = (e: PointerEvent) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      look.current.heading += e.movementX * 0.004;
      look.current.pitch = THREE.MathUtils.clamp(look.current.pitch + e.movementY * 0.004, -1.2, 1.2);
      invalidate();
    };
    const grab = (e: PointerEvent) => canvas.setPointerCapture(e.pointerId);
    canvas.addEventListener("pointerdown", grab);
    canvas.addEventListener("pointermove", drag);
    canvas.style.touchAction = "none";
    return () => {
      canvas.removeEventListener("pointerdown", grab);
      canvas.removeEventListener("pointermove", drag);
    };
  }, [gl]);

  useFrame((_, delta) => {
    // After standing still, delta covers the whole pause and would make you jump, so take
    // one ordinary step. Taking none would lose a quick tap.
    const time = moving.current ? Math.min(delta, 0.1) : 1 / 60;
    moving.current = held.size > 0;
    if (moving.current) invalidate();
    const on = (action: string) => (held.has(action) ? 1 : 0);
    look.current.heading += (on("turn-left") - on("turn-right")) * TURN_SPEED * time;

    const ahead = on("forward") - on("back");
    const aside = on("right") - on("left");
    if (ahead || aside) {
      const f = forward(look.current.heading);
      const pace = (WALK_SPEED * time) / Math.hypot(ahead, aside);
      const move = { x: (f.x * ahead - f.z * aside) * pace, z: (f.z * ahead + f.x * aside) * pace };
      at.current = step(at.current, move, barriers);
    }
    camera.position.set(at.current.x, EYE_HEIGHT, at.current.z);
    camera.rotation.set(look.current.pitch, look.current.heading, 0, "YXZ");
  });

  return null;
}

/** On-screen arrows, shown only on touch screens. */
function TouchPad({ held }: { held: Set<string> }) {
  const buttons = [
    ["forward", "Walk forward", "↑"],
    ["left", "Step left", "←"],
    ["back", "Walk back", "↓"],
    ["right", "Step right", "→"],
  ] as const;
  return (
    <div className="touch-pad">
      {buttons.map(([action, label, arrow]) => (
        <button
          key={action}
          type="button"
          aria-label={label}
          className={action}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            held.add(action);
            invalidate();
          }}
          onLostPointerCapture={() => held.delete(action)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {arrow}
        </button>
      ))}
    </div>
  );
}

const TILED: RoomKind[] = ["bathroom", "kitchen", "laundry"];
const PLAIN: Partial<Record<RoomKind, string>> = { garage: "#b9bdb8", outdoor: "#a9bf96", closet: "#d9cdb8" };

/** Draws one square metre of flooring, which repeats across the room. */
function floorTexture(kind: RoomKind): THREE.Texture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const plain = PLAIN[kind];
  if (plain) {
    ctx.fillStyle = plain;
    ctx.fillRect(0, 0, size, size);
  } else if (TILED.includes(kind)) {
    ctx.fillStyle = "#8fa9ae";
    ctx.fillRect(0, 0, size, size);
    const tile = size / 2;
    ctx.fillStyle = "#c9d9db";
    for (const x of [0, tile]) for (const y of [0, tile]) ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
  } else {
    const boards = ["#d3ab78", "#cba16d", "#d8b283", "#c99c66", "#d1a873", "#d6af7f"];
    const board = size / boards.length;
    boards.forEach((color, i) => {
      ctx.fillStyle = color;
      ctx.fillRect(0, i * board, size, board);
      ctx.fillStyle = "#a87f4f";
      ctx.fillRect(0, i * board, size, 1);
      ctx.fillRect((i * 97) % size, i * board, 1, board);
    });
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** The middle of a room by area, which suits L shapes better than averaging corners. */
function labelSpot(corners: Spot[]): Spot {
  let [area, x, z] = [0, 0, 0];
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length]!;
    const cross = a.x * b.z - b.x * a.z;
    area += cross;
    x += (a.x + b.x) * cross;
    z += (a.z + b.z) * cross;
  });
  return { x: x / (3 * area), z: z / (3 * area) };
}
