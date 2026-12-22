export class RobotsError extends Error {
  readonly forbidden: boolean;

  constructor(text: string, forbidden: boolean) {
    super(text);
    this.name = "RobotsError";
    this.forbidden = forbidden;
  }
}
