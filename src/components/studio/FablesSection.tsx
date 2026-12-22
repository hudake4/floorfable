import type { ReactNode } from "react";

import type { FableSettings } from "../../lib/fable.ts";
import type { User } from "../../lib/user.ts";
import { FablesPanel } from "../fables/FablesPanel.tsx";
import { VisitorFables } from "../fables/VisitorFables.tsx";
import { useFables } from "./use-fables.ts";
import type { Homes } from "./use-homes.ts";

type FablesSectionProps = {
  user: User | null;
  wasSignedOut: boolean;
  homes: Homes;
  settings: FableSettings;
  onRestore: (settings: FableSettings) => void;
  onSignedOut: () => void;
};

export function FablesSection(props: FablesSectionProps): ReactNode {
  const { user, wasSignedOut, homes, settings, onRestore, onSignedOut } = props;
  const { shownId, save, open, forget } = useFables({ user, homes, settings, onRestore });
  if (!user || wasSignedOut) {
    return <VisitorFables wasSignedOut={wasSignedOut} />;
  }
  return (
    <FablesPanel
      key={user.id}
      ownerId={user.id}
      shownId={shownId}
      title={homes.home.title}
      busy={homes.progress !== null}
      onRename={(title) => homes.changeHome(homes.home.src, { title })}
      onSave={save}
      onOpen={open}
      onDeleted={forget}
      onSignedOut={onSignedOut}
    />
  );
}
