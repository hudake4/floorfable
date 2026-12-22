import type { ReactNode } from "react";

type AccountFormProps = { children: ReactNode; onSubmit: () => Promise<void> };

export function AccountForm({ children, onSubmit }: AccountFormProps): ReactNode {
  return (
    <form
      className="auth-form"
      onSubmit={(event) => {
        event.preventDefault();
        void onSubmit();
      }}
    >
      {children}
    </form>
  );
}
