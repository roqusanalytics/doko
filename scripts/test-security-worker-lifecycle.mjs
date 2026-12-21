import assert from "node:assert/strict";
import { runPdfWorker } from "../src/pdfInput.ts";

let worker;
let expire;
let clears = 0;
let failSend = false;

class FakeWorker {
  constructor() {
    worker = this;
    this.terminated = 0;
  }

  terminate() {
    this.terminated++;
  }

  postMessage() {
    if (failSend) throw new Error("clone failure");
  }
}

const origSetTimeout = globalThis.setTimeout;
const origClearTimeout = globalThis.clearTimeout;

globalThis.setTimeout = (callback) => {
  expire = callback;

  return 1;
};

globalThis.clearTimeout = () => {
  clears++;
};

try {
  for (const kind of ["send", "message", "crash", "timeout", "abort", "success"]) {
    const controller = new AbortController();
    failSend = kind === "send";

    const pending = runPdfWorker(
      () => new FakeWorker(),
      { bytes: new Uint8Array([1]) },
      controller.signal,
      { timeout: "timeout", failed: "failed", messageError: "messageError" },
    );

    if (kind === "message") worker.onmessageerror({});

    if (kind === "crash") worker.onerror({});

    if (kind === "timeout") expire();

    if (kind === "abort") controller.abort();

    if (kind === "success") {
      worker.onmessage({ data: { bytes: new Uint8Array([2]) } });
      assert.deepEqual((await pending).bytes, new Uint8Array([2]));
    } else {
      await assert.rejects(pending);
    }

    assert.equal(worker.terminated, 1, kind);
    controller.abort();
    assert.equal(worker.terminated, 1, kind);
  }

  assert.equal(clears, 6);
  console.log("PASS PDF security worker: clone/message/native errors, timeout, abort and success dispose worker/listeners");
} finally {
  globalThis.setTimeout = origSetTimeout;
  globalThis.clearTimeout = origClearTimeout;
}
