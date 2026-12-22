import type { ReactNode } from "react";

type SubmitButtonProps = { label: string; working: boolean };

export function SubmitButton({ label, working }: SubmitButtonProps): ReactNode {
  return (
    <button type="submit" className="primary" disabled={working}>
      {working && <span className="spinner" aria-hidden="true" />}
      {working ? "One moment…" : label}
    </button>
  );
}
