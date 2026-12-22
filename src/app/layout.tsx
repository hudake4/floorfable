import "@fontsource-variable/bricolage-grotesque";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Masthead } from "../components/account/Masthead.tsx";
import { signedInUser } from "../server/signed-in-user.ts";

import "./globals.css";
import "./chrome.css";

export const metadata: Metadata = {
  title: "Floorfable",
  description: "Upload a floor plan and walk through it in 3D.",
};

export const viewport: Viewport = { themeColor: "#1e5a4e" };

export default async function RootLayout({ children }: { children: ReactNode }): Promise<ReactNode> {
  return (
    <html lang="en">
      <body>
        <Masthead user={await signedInUser()} />
        {children}
      </body>
    </html>
  );
}
