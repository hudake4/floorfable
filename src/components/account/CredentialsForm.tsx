import Link from "next/link";
import type { ReactNode } from "react";

import { AccountForm } from "./AccountForm.tsx";
import { EmailField } from "./EmailField.tsx";
import { PasswordField } from "./PasswordField.tsx";
import { SubmitButton } from "./SubmitButton.tsx";

export type Credentials = { email: string; password: string };
type CredentialsFormProps = {
  isCreating: boolean;
  working: boolean;
  credentials: Credentials;
  onChange: (credentials: Credentials) => void;
  onSubmit: () => Promise<void>;
};

export function CredentialsForm(props: CredentialsFormProps): ReactNode {
  const { isCreating, working, credentials, onChange, onSubmit } = props;
  return (
    <AccountForm onSubmit={onSubmit}>
      <EmailField value={credentials.email} onChange={(email) => onChange({ ...credentials, email })} />
      <PasswordField
        label="Password"
        isNew={isCreating}
        value={credentials.password}
        onChange={(password) => onChange({ ...credentials, password })}
        aside={!isCreating && <Link href="/forgot-password">Forgot password?</Link>}
      />
      <SubmitButton label={isCreating ? "Create account" : "Sign in"} working={working} />
    </AccountForm>
  );
}
