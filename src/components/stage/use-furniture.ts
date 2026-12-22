import { useEffect, useMemo, useState } from "react";

import type { Piece } from "../../lib/plan/furniture/catalog.ts";
import { furnish } from "../../lib/plan/furniture/furnish.ts";
import type { Plan } from "../../lib/plan/model.ts";
import { readModels } from "./furniture-models.ts";
import type { FurnitureModels } from "./furniture-models.ts";

export type FurnitureState = { pieces: Piece[]; models: FurnitureModels | null };

const MODELS_URL = "/furniture/models.json";
let loading: Promise<FurnitureModels> | null = null;

export function useFurniture(plan: Plan, isWanted: boolean): FurnitureState {
  const pieces = useMemo(() => furnish(plan), [plan]);
  const [models, setModels] = useState<FurnitureModels | null>(null);

  useEffect(() => {
    if (!isWanted || models) {
      return;
    }
    let isCurrent = true;
    async function load(): Promise<void> {
      const loaded = await loadOrStayEmpty();
      if (isCurrent) {
        setModels(loaded);
      }
    }
    void load();
    return () => {
      isCurrent = false;
    };
  }, [isWanted, models]);

  return { pieces, models: isWanted ? models : null };
}

async function loadOrStayEmpty(): Promise<FurnitureModels | null> {
  loading ??= fetchModels();
  try {
    return await loading;
  } catch (error) {
    loading = null;
    console.warn("Couldn't load the furniture, so the rooms stay empty.", error);
    return null;
  }
}

async function fetchModels(): Promise<FurnitureModels> {
  const response = await fetch(MODELS_URL);
  if (!response.ok) {
    throw new Error(`The furniture file answered ${response.status}.`);
  }
  return readModels(await response.text());
}
