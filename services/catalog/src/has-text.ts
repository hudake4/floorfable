export function hasText(text: string | null | undefined): text is string {
  return text !== null && text !== undefined && text !== "";
}
