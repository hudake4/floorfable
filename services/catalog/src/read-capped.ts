import { collectBytes } from "./collect-bytes.ts";
import { HttpError } from "./http-error.ts";
import type { WebResponse } from "./http-types.ts";

export async function readCapped(response: WebResponse, maxBytes: number, url: URL): Promise<Buffer> {
  const { body, headers, status } = response;
  if (body === null) {
    return Buffer.alloc(0);
  }
  if (Number(headers.get("content-length") ?? 0) > maxBytes) {
    await body.cancel();
    throw tooBig(url, maxBytes, status);
  }
  const bytes = await collectBytes(body, maxBytes);
  if (bytes === null) {
    throw tooBig(url, maxBytes, status);
  }
  return bytes;
}

function tooBig(url: URL, maxBytes: number, status: number): HttpError {
  return new HttpError(`${url.href} is bigger than ${maxBytes} bytes`, status);
}
