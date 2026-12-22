import Link from "next/link";
import type { ReactNode } from "react";

export function VisitorFables({ wasSignedOut }: { wasSignedOut: boolean }): ReactNode {
  return (
    <section className="fables" id="fables" aria-labelledby="fables-heading">
      <h2 id="fables-heading">Your Fables</h2>
      <p>Save a floor plan as a Fable, with your settings, and come back to it later on any device.</p>
      <div className="actions visitor-actions">
        <Link href="/login">Sign in</Link>
        <Link href="/signup">Create an account</Link>
      </div>
      {wasSignedOut && (
        <p className="error" role="alert">
          You were signed out. Sign in again to carry on.
        </p>
      )}
    </section>
  );
}
