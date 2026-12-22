import type { ReactNode } from "react";

import { withKeys } from "../../lib/with-keys.ts";

export function Warnings({ warnings }: { warnings: string[] }): ReactNode {
  if (warnings.length === 0) {
    return null;
  }
  return (
    <section>
      <h2>Worth checking</h2>
      <ul>
        {withKeys(warnings, (warning) => warning).map(({ key, item: warning }) => (
          <li key={key}>{warning}</li>
        ))}
      </ul>
    </section>
  );
}
