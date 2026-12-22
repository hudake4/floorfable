/**
 * Where to go after signing in. Only places on this site are allowed, so a link such as
 * /login?next=https://evil.example can't send someone away once they've entered their password.
 */
export function safeNext(value: string | string[] | undefined): string {
  const next = Array.isArray(value) ? value[0] : value;
  // "//host" and "/\host" are read by browsers as another site.
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f]/.test(next)) return "/";
  // The login pages themselves would only bounce back here.
  if (/^\/(login|signup)(\/|\?|#|$)/.test(next)) return "/";
  return next;
}
