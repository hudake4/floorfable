import type { PDFPageProxy } from "pdfjs-dist";

import { MAX_PAGES } from "../../lib/floors.ts";
import type { Box } from "../../lib/floors.ts";

type Page = { overview: () => Promise<Blob>; cut: (box: Box) => Promise<Blob> };
type PictureType = "image/jpeg" | "image/png";
type DrawRequest = { box: Box; longestEdge: number; type: PictureType };
type Surface = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D };

export type OpenDocument = { isPdf: boolean; pages: Page[]; pageCount: number; close: () => void };

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const PDF_MARKER_SEARCH_BYTES = 1024;
const OVERVIEW_EDGE = 1500;
const PDF_FLOOR_EDGE = 1600;
const PICTURE_FLOOR_EDGE = 2576;
const MAX_PNG_BYTES = 10_000_000;
const PICTURE_QUALITY = 0.92;
const WHOLE: Box = { left: 0, top: 0, right: 1, bottom: 1 };

export class DocumentError extends Error {
  override name = "DocumentError";
}

export async function openDocument(file: File): Promise<OpenDocument> {
  const start = await file.slice(0, PDF_MARKER_SEARCH_BYTES).text();
  return start.includes("%PDF-") ? openPdf(file) : openPicture(file);
}

async function openPdf(file: File): Promise<OpenDocument> {
  if (file.size > MAX_PDF_BYTES) {
    throw new DocumentError("That PDF is over 50 MB. Save just the floor plan pages and upload those.");
  }
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const loading = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: "/pdfjs/cmaps/",
    iccUrl: "/pdfjs/iccs/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    isOffscreenCanvasSupported: false,
  });
  const close = (): void => {
    void loading.destroy();
  };
  try {
    const pdf = await loading.promise;
    const numbers = Array.from({ length: Math.min(pdf.numPages, MAX_PAGES) }, (_, index) => index + 1);
    const pages = await Promise.all(numbers.map(async (number) => pdf.getPage(number)));
    return { isPdf: true, pageCount: pdf.numPages, pages: pages.map((page) => toPdfPage(page)), close };
  } catch (error) {
    close();
    if (error instanceof pdfjs.PasswordException) {
      throw new DocumentError("That PDF is locked with a password. Save a copy without one and upload that.", {
        cause: error,
      });
    }
    throw new DocumentError("That PDF couldn't be opened. It may be damaged; try downloading it again.", {
      cause: error,
    });
  }
}

function toPdfPage(page: PDFPageProxy): Page {
  return {
    overview: async () => drawPdfPage(page, { box: WHOLE, longestEdge: OVERVIEW_EDGE, type: "image/jpeg" }),
    cut: async (box) => drawPdfPage(page, { box, longestEdge: PDF_FLOOR_EDGE, type: "image/png" }),
  };
}

async function drawPdfPage(page: PDFPageProxy, { box, longestEdge, type }: DrawRequest): Promise<Blob> {
  const full = page.getViewport({ scale: 1 });
  const width = (box.right - box.left) * full.width;
  const height = (box.bottom - box.top) * full.height;
  const scale = longestEdge / Math.max(width, height);
  const { canvas } = createReproducibleSurface(width * scale, height * scale);
  const viewport = page.getViewport({
    scale,
    offsetX: -box.left * full.width * scale,
    offsetY: -box.top * full.height * scale,
  });
  await page.render({ canvas, viewport }).promise;
  return savePicture(canvas, type);
}

async function openPicture(file: File): Promise<OpenDocument> {
  const bitmap = await decodePicture(file);
  return {
    isPdf: false,
    pageCount: 1,
    pages: [
      {
        overview: async () => drawPicture(bitmap, { box: WHOLE, longestEdge: OVERVIEW_EDGE, type: "image/jpeg" }),
        cut: async (box) => drawPicture(bitmap, { box, longestEdge: PICTURE_FLOOR_EDGE, type: "image/png" }),
      },
    ],
    close: () => bitmap.close(),
  };
}

async function decodePicture(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch (error) {
    throw new DocumentError("That file couldn't be opened. Use a PDF, JPG, PNG, WebP or GIF.", { cause: error });
  }
}

async function drawPicture(bitmap: ImageBitmap, { box, longestEdge, type }: DrawRequest): Promise<Blob> {
  const width = (box.right - box.left) * bitmap.width;
  const height = (box.bottom - box.top) * bitmap.height;
  const zoom = Math.min(1, longestEdge / Math.max(width, height));
  const { canvas, context } = createReproducibleSurface(width * zoom, height * zoom);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    bitmap,
    box.left * bitmap.width,
    box.top * bitmap.height,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return savePicture(canvas, type);
}

function createReproducibleSurface(width: number, height: number): Surface {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    throw new DocumentError("This browser couldn't draw the page. Close some tabs and try again.");
  }
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function savePicture(canvas: HTMLCanvasElement, type: PictureType): Promise<Blob> {
  const blob = await encodePicture(canvas, type);
  return blob.size > MAX_PNG_BYTES ? encodePicture(canvas, "image/jpeg") : blob;
}

async function encodePicture(canvas: HTMLCanvasElement, type: PictureType): Promise<Blob> {
  const { promise, resolve, reject } = Promise.withResolvers<Blob>();
  canvas.toBlob(
    (blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new DocumentError("This page is too large to draw."));
      }
    },
    type,
    PICTURE_QUALITY,
  );
  return promise;
}
