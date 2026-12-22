const MAX_PICTURES = 8;

export function cleanPictures(urls: readonly string[]): string[] {
  const pictures = new Map<string, string>();
  for (const raw of urls) {
    const url = raw.trim().replace(/^\/\//u, "https://");
    const address = url.replace(/\?.*$/su, "");
    if (/^https?:\/\//iu.test(url) && URL.canParse(url) && !pictures.has(address)) {
      pictures.set(address, url);
    }
  }
  return [...pictures.values()].slice(0, MAX_PICTURES);
}
