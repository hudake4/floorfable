import { useState } from "react";
import type { ReactNode } from "react";

import type { FableSummary } from "../../lib/fable.ts";

type FableItemProps = {
  fable: FableSummary;
  isShown: boolean;
  busy: boolean;
  onOpen: () => void;
  onDelete: () => void;
};

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

export function FableItem({ fable, isShown, busy, onOpen, onDelete }: FableItemProps): ReactNode {
  const [isAsking, setIsAsking] = useState(false);
  return (
    <li aria-current={isShown ? "true" : undefined}>
      <button type="button" className="open" disabled={busy} onClick={onOpen}>
        <strong>{fable.title}</strong>
        <span>{isShown ? "On show" : `Saved ${dateFormat.format(fable.updatedAt)}`}</span>
      </button>
      {isAsking ? (
        <span className="sure">
          <button type="button" className="danger" disabled={busy} onClick={onDelete}>
            Delete
          </button>
          <button type="button" className="link" onClick={() => setIsAsking(false)}>
            Keep
          </button>
        </span>
      ) : (
        <button type="button" className="link" aria-label={`Delete ${fable.title}`} onClick={() => setIsAsking(true)}>
          Delete
        </button>
      )}
    </li>
  );
}
