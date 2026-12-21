const { withIsolatedSession } = require('./isolated-session.cjs');
const { safePdfName: defaultSafePdfName } = require('./filenames.cjs');

// The name a download gets: from Content-Disposition when the server sends one, else the URL's last segment.
function pdfNameFromResponse(url, disposition, safePdfName = defaultSafePdfName) {
  const match = /filename\*=(?:UTF-8'')?([^;]+)|filename="?([^";]+)"?/i.exec(disposition || '');
  let name = (match?.[1] || match?.[2] || '').trim();

  try {
    name = decodeURIComponent(name || url.pathname.split('/').filter(Boolean).pop() || '');
  } catch {}

  return safePdfName(name, url.hostname);
}

function createUrlImporter({
  resolveDestination,
  confirmLocalAddress,
  captureWebpage,
  session,
  net,
  guardSession,
  app,
  safePdfName = defaultSafePdfName,
  maxBytes,
}) {
  let importing = null;

  // Desktop PDF downloads use the same pinned network policy as webpage capture.
  // Resolves to { name, data } or { error } (error text is shown to the user as-is), or to { cancelled: true }
  // once `signal` aborts.
  async function downloadPdf(url, approvedLocal, signal) {
    return withIsolatedSession(session, 'folio-download', async (ses) => {
      const guard = await guardSession(ses, session.defaultSession, approvedLocal, app);

      if (signal.aborted) {
        guard.close();

        return { cancelled: true };
      }

      return new Promise((resolve) => {
        let done = false;
        const request = net.request({ url: url.toString(), redirect: 'manual', session: ses, cache: 'no-store' });

        const finish = (result) => {
          if (done) return;
          done = true;
          clearTimeout(timer);

          if (result.error || result.webpage) request.abort();
          resolve(result);
        };

        // The minute is for a silent connection, not for the whole file: a large PDF on a slow connection keeps
        // going for as long as data arrives.
        let timer;

        const alive = () => {
          clearTimeout(timer);

          if (!done) timer = setTimeout(() => finish({ error: 'The download timed out.' }), 60_000);
        };

        alive();
        request.on('redirect', alive);
        request.on('response', (response) => { alive(); response.on('data', alive); });
        signal.addEventListener('abort', () => { finish({ cancelled: true }); request.abort(); }, { once: true });
        let hops = 0;
        request.setHeader('Accept', 'application/pdf,*/*;q=0.8');
        // Track redirects ourselves: the final address usually carries the real file name.
        request.on('redirect', (_status, _method, redirectUrl) => {
          const next = new URL(redirectUrl, url);

          if (++hops > 10) return finish({ error: 'That link redirects too many times.' });

          if (next.protocol !== 'http:' && next.protocol !== 'https:') return finish({ error: "That link redirects somewhere Doko can't open." });
          url = next;
          request.followRedirect();
        });
        request.on('error', () => finish({
          error: guard.refusedLocal()
            ? "That link leads to a local network address, so Doko didn't follow it."
            : `Couldn't reach ${url.hostname}.`,
        }));
        request.on('response', (response) => {
          if (response.statusCode < 200 || response.statusCode >= 300) {
            return finish({ error: `The server responded with ${response.statusCode}${response.statusMessage ? ' ' + response.statusMessage : ''}.` });
          }

          const header = (key) => [].concat(response.headers[key] ?? [])[0];

          // A webpage: stop downloading and let the caller render it to PDF instead.
          if (/\b(text\/html|application\/xhtml\+xml)\b/i.test(header('content-type') ?? '')) {
            return finish({ webpage: url.toString() });
          }

          const tooBig = { error: 'That PDF is larger than 300 MB.' };

          if (Number(header('content-length')) > maxBytes) return finish(tooBig);
          const chunks = [];
          let size = 0;
          let verifiedHeader = false;

          const checkHeader = (head) => {
            if (head.subarray(0, 1024).indexOf('%PDF-') >= 0) return true;

            // Some servers don't label HTML; recognize it by its start.
            if (/^\s*(<!doctype html|<html|<head|<body)/i.test(head.subarray(0, 512).toString('latin1'))) {
              finish({ webpage: url.toString() });
            } else {
              finish({ error: "That link isn't a PDF or a webpage." });
            }

            return false;
          };

          response.on('data', (chunk) => {
            if (done) return;
            size += chunk.byteLength;

            if (size > maxBytes) return finish(tooBig);
            chunks.push(chunk);

            if (!verifiedHeader && size >= 1024) {
              verifiedHeader = true;
              checkHeader(Buffer.concat(chunks, 1024));
            }
          });
          response.on('error', () => finish({ error: 'The download was interrupted.' }));
          response.on('end', () => {
            if (done) return;
            const data = Buffer.concat(chunks);

            if (!verifiedHeader && !checkHeader(data)) return;
            finish({ name: pdfNameFromResponse(url, header('content-disposition'), safePdfName), data });
          });
        });
        request.end();
      }).finally(guard.close);
    });
  }

  return {
    async fetchUrl(rawUrl, id) {
      let url;

      try {
        url = new URL(typeof rawUrl === 'string' && rawUrl.length <= 8192 ? rawUrl.trim() : '');
      } catch {
        return { error: "That isn't a valid web address." };
      }

      if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Only http:// and https:// links can be opened.' };

      if (importing) return { error: 'Another link is still opening.' };
      const controller = new AbortController();
      const { signal } = controller;
      importing = { id: typeof id === 'string' ? id : '', controller };

      try {
        const destination = await resolveDestination(url, session.defaultSession);

        if (signal.aborted) return { cancelled: true };

        if (destination.local && !(await confirmLocalAddress(url, destination.addresses, signal))) return { cancelled: true };
        const approved = destination.local ? destination : null;
        const result = await downloadPdf(url, approved, signal);

        if (!result.webpage) return result;

        return await captureWebpage(result.webpage, approved?.origin === new URL(result.webpage).origin ? approved : null, signal);
      } catch {
        return signal.aborted ? { cancelled: true } : { error: `Couldn't open a verified connection to ${url.hostname}.` };
      } finally {
        importing = null;
      }
    },
    cancel(id) {
      if (importing?.id && importing.id === id) importing.controller.abort();

      return true;
    },
  };
}

module.exports = { createUrlImporter, pdfNameFromResponse };
