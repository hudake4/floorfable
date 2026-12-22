import type { HttpClient } from "../../src/http-types.ts";
import { fakeHttp } from "./fake-http.ts";
import { makePicture } from "./picture.ts";

export type Pictures = Map<string, Buffer | Error>;

export function pictureHost(pictures: Pictures): HttpClient {
  return {
    ...fakeHttp({}),
    download: async (url) => {
      const found = pictures.get(url) ?? (await makePicture());
      if (found instanceof Error) {
        throw found;
      }
      return { status: 200, ok: true, bytes: found, url };
    },
  };
}
