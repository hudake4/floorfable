// Turns an uploaded file into page pictures. Runs in the browser, so a PDF never has to leave it.
import { MAX_PAGES, type Box } from "./floors.ts";

const MAX_PDF_BYTES = 50 * 1024 * 1024;
/** The longest side, in pixels, of the page pictures searched for floors. */
const OVERVIEW_EDGE = 1500;
/** The longest side of one floor cut out of a PDF, which stays sharp at any size. */
const PDF_FLOOR_EDGE = 1600;
/** The longest side of one floor cut out of a picture. Claude takes nothing larger. */
const PICTURE_FLOOR_EDGE = 2576;
const MAX_PNG_BYTES = 10_000_000;

const WHOLE: Box = { left: 0, top: 0, right: 1, bottom: 1 };

export class DocumentError extends Error {}

type Page = {
  /** The whole page, small. */
  overview: () => Promise<Blob>;
  /** Part of the page, in detail. */
  cut: (box: Box) => Promise<Blob>;
};
export type OpenDocument = { isPdf: boolean; pages: Page[]; pageCount: number; close: () => void };

export async function openDocument(file: File): Promise<OpenDocument> {
  // Some PDFs have a few stray bytes before the marker.
  const start = await file.slice(0, 1024).text();
  return start.includes("%PDF-") ? openPdf(file) : openPicture(file);
}

async function openPdf(file: File): Promise<OpenDocument> {
  if (file.size > MAX_PDF_BYTES) throw new DocumentError("That PDF is over 50 MB. Save just the floor plan pages and upload those.");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  const loading = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: "/pdfjs/cmaps/",
    iccUrl: "/pdfjs/iccs/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    // Its output varies slightly from run to run; see `blank` for why that costs money.
    isOffscreenCanvasSupported: false,
  });
  const close = () => void loading.destroy();
  try {
    const pdf = await loading.promise;
    const numbers = Array.from({ length: Math.min(pdf.numPages, MAX_PAGES) }, (_, i) => i + 1);
    const pages = await Promise.all(numbers.map((n) => pdf.getPage(n)));
    const draw = async (page: (typeof pages)[number], box: Box, edge: number, type: string) => {
      const full = page.getViewport({ scale: 1 });
      const scale = edge / Math.max((box.right - box.left) * full.width, (box.bottom - box.top) * full.height);
      const { canvas } = blank((box.right - box.left) * full.width * scale, (box.bottom - box.top) * full.height * scale);
      const viewport = page.getViewport({ scale, offsetX: -box.left * full.width * scale, offsetY: -box.top * full.height * scale });
      await page.render({ canvas, viewport }).promise;
      return save(canvas, type);
    };
    return {
      isPdf: true,
      pageCount: pdf.numPages,
      pages: pages.map((page) => ({
        overview: () => draw(page, WHOLE, OVERVIEW_EDGE, "image/jpeg"),
        cut: (box) => draw(page, box, PDF_FLOOR_EDGE, "image/png"),
      })),
      close,
    };
  } catch (cause) {
    close();
    if (cause instanceof pdfjs.PasswordException) {
      throw new DocumentError("That PDF is locked with a password. Save a copy without one and upload that.", { cause });
    }
    throw new DocumentError("That PDF couldn't be opened. It may be damaged; try downloading it again.", { cause });
  }
}

async function openPicture(file: File): Promise<OpenDocument> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch (cause) {
    throw new DocumentError("That file couldn't be opened. Use a PDF, JPG, PNG, WebP or GIF.", { cause });
  }
  const draw = (box: Box, edge: number, type: string) => {
    const width = (box.right - box.left) * bitmap.width;
    const height = (box.bottom - box.top) * bitmap.height;
    const zoom = Math.min(1, edge / Math.max(width, height));
    const { canvas, context } = blank(width * zoom, height * zoom);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, box.left * bitmap.width, box.top * bitmap.height, width, height, 0, 0, canvas.width, canvas.height);
    return save(canvas, type);
  };
  return {
    isPdf: false,
    pageCount: 1,
    pages: [{ overview: () => draw(WHOLE, OVERVIEW_EDGE, "image/jpeg"), cut: (box) => draw(box, PICTURE_FLOOR_EDGE, "image/png") }],
    close: () => bitmap.close(),
  };
}

function blank(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  // Drawing on the processor gives the same bytes every time. The graphics card may not, and
  // then an answer that was already paid for wouldn't be recognised.
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

async function save(canvas: HTMLCanvasElement, type: string): Promise<Blob> {
  const as = (format: string) =>
    new Promise<Blob>((done, failed) =>
      canvas.toBlob((blob) => (blob ? done(blob) : failed(new DocumentError("This page is too large to draw."))), format, 0.92),
    );
  const blob = await as(type);
  return blob.size > MAX_PNG_BYTES ? as("image/jpeg") : blob;
}
