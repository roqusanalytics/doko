import type { PdfPageChange } from "./pdfPages";
import { runPdfWorker } from "./pdfInput";

function pagesWorker(bytes: Uint8Array, signal: AbortSignal, change?: PdfPageChange) {
  // Clone inputs via structured clone: the renderer still needs these bytes for preview, Apply and Undo.
  return runPdfWorker<{ bytes: Uint8Array; change?: PdfPageChange }, { count?: number; bytes?: Uint8Array; error?: string }>(
    () => new Worker(new URL("./pdfPages.worker.ts", import.meta.url), { type: "module" }),
    { bytes, change },
    signal,
    {
      timeout: "PDF page processing timed out. Try a smaller PDF.",
      failed: "PDF page processing failed. Try again.",
      messageError: "Couldn't read the processed PDF. Try again.",
    },
  );
}

export async function inspectPdfPagesInWorker(bytes: Uint8Array, signal: AbortSignal) {
  return (await pagesWorker(bytes, signal)).count!;
}

export async function changePdfPagesInWorker(bytes: Uint8Array, change: PdfPageChange, signal: AbortSignal) {
  return (await pagesWorker(bytes, signal, change)).bytes!;
}
