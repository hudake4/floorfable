import type { ReactNode } from "react";

import { MAX_TITLE } from "../../lib/fable.ts";

type SaveFableProps = {
  title: string;
  isSaved: boolean;
  busy: boolean;
  onRename: (title: string) => void;
  onSave: (asCopy: boolean) => void;
};

export function SaveFable({ title, isSaved, busy, onRename, onSave }: SaveFableProps): ReactNode {
  const isDisabled = busy || title.trim() === "";
  return (
    <div className="save">
      <label htmlFor="fable-name">Name</label>
      <input
        id="fable-name"
        type="text"
        value={title}
        maxLength={MAX_TITLE}
        onChange={(event) => onRename(event.target.value)}
      />
      <div className="actions">
        <button type="button" className="primary" disabled={isDisabled} onClick={() => onSave(false)}>
          {isSaved ? "Save changes" : "Save as a Fable"}
        </button>
        {isSaved && (
          <button type="button" className="secondary" disabled={isDisabled} onClick={() => onSave(true)}>
            Save a copy
          </button>
        )}
      </div>
      <p>Saves the plan, the name and your settings: units, and the sun.</p>
    </div>
  );
}
