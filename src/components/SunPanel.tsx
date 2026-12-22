"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { US_CITIES, WORLD_CITIES } from "../lib/places.ts";
import { HORIZON, localTime, sunAt, sunTimes, type Place, type SunSettings, type SunTimes } from "../lib/sun.ts";
import { QualitySwitch } from "./QualitySwitch.tsx";

const MY_LOCATION = "My location";
const BEARINGS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
/** Minutes of sun shown per second while the day plays. */
const PLAY_SPEED = 40;

type Props = { on: boolean; sun: SunSettings | null; onToggle: () => void; onChange: (change: (sun: SunSettings) => SunSettings) => void };

export function SunPanel({ on, sun, onToggle, onChange }: Props) {
  return (
    <div className="sun-panel" role="group" aria-label="Lighting">
      <button type="button" role="switch" aria-checked={on} className="sun-toggle" onClick={onToggle}>
        <span>Real sunlight</span>
      </button>
      {on && sun && <Controls sun={sun} onChange={onChange} />}
      <QualitySwitch />
    </div>
  );
}

function Controls({ sun, onChange }: { sun: SunSettings; onChange: Props["onChange"] }) {
  const id = useId();
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const { place, date, minutes, facing } = sun;
  const times = useMemo(() => sunTimes(date, place), [date, place]);
  const { from, to } = daySpan(times);
  const set = (change: Partial<SunSettings>) => onChange((now) => ({ ...now, ...change }));

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const passed = ((now - last) / 1000) * PLAY_SPEED;
      last = now;
      onChange((sun) => ({ ...sun, minutes: Math.min(to, sun.minutes + passed) }));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [playing, to, onChange]);

  useEffect(() => {
    if (playing && minutes >= to) setPlaying(false);
  }, [playing, minutes, to]);

  function play() {
    if (minutes < from || minutes >= to - 5) set({ minutes: from });
    setPlaying(true);
  }

  function findMe() {
    setProblem(null);
    const sorry = () => setProblem("Your browser didn't share a location. Pick the nearest city instead.");
    if (!navigator.geolocation) return sorry();
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      // A tenth of a degree moves the sun by nothing you could see, and doesn't pin down a home.
      const round = (n: number) => Math.round(n * 10) / 10;
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      set({ place: { name: MY_LOCATION, latitude: round(coords.latitude), longitude: round(coords.longitude), zone } });
    }, sorry, { timeout: 15_000 });
  }

  return (
    <div className="sun-controls">
      <div className="sun-time">
        <label htmlFor={`${id}-time`}>
          <strong>{formatClock(minutes)}</strong>
        </label>
        <button type="button" onClick={() => (playing ? setPlaying(false) : play())}>
          {playing ? "Stop" : "Play the day"}
        </button>
        <button
          type="button"
          onClick={() => {
            setPlaying(false);
            set(localTime(Date.now(), place.zone));
          }}
        >
          Now
        </button>
      </div>
      <input
        id={`${id}-time`}
        type="range"
        min={0}
        max={1435}
        step={5}
        value={minutes}
        aria-label="Time of day"
        aria-valuetext={formatClock(minutes)}
        style={{ background: track(times, sunAt({ ...sun, minutes: 0 }).altitude > HORIZON) }}
        onChange={(e) => {
          setPlaying(false);
          set({ minutes: Number(e.target.value) });
        }}
      />
      <p>
        {place.name === MY_LOCATION ? "Your location" : place.name}. {describeDay(times, sunAt({ ...sun, minutes: 720 }).altitude > HORIZON)}
      </p>

      <details>
        <summary>Set date, place and direction</summary>
        <label htmlFor={`${id}-date`}>Date</label>
        <input id={`${id}-date`} type="date" value={date} min="1950-01-01" max="2050-12-31" required onChange={(e) => e.target.validity.valid && set({ date: e.target.value })} />

        <label htmlFor={`${id}-place`}>Nearest city</label>
        <select
          id={`${id}-place`}
          value={place.name}
          onChange={(e) => {
            const next = [...US_CITIES, ...WORLD_CITIES].find((p) => p.name === e.target.value);
            if (next) set({ place: next });
          }}
        >
          {place.name === MY_LOCATION && <option>{MY_LOCATION}</option>}
          <Cities label="United States" places={US_CITIES} />
          <Cities label="Rest of the world" places={WORLD_CITIES} />
        </select>
        <button type="button" className="sun-locate" onClick={findMe}>
          Use my location
        </button>
        {problem && <p role="alert">{problem}</p>}

        <label htmlFor={`${id}-facing`}>
          Top of the plan faces {BEARINGS[Math.round(facing / 45) % 8]} ({facing}°)
        </label>
        <input id={`${id}-facing`} type="range" min={0} max={355} step={5} value={facing} onChange={(e) => set({ facing: Number(e.target.value) })} />
      </details>
    </div>
  );
}

function Cities({ label, places }: { label: string; places: Place[] }) {
  const sorted = useMemo(() => [...places].sort((a, b) => a.name.localeCompare(b.name)), [places]);
  return (
    <optgroup label={label}>
      {sorted.map((p) => (
        <option key={p.name}>{p.name}</option>
      ))}
    </optgroup>
  );
}

/** The part of the day worth playing: half an hour either side of daylight. */
function daySpan({ sunrise, sunset }: SunTimes) {
  const late = sunset !== null && sunset > (sunrise ?? 0) ? sunset + 30 : 1435;
  return { from: Math.max(0, (sunrise ?? 0) - 30), to: Math.min(1435, late) };
}

/** Marks daylight on the slider's track. */
function track({ sunrise, sunset }: SunTimes, startsLight: boolean): string {
  const changes = [sunrise, sunset].filter((m) => m !== null).sort((a, b) => a - b);
  const edges = [0, ...changes, 1435];
  const bands = edges.slice(1).map((end, i) => {
    const color = startsLight === (i % 2 === 0) ? "var(--pencil)" : "var(--night)";
    return `${color} ${(edges[i]! / 1435) * 100}% ${(end / 1435) * 100}%`;
  });
  return `linear-gradient(90deg, ${bands.join(", ")})`;
}

function describeDay({ sunrise, sunset }: SunTimes, upAtNoon: boolean): string {
  if (sunrise === null && sunset === null) return upAtNoon ? "The sun stays up all day." : "The sun doesn't rise on this day.";
  return [sunrise !== null && `Sunrise ${formatClock(sunrise)}`, sunset !== null && `Sunset ${formatClock(sunset)}`].filter(Boolean).join(". ").concat(".");
}

function formatClock(minutes: number): string {
  const whole = Math.floor(minutes);
  const hour = Math.floor(whole / 60);
  return `${hour % 12 || 12}:${String(whole % 60).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}
