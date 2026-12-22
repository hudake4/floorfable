import { useRef, useState } from "react";

import { SignedOutError } from "../signed-out-error.ts";
import { explainToUser } from "./explain-to-user.ts";

export type Progress = { task: string; patience: string; picture: Blob | null };
type Job = (signal: AbortSignal) => Promise<void>;
type LatestJob = {
  progress: Progress | null;
  problem: string | null;
  report: (progress: Progress) => void;
  clearProblem: () => void;
  run: (job: Job) => Promise<void>;
  cancel: () => void;
};

export function useLatestJob(onSignedOut: () => void): LatestJob {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<AbortController | null>(null);

  async function run(job: Job): Promise<void> {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    setProblem(null);
    const error = await errorOf(job, controller.signal);
    if (latest.current === controller) {
      latest.current = null;
      setProgress(null);
      setProblem(error === null ? null : explainToUser(error));
      if (error instanceof SignedOutError) {
        onSignedOut();
      }
    }
  }

  function cancel(): void {
    latest.current?.abort();
    latest.current = null;
    setProgress(null);
  }

  return { progress, problem, report: setProgress, clearProblem: () => setProblem(null), run, cancel };
}

async function errorOf(job: Job, signal: AbortSignal): Promise<unknown> {
  try {
    await job(signal);
    return null;
  } catch (error) {
    return signal.aborted ? null : error;
  }
}
