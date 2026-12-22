import type { ReactNode } from "react";

import { SampleHome } from "./SampleHome.tsx";

export function AccountFrame({ children }: { children: ReactNode }): ReactNode {
  return (
    <main className="account-frame">
      <SampleHome />
      <section className="account-sheet">
        <h1>Floorfable</h1>
        {children}
      </section>
    </main>
  );
}
