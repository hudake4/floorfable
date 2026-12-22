/** A failure whose message is written for the person using the app. `status` is 0 when the app couldn't be reached. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** Calls the app's own server and gives back its JSON answer, or throws an ApiError that says what went wrong. */
export async function api<T = void>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (cause) {
    if (init?.signal?.aborted) throw cause;
    throw new ApiError("Couldn't reach the app. Check that it's still running, then try again.", 0, { cause });
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(body?.error ?? "Something went wrong. Try again.", response.status);
  return body as T;
}

export const jsonBody = (body: unknown): RequestInit => ({ body: JSON.stringify(body), headers: { "content-type": "application/json" } });
