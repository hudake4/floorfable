import { describe, expect, it, vi } from "vitest";

import { currentUser } from "../../../../server/auth.ts";
import type { sendEmail } from "../../../../server/email.ts";
import { checkPassword } from "../../../../server/passwords.ts";
import { callAuth, cookieFrom, newUser, signIn, tempAccounts } from "../../../../test/accounts.ts";
import { resetToken } from "../../../../test/mailbox.ts";

vi.mock(import("../../../../server/email.ts"), () => ({
  canSendEmail: () => true,
  sendEmail: vi.fn<typeof sendEmail>(),
}));

vi.mock(import("../../../../server/passwords.ts"), async (load) => {
  const passwords = await load();
  return { ...passwords, checkPassword: vi.fn<typeof passwords.checkPassword>(passwords.checkPassword) };
});

tempAccounts();

describe("a password that was just reset", () => {
  it("can't be replaced with an older link", async () => {
    const email = "two-links@example.com";
    await newUser(email);
    await callAuth("/request-password-reset", { email, redirectTo: "/reset-password" });
    const older = await resetToken();
    await callAuth("/request-password-reset", { email, redirectTo: "/reset-password" });
    const newer = await resetToken();
    const changed = await callAuth("/reset-password", { token: newer, newPassword: "from the newer link" });
    const again = await callAuth("/reset-password", { token: older, newPassword: "from the older link" });

    expect(older).not.toBe(newer);
    expect([changed.status, again.status]).toStrictEqual([200, 400]);
  });
});

describe("a password that is replaced while someone signs in with it", () => {
  it("doesn't let them in", async () => {
    const email = "overtaken@example.com";
    await newUser(email);
    await callAuth("/request-password-reset", { email, redirectTo: "/reset-password" });
    const token = await resetToken();
    vi.mocked(checkPassword).mockImplementationOnce(async () => {
      await callAuth("/reset-password", { token, newPassword: "the owner's new one" });
      return true;
    });
    const overtaken = await signIn({ email });
    const owner = await signIn({ email, password: "the owner's new one" });

    expect([overtaken.status, owner.status]).toStrictEqual([401, 200]);
    await expect(currentUser(new Headers({ cookie: cookieFrom(overtaken), host: "localhost" }))).resolves.toBeNull();
  });
});
