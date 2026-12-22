import { headers } from "next/headers";
import { describe, expect, it, vi } from "vitest";

import { requireSignedIn } from "../../server/signed-in-user.ts";
import { newUser, tempAccounts } from "../../test/accounts.ts";
import studioPage from "./page.tsx";

vi.mock(import("next/headers"), async (load) => ({ ...(await load()), headers: vi.fn<typeof headers>() }));

tempAccounts();

function arriveWith(cookie: string) {
  vi.mocked(headers).mockResolvedValue(new Headers({ cookie, host: "localhost" }));
}

describe("the studio", () => {
  it("sends a visitor to the sign-in page", async () => {
    arriveWith("");

    await expect(studioPage()).rejects.toHaveProperty("digest", expect.stringContaining(";/login;"));
  });

  it("sends someone with a made-up session to the sign-in page", async () => {
    arriveWith("better-auth.session_token=made-up.signature");

    await expect(studioPage()).rejects.toHaveProperty("digest", expect.stringContaining(";/login;"));
  });

  it("remembers where a visitor was going", async () => {
    arriveWith("");

    await expect(requireSignedIn("/plans")).rejects.toHaveProperty(
      "digest",
      expect.stringContaining(";/login?next=%2Fplans;"),
    );
  });

  it("lets someone who is signed in through", async () => {
    const { cookie } = await newUser("resident@example.com");
    arriveWith(cookie);

    await expect(studioPage()).resolves.toHaveProperty("props.user.email", "resident@example.com");
  });
});
