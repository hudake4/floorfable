import type { ImageStorage } from "../../src/storage.ts";

export class MemoryStorage implements ImageStorage {
  readonly objects = new Map<string, { body: Buffer; contentType: string }>();

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await Promise.resolve(this.objects.set(key, { body, contentType }));
  }
}
