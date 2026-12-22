import { fingerprint } from "./fingerprint.ts";

type KnownBrowser = { name: string; value: string; options: CookieOptions };
type CookieOptions = { httpOnly: true; sameSite: "lax"; path: string; maxAge: number; secure: boolean };

const NAME = "floorfable-knows-password";
const ONE_DAY = 24 * 60 * 60;

export function knownBrowser(email: string, address: string): KnownBrowser {
  return {
    name: NAME,
    value: fingerprint(email),
    options: {
      httpOnly: true,
      sameSite: "lax",
      path: "/api/auth",
      maxAge: ONE_DAY,
      secure: address.startsWith("https://"),
    },
  };
}

export function isKnownBrowser(email: string, headers: Headers): boolean {
  const cookies = (headers.get("cookie") ?? "").split(";").map((cookie) => cookie.trim());
  return cookies.includes(`${NAME}=${fingerprint(email)}`);
}
