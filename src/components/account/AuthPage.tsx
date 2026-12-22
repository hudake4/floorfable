import type { ReactNode } from "react";

import { SampleHome } from "./SampleHome.tsx";

export function AuthPage({ children }: { children: ReactNode }): ReactNode {
  return (
    <main className="auth">
      <SampleHome />
      <section className="auth-panel">
        <div className="auth-column">{children}</div>
      </section>
    </main>
  );
}
