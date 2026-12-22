import { useRef, useState } from "react";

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

export function useLatestJob(): LatestJob {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<AbortController | null>(null);

  async function run(job: Job): Promise<void> {
    latest.current?.abort();
    const controller = new AbortController();
    latest.current = controller;
    setProblem(null);
    const failure = await failureOf(job, controller.signal);
    if (latest.current === controller) {
      latest.current = null;
      setProgress(null);
      setProblem(failure);
    }
  }

  function cancel(): void {
    latest.current?.abort();
    latest.current = null;
    setProgress(null);
  }

  return { progress, problem, report: setProgress, clearProblem: () => setProblem(null), run, cancel };
}

async function failureOf(job: Job, signal: AbortSignal): Promise<string | null> {
  try {
    await job(signal);
    return null;
  } catch (error) {
    return signal.aborted ? null : explainToUser(error);
  }
}
