import type { ReactNode } from "react";

import type { FableSettings } from "../../lib/fable.ts";
import type { User } from "../../lib/user.ts";
import { FablesPanel } from "../fables/FablesPanel.tsx";
import { VisitorFables } from "../fables/VisitorFables.tsx";
import { useFables } from "./use-fables.ts";
import type { Homes } from "./use-homes.ts";

type FablesSectionProps = {
  user: User | null;
  homes: Homes;
  settings: FableSettings;
  onRestore: (settings: FableSettings) => void;
};

export function FablesSection({ user, homes, settings, onRestore }: FablesSectionProps): ReactNode {
  const { shownId, wasSignedOut, save, open, forget, leave } = useFables({ user, homes, settings, onRestore });
  if (!user) {
    return <VisitorFables wasSignedOut={wasSignedOut} />;
  }
  return (
    <FablesPanel
      key={user.id}
      shownId={shownId}
      title={homes.home.title}
      busy={homes.progress !== null}
      onRename={(title) => homes.changeHome(homes.home.src, { title })}
      onSave={save}
      onOpen={open}
      onDeleted={forget}
      onSignedOut={leave}
    />
  );
}
