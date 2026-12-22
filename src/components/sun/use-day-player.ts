import { useEffect, useEffectEvent, useState } from "react";

import type { SunSettings } from "../../lib/sun.ts";

export type ChangeSun = (change: (sun: SunSettings) => SunSettings) => void;
type DayPlayer = { playing: boolean; play: () => void; stop: () => void };
type Span = { from: number; to: number };

const SUN_MINUTES_PER_SECOND = 40;
const ALMOST_OVER_MINUTES = 5;

export function useDayPlayer(minutes: number, { from, to }: Span, onChange: ChangeSun): DayPlayer {
  const [playing, setPlaying] = useState(false);

  const advance = useEffectEvent((elapsedMs: number) => {
    if (minutes >= to) {
      setPlaying(false);
      return;
    }
    const passed = (elapsedMs / 1000) * SUN_MINUTES_PER_SECOND;
    onChange((sun) => ({ ...sun, minutes: Math.min(to, sun.minutes + passed) }));
  });

  useEffect(() => {
    if (!playing) {
      return;
    }
    let last = performance.now();
    let frame = 0;
    const tick = (now: number): void => {
      advance(now - last);
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  return {
    playing,
    play: () => {
      if (minutes < from || minutes >= to - ALMOST_OVER_MINUTES) {
        onChange((sun) => ({ ...sun, minutes: from }));
      }
      setPlaying(true);
    },
    stop: () => setPlaying(false),
  };
}
