import type { ReactNode } from "react";

import { withNext } from "../../lib/redirect.ts";
import type { SignInButton } from "../../lib/sign-in-button.ts";
import { authClient } from "./auth-client.ts";
import type { AuthCall } from "./auth-client.ts";
import { ProviderMark } from "./ProviderMark.tsx";

type ProviderButtonsProps = {
  buttons: SignInButton[];
  next: string;
  working: boolean;
  onAttempt: (call: AuthCall) => void;
};

export function ProviderButtons({ buttons, next, working, onAttempt }: ProviderButtonsProps): ReactNode {
  if (buttons.length === 0) {
    return null;
  }
  const places = { callbackURL: next, errorCallbackURL: withNext("/login", next) };
  return (
    <>
      <div className="providers">
        {buttons.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            disabled={working}
            onClick={() => onAttempt(async () => authClient.signIn.social({ provider: id, ...places }))}
          >
            <ProviderMark id={id} />
            <span>Continue with {label}</span>
          </button>
        ))}
      </div>
      <p className="or">or use your email</p>
    </>
  );
}
