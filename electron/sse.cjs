/**
 * Reads a Server-Sent Events stream, invoking `onData(payload)` for each blank-line delimited
 * event block. Returning `true` from `onData` stops reading early.
 */
async function readSse(body, onData, { maxBytes = 2_000_000, wait = (p) => p, onOversize } = {}) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const dispatch = (block) => {
    const data = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trim())
      .join('\n');

    if (!data) return false;

    return onData(data) === true;
  };

  try {
    for (;;) {
      const { value, done } = await wait(reader.read());
      buffer += decoder.decode(value, { stream: !done });
      let split;

      while ((split = /\r?\n\r?\n/.exec(buffer))) {
        const block = buffer.slice(0, split.index);
        buffer = buffer.slice(split.index + split[0].length);

        if (dispatch(block)) return;
      }

      if (buffer.length > maxBytes) {
        throw new Error(onOversize || 'The server sent an oversized response.');
      }

      if (done) break;
    }

    if (buffer.trim()) dispatch(buffer);
  } finally {
    void reader.cancel().catch(() => {});

    try {
      reader.releaseLock?.();
    } catch {}
  }
}

module.exports = { readSse };
