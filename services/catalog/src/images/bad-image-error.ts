export class BadImageError extends Error {
  constructor(text: string) {
    super(text);
    this.name = "BadImageError";
  }
}
