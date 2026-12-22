import { useCallback, useEffect, useRef } from "react";

export function useObjectUrls(urlsInUse: string[]): (picture: Blob) => string {
  const createdUrls = useRef(new Set<string>());

  useEffect(() => {
    for (const url of createdUrls.current) {
      if (!urlsInUse.includes(url)) {
        URL.revokeObjectURL(url);
        createdUrls.current.delete(url);
      }
    }
  }, [urlsInUse]);

  return useCallback((picture: Blob) => {
    const url = URL.createObjectURL(picture);
    createdUrls.current.add(url);
    return url;
  }, []);
}
