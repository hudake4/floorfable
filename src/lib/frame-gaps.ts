import { typicalFrame } from "./pace.ts";

const FRAMES_TO_GET_GOING = 2;

export class FrameGaps {
  private gaps: number[] = [];
  private framesInARow = 0;
  private lastFrame = 0;

  follow(now: number): void {
    if (this.framesInARow > FRAMES_TO_GET_GOING) {
      this.gaps.push(now - this.lastFrame);
    }
    this.framesInARow += 1;
    this.lastFrame = now;
  }

  pause(): void {
    this.framesInARow = 0;
  }

  judge(): number | null {
    const time = typicalFrame(this.gaps);
    if (time !== null) {
      this.gaps = [];
      this.pause();
    }
    return time;
  }
}
