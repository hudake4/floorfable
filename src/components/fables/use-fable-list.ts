import { useEffect, useEffectEvent, useState } from "react";

import type { FableSummary } from "../../lib/fable.ts";
import { SignedOutError } from "../signed-out-error.ts";
import { requestFables } from "./fables-api.ts";

type LoadedFables = { status: "ready"; fables: FableSummary[] } | { status: "failed" | "signed-out"; fables: [] };
type FableList = { status: "loading" | "ready" | "failed"; fables: FableSummary[]; reload: () => Promise<void> };

export function useFableList(onSignedOut: () => void): FableList {
  const [list, setList] = useState<Pick<FableList, "status" | "fables">>({ status: "loading", fables: [] });

  function accept({ status, fables }: LoadedFables): void {
    if (status === "signed-out") {
      onSignedOut();
    } else {
      setList({ status, fables });
    }
  }

  const acceptFirst = useEffectEvent(accept);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFirst(): Promise<void> {
      const loaded = await loadFables(controller.signal);
      if (!controller.signal.aborted) {
        acceptFirst(loaded);
      }
    }
    void loadFirst();
    return () => controller.abort();
  }, []);

  return { ...list, reload: async () => accept(await loadFables(null)) };
}

async function loadFables(signal: AbortSignal | null): Promise<LoadedFables> {
  try {
    return { status: "ready", fables: await requestFables(signal) };
  } catch (error) {
    if (error instanceof SignedOutError) {
      return { status: "signed-out", fables: [] };
    }
    if (signal?.aborted !== true) {
      console.error(error);
    }
    return { status: "failed", fables: [] };
  }
}
