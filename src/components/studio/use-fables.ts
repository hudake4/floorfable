import { useRouter } from "next/navigation";
import { useState } from "react";

import type { FableSettings } from "../../lib/fable.ts";
import { buildPlan } from "../../lib/plan/build.ts";
import type { User } from "../../lib/user.ts";
import { changeFable, createFable, requestFable, requestPicture } from "../fables/fables-api.ts";
import type { Homes } from "./use-homes.ts";

type FablesOptions = {
  user: User | null;
  homes: Homes;
  settings: FableSettings;
  onRestore: (settings: FableSettings) => void;
};

type Fables = {
  shownId: string | null;
  wasSignedOut: boolean;
  save: (asCopy: boolean) => Promise<void>;
  open: (id: string) => void;
  forget: (id: string) => void;
  leave: () => void;
};

export function useFables({ user, homes, settings, onRestore }: FablesOptions): Fables {
  const router = useRouter();
  const [wasSignedOut, setWasSignedOut] = useState(false);
  const { home, changeHome, openHome } = homes;
  const ownerId = user?.id ?? "";
  const shownId = home.saved?.ownerId === ownerId ? home.saved.id : null;

  async function save(asCopy: boolean): Promise<void> {
    const { src, raw: plan, width, height, uploadedPicture } = home;
    const title = home.title.trim();
    if (shownId !== null && !asCopy) {
      await changeFable(shownId, { title, plan, settings });
      return;
    }
    const picture = uploadedPicture ?? (await requestPicture(src));
    const id = await createFable({ title, plan, settings, picture, width, height });
    changeHome(src, { saved: { id, ownerId } });
  }

  function open(id: string): void {
    openHome(async (signal) => {
      const fable = await requestFable(id, signal);
      const uploadedPicture = await requestPicture(`/api/fables/${id}/picture`, signal);
      const { title, width, height, plan: raw } = fable;
      const plan = buildPlan(raw);
      signal.throwIfAborted();
      onRestore(fable.settings);
      return { title, width, height, raw, plan, uploadedPicture, saved: { id, ownerId } };
    });
  }

  function forget(id: string): void {
    if (id === shownId) {
      changeHome(home.src, { saved: null });
    }
  }

  function leave(): void {
    setWasSignedOut(true);
    router.refresh();
  }

  return { shownId, wasSignedOut, save, open, forget, leave };
}
