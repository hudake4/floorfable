import { useId, useState } from "react";
import type { ReactNode } from "react";

import { MAX_PASSWORD, MIN_PASSWORD } from "../../lib/auth-messages.ts";
import { CheckIcon, EyeIcon, EyeOffIcon, LockIcon } from "../Icons.tsx";

type PasswordFieldProps = {
  label: string;
  isNew: boolean;
  value: string;
  onChange: (password: string) => void;
  aside?: ReactNode;
};

export function PasswordField({ label, isNew, value, onChange, aside }: PasswordFieldProps): ReactNode {
  const id = useId();
  const rulesId = useId();
  const [isShown, setIsShown] = useState(false);
  return (
    <div className="field">
      <div className="label-row">
        <label htmlFor={id}>{label}</label>
        {aside}
      </div>
      <div className="control">
        <LockIcon />
        <input
          id={id}
          type={isShown ? "text" : "password"}
          name="password"
          autoComplete={isNew ? "new-password" : "current-password"}
          required
          minLength={isNew ? MIN_PASSWORD : undefined}
          maxLength={MAX_PASSWORD}
          aria-describedby={isNew ? rulesId : undefined}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className="reveal"
          aria-pressed={isShown}
          aria-label="Show password"
          onClick={() => setIsShown(!isShown)}
        >
          {isShown ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
      {isNew && (
        <p id={rulesId} className="rule" data-met={value.length >= MIN_PASSWORD}>
          <CheckIcon />
          At least {MIN_PASSWORD} characters
        </p>
      )}
    </div>
  );
}
