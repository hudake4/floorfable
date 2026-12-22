import { useId } from "react";
import type { ReactNode } from "react";

type EmailFieldProps = { value: string; onChange: (email: string) => void };

export function EmailField({ value, onChange }: EmailFieldProps): ReactNode {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Email</label>
      <div className="control">
        <input
          id={id}
          type="email"
          name="email"
          autoComplete="username"
          required
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
    </div>
  );
}
