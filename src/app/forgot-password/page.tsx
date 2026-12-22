import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AuthPage } from "../../components/account/AuthPage.tsx";
import { ForgotPassword } from "../../components/account/ForgotPassword.tsx";

export const metadata: Metadata = { title: "Forgot your password? · Floorfable" };

export default function ForgotPasswordPage(): ReactNode {
  return (
    <AuthPage>
      <ForgotPassword />
    </AuthPage>
  );
}
