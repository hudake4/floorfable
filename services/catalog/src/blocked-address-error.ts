export class BlockedAddressError extends Error {
  constructor(host: string) {
    super(`${host} isn't on the public internet, so it wasn't contacted`);
    this.name = "BlockedAddressError";
  }
}
