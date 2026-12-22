export class HttpError extends Error {
  readonly status: number | undefined;

  constructor(text: string, status?: number) {
    super(text);
    this.name = "HttpError";
    this.status = status;
  }
}
