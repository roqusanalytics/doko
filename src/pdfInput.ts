export const MAX_PDF_BYTES = 300 * 1024 * 1024;

// The viewer creates a page view and DOM element for every reported page, even with lazy rendering.
export const MAX_PDF_PAGES = 10_000;

export function checkPdfSize(size: number, limit = MAX_PDF_BYTES) {
  if (size > limit) throw new Error("That PDF is larger than 300 MB.");
}

export function checkPageCount(count: number) {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("The PDF has an invalid page count.");

  if (count > MAX_PDF_PAGES) throw new Error("Doko can open PDFs with up to 10,000 pages.");
}

export function checkPdfHeader(
  bytes: Uint8Array,
  messages: { empty?: string; invalid?: string } = {},
) {
  checkPdfSize(bytes.byteLength);

  if (!bytes.byteLength) throw new Error(messages.empty ?? "This PDF is empty.");

  if (!new TextDecoder().decode(bytes.subarray(0, 1024)).includes("%PDF-")) {
    throw new Error(messages.invalid ?? "Choose a valid PDF.");
  }
}

export function runPdfWorker<TReq, TRes extends { error?: string }>(
  createWorker: () => Worker,
  payload: TReq,
  signal: AbortSignal,
  errors: { timeout: string; failed: string; messageError: string },
): Promise<TRes> {
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    const worker = createWorker();

    const finish = (error?: Error, output?: TRes) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      worker.terminate();

      if (error) reject(error);
      else resolve(output!);
    };

    const abort = () => finish(signal.reason instanceof Error ? signal.reason : new Error("Cancelled."));
    const timer = setTimeout(() => finish(new Error(errors.timeout)), 60_000);
    worker.onmessage = ({ data }: MessageEvent<TRes>) => finish(data.error ? new Error(data.error) : undefined, data);
    worker.onerror = () => finish(new Error(errors.failed));
    worker.onmessageerror = () => finish(new Error(errors.messageError));
    signal.addEventListener("abort", abort, { once: true });

    try {
      worker.postMessage(payload);
    } catch (error) {
      finish(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

export async function readPdfBlob(blob: Blob, signal: AbortSignal, limit = MAX_PDF_BYTES): Promise<Uint8Array> {
  checkPdfSize(blob.size, limit);
  signal.throwIfAborted();

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    const abort = () => reader.abort();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(new Error("The file may have been moved or deleted."));
    reader.onabort = () => reject(signal.reason);
    reader.onloadend = () => signal.removeEventListener("abort", abort);
    signal.addEventListener("abort", abort, { once: true });
    reader.readAsArrayBuffer(blob);
  });
}

export async function readPdfResponse(response: Response, signal: AbortSignal, limit = MAX_PDF_BYTES, stallMs?: number) {
  const reader = response.body?.getReader();
  const cancel = () => { void reader?.cancel().catch(() => {}); };

  signal.addEventListener("abort", cancel, { once: true });
  // With stallMs, a transfer that goes quiet for that long ends. It limits each pause, not the whole file,
  // so a large PDF on a slow connection still arrives.
  let stalled = false;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;

  const alive = () => {
    if (!stallMs) return;
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => { stalled = true; cancel(); }, stallMs);
  };

  try {
    signal.throwIfAborted();

    if (!response.ok) throw new Error(`The server responded with ${response.status}.`);
    checkPdfSize(Number(response.headers.get("content-length")), limit);

    if (!reader) throw new Error("The server sent an empty response.");
    // Content-Length may be missing or describe compressed data. Grow on actual bytes, keeping
    // one buffer so even a response split into tiny chunks has a bounded allocation.
    let data = new Uint8Array(0);
    let size = 0;
    let checkedHeader = false;
    alive();

    for (;;) {
      const { value, done } = await reader.read();

      if (stalled) throw new Error("The download timed out.");
      signal.throwIfAborted();
      alive();
      const nextSize = size + (value?.byteLength ?? 0);
      checkPdfSize(nextSize, limit);

      if (nextSize > data.length) {
        const grown = new Uint8Array(Math.min(limit, Math.max(nextSize, 1024, data.length * 2)));
        grown.set(data);
        data = grown;
      }

      if (value) data.set(value, size);
      size = nextSize;

      if (!checkedHeader && (size >= 1024 || done)) {
        if (!new TextDecoder().decode(data.subarray(0, Math.min(1024, size))).includes("%PDF-")) {
          throw new Error("That link isn't a PDF.");
        }

        checkedHeader = true;
      }

      if (done) return data.subarray(0, size);
    }
  } catch (error) {
    cancel();
    throw error;
  } finally {
    clearTimeout(stallTimer);
    signal.removeEventListener("abort", cancel);
    reader?.releaseLock();
  }
}

/** Downloads a PDF from a web URL, using desktop IPC when available or cross-origin fetch in browser edition. */
export async function fetchPdfFromUrl(
  url: string,
  signal: AbortSignal,
): Promise<{ name: string; data: Uint8Array } | null> {
  const host = new URL(url).hostname;

  if (window.folioDesktop) {
    // Closing the tab or opening something else stops the download in the desktop shell too,
    // which otherwise keeps every other link waiting until it gives up.
    const desktop = window.folioDesktop;
    const request = crypto.randomUUID();
    const stop = () => { void desktop.cancelFetchPdf(request).catch(() => {}); };

    signal.addEventListener("abort", stop, { once: true });

    try {
      return await desktop.fetchPdf(url, request);
    } finally {
      signal.removeEventListener("abort", stop);
    }
  }

  // The browser edition can only read links whose server allows cross-origin requests.
  // A minute to answer, and a minute for any pause after that: not a limit on the whole download.
  const slow = new AbortController();
  const answering = window.setTimeout(() => slow.abort(), 60_000);

  const res = await fetch(url, { signal: AbortSignal.any([signal, slow.signal]) }).catch(() => {
    throw new Error(`Couldn't download from ${host}. The site may not allow it.`);
  }).finally(() => window.clearTimeout(answering));

  const data = await readPdfResponse(res, signal, undefined, 60_000);
  const rawName = new URL(res.url || url).pathname.split("/").filter(Boolean).pop() || host;
  let name = rawName;

  try {
    name = decodeURIComponent(rawName);
  } catch {}

  return { name: /\.pdf$/i.test(name) ? name : name + ".pdf", data };
}
