export class CatalogError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = "CatalogError";
    this.status = status;
  }
}
