export class LeaseLostError extends Error {
  constructor(sourceId: string) {
    super(`Another worker has taken over ${sourceId}`);
    this.name = "LeaseLostError";
  }
}
