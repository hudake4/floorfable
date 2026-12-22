"use client";

import { OrbitControls } from "@react-three/drei";
import { Canvas, invalidate, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { GLASS } from "../lib/effects.ts";
import { beforeFilm } from "../lib/film.ts";
import { GLASS_THICKNESS, wallPieces, WALL_HEIGHT, type Plan, type Room, type Spot, type Wall } from "../lib/plan/build.ts";
import { lowestRise } from "../lib/plan/rise.ts";
import { findRoof } from "../lib/plan/roof.ts";
import { formatArea, type Units } from "../lib/plan/units.ts";
import { placePiece } from "../lib/plan/wall-geometry.ts";
import { planArrival } from "../lib/plan/entrance.ts";
import { EYE_HEIGHT, findBarriers, forward, step } from "../lib/plan/walk.ts";
import { daylight, sunAt, sunDirection, type SunSettings } from "../lib/sun.ts";
import { Ceilings } from "./Ceilings.tsx";
import { Effects } from "./Effects.tsx";
import { Ambient, RoomLight } from "./RoomLight.tsx";
import { notRisen, RiseClock, useRisingShadows, useRisingWalls, type Rise } from "./useRise.ts";
import { useSurfaces } from "./useSurfaces.ts";
import { onTheGround, useFlight, type Entry } from "./useFlight.ts";

const MAT = "#1e5a4e";
/** Lighter than MAT, because the lighting deepens dark colours. In even light it comes out as MAT. */
const MAT_CLOTH = "#2b5f53";
const MAT_LINE = "#4b8a7a";
const SKY = "#cfe2e8";
const WALK_SPEED = 2.2;
const TURN_SPEED = 1.8;
const SHADOW_PIXELS = 4096;

type Props = { plan: Plan; mode: "model" | "walk"; units: Units; sun: SunSettings | null; onLeaveWalk: () => void };

export function Stage({ plan, mode, units, sun, onLeaveWalk }: Props) {
  const size = Math.max(plan.width, plan.depth, 4);
  const walking = mode === "walk";
  const held = useRef(new Set<string>());
  const labels = useRef<HTMLDivElement>(null);
  const entry = useRef(onTheGround());
  const rise = useRef(notRisen());

  return (
    <>
      {/* Flat and without antialiasing, because Effects does both. */}
      <Canvas flat gl={{ antialias: false }} shadows="percentage" dpr={[1, 2]} frameloop="demand" camera={{ fov: 40, near: 0.05, far: size * 12 }}>
        <RiseClock plan={plan} rise={rise} walking={walking} />
        <RoomLight>
          {sun ? <Sunlight sun={sun} plan={plan} size={size} walking={walking} rise={rise} /> : <EvenLight walking={walking} entry={entry} />}
        </RoomLight>
        <Mat size={size} cell={units === "ft" ? 0.9144 : 1} />
        {sun && !walking && <NorthArrow plan={plan} facing={sun.facing} />}
        <Home plan={plan} walking={walking} entry={entry} rise={rise} />
        {walking ? <Walker plan={plan} held={held.current} entry={entry} onLeave={onLeaveWalk} /> : <Overview plan={plan} size={size} />}
        {!walking && <LabelTracker rooms={plan.rooms} labels={labels} rise={rise} />}
        <Effects walking={walking} reach={Math.hypot(plan.width, plan.depth) / 2 + size * 0.15} />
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
      {walking && <TouchPad held={held.current} entry={entry} />}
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

const [ABOVE, INSIDE] = [beforeFilm(MAT), beforeFilm(SKY)];
const OVERVIEW_LIGHT = { color: "#ffffff", bounce: "#b9c4ba", intensity: 2 };
const WALKING_LIGHT = { color: "#ffffff", bounce: "#f1ede4", intensity: 2.3 };

/** The same light at any hour, with no shadows. Walls facing different ways get slightly different shades, so corners stay clear. */
function EvenLight({ walking, entry }: { walking: boolean; entry: RefObject<Entry> }) {
  const view = useRef<THREE.Color>(null);
  // Changes gradually on the way in, so nothing jumps when you set off.
  const progress = () => (walking ? entry.current.progress : 0);
  useFrame(() => {
    view.current!.lerpColors(ABOVE, INSIDE, progress());
  });
  return (
    <>
      <color ref={view} attach="background" args={[ABOVE]} />
      <Ambient light={WALKING_LIGHT} from={OVERVIEW_LIGHT} progress={progress} corners={0.8} />
    </>
  );
}

/** Sun and sky for one moment. The roof casts a shadow even when it isn't drawn, so the sun only gets in through openings. */
function Sunlight({ sun, plan, size, walking, rise }: { sun: SunSettings; plan: Plan; size: number; walking: boolean; rise: RefObject<Rise> }) {
  const position = sunAt(sun);
  const [x, y, z] = sunDirection(position, sun.facing);
  const light = daylight(position.altitude);
  const view = useMemo(() => beforeFilm(light.view), [light.view]);
  // Shadows fall along the light, so a box around the home holds them all. It only needs to be long enough for a low sun.
  const reach = Math.hypot(plan.width, plan.depth) / 2 + 2;
  const away = reach * 2;
  const far = away + size * 12;
  const texel = (reach * 2) / SHADOW_PIXELS;
  const lamp = useRef<THREE.DirectionalLight>(null);
  const roof = useRisingShadows(lamp, rise);
  const gl = useThree((state) => state.gl);

  // Shadows depend on the sun and the home, not on where you look from, so they're only
  // drawn again when this renders, or while the walls rise. Drawing them for every frame of a walk doubled its cost.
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
      <color attach="background" args={[view]} />
      <fog attach="fog" args={[view, size * 6, size * 11]} />
      <Ambient light={light.sky} corners={light.sky.intensity * 0.3} />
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
      <group ref={roof}>
        <Roof plan={plan} />
      </group>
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

type HomeProps = { plan: Plan; walking: boolean; entry: RefObject<Entry>; rise: RefObject<Rise> };

/** Kept apart so that moving the sun doesn't rebuild every wall. */
const Home = memo(function Home({ plan, walking, entry, rise }: HomeProps) {
  const surfaces = useSurfaces(plan.rooms);
  return (
    <>
      {plan.rooms.map((room, i) => (
        <Floor key={i} room={room} material={surfaces.floor(room.kind)} />
      ))}
      {walking && <Ceilings rooms={plan.rooms} material={surfaces.ceiling} entry={entry} />}
      <Walls walls={plan.walls} material={surfaces.walls} rise={rise} />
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
        <meshStandardMaterial color={MAT_CLOTH} roughness={1} />
      </mesh>
      {/* Faint, so distant lines don't shimmer. Without depth, so they don't catch corner shadows. First of the see-through things, so glass covers them. */}
      <gridHelper
        key={cells}
        args={[cells * cell, cells, MAT_LINE, MAT_LINE]}
        position-y={0.005}
        renderOrder={-1}
        material-transparent
        material-opacity={0.5}
        material-depthWrite={false}
      />
    </group>
  );
}

/** The shape's texture positions are its corners in metres, so a board is the same width in every room and runs on through doorways. */
function Floor({ room, material }: { room: Room; material: THREE.Material }) {
  const shape = useMemo(() => new THREE.Shape(room.corners.map((c) => new THREE.Vector2(c.x, c.z))), [room]);
  return (
    <mesh rotation-x={Math.PI / 2} material={material} receiveShadow>
      <shapeGeometry args={[shape]} />
    </mesh>
  );
}

/** Keeps each room's label over the middle of its floor as the camera moves, and lets them fade in once the walls are up. */
function LabelTracker({ rooms, labels, rise }: { rooms: Room[]; labels: RefObject<HTMLDivElement | null>; rise: RefObject<Rise> }) {
  const spots = useMemo(() => rooms.map((r) => labelSpot(r.corners)), [rooms]);
  const point = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    labels.current?.classList.toggle("rising", lowestRise(rise.current.seconds) < 1);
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

function Walls({ walls, material, rise }: { walls: Wall[]; material: THREE.Material; rise: RefObject<Rise> }) {
  const { solid, shadow, panes } = useRisingWalls(walls, rise);
  return (
    <>
      <mesh geometry={solid} material={material} customDepthMaterial={shadow} castShadow receiveShadow />
      {/* Panes stay separate, so the ones further away are drawn first and show through the nearer ones. */}
      <group ref={panes}>
        {walls.map((wall, w) => (
          <group key={w}>
            {wallPieces(wall)
              .filter((p) => p.material === "glass")
              .map((p, i) => {
                const { position, angle } = placePiece(wall, p);
                return (
                  <mesh key={i} position={position} rotation-y={angle}>
                    <boxGeometry args={[p.to - p.from, p.top - p.bottom, GLASS_THICKNESS]} />
                    <meshStandardMaterial {...GLASS} color="#a9d3e0" opacity={0.25} roughness={0.1} />
                  </mesh>
                );
              })}
          </group>
        ))}
      </group>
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

/** Moves the camera before anything that depends on where it is. */
const FIRST = -1;

/** Frames are only drawn while something moves. Anything that starts a movement has to ask for the first one. */
function Walker({ plan, held, entry, onLeave }: { plan: Plan; held: Set<string>; entry: RefObject<Entry>; onLeave: () => void }) {
  const { camera, gl } = useThree();
  const barriers = useMemo(() => findBarriers(plan), [plan]);
  const start = useMemo(() => planArrival(plan, barriers), [plan, barriers]);
  const fly = useFlight(plan, start, entry);
  const at = useRef<Spot>(start.at);
  const look = useRef({ heading: start.heading, pitch: 0 });
  const moving = useRef(false);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onLeave();
      const action = KEY_ACTIONS[e.code];
      // Leave keys alone while someone is using a form control, such as the time slider.
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!action || e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      entry.current.skip = true;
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
  }, [held, entry, onLeave]);

  useEffect(() => {
    const canvas = gl.domElement;
    const drag = (e: PointerEvent) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      entry.current.skip = true;
      look.current.heading += e.movementX * 0.004;
      look.current.pitch = THREE.MathUtils.clamp(look.current.pitch + e.movementY * 0.004, -1.2, 1.2);
      invalidate();
    };
    const grab = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      entry.current.skip = true;
      invalidate();
    };
    canvas.addEventListener("pointerdown", grab);
    canvas.addEventListener("pointermove", drag);
    canvas.style.touchAction = "none";
    return () => {
      canvas.removeEventListener("pointerdown", grab);
      canvas.removeEventListener("pointermove", drag);
    };
  }, [gl, entry]);

  useFrame((_, delta) => {
    if (fly(delta)) return;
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
  }, FIRST);

  return null;
}

/** On-screen arrows, shown only on touch screens. */
function TouchPad({ held, entry }: { held: Set<string>; entry: RefObject<Entry> }) {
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
            entry.current.skip = true;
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
