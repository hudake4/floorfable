import type { ReactNode } from "react";

import { AccountFrame } from "../../components/account/AccountFrame.tsx";

import "./account.css";

export default function AccountLayout({ children }: { children: ReactNode }): ReactNode {
  return <AccountFrame>{children}</AccountFrame>;
}
