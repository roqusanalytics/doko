const crypto = require('node:crypto');

// Runs `fn` with an in-memory, locked-down Chromium session (no permissions, no downloads)
// and clears its storage once `fn` finishes.
async function withIsolatedSession(sessionModule, prefix, fn) {
  const ses = sessionModule.fromPartition(`${prefix}-${crypto.randomUUID()}`);
  ses.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', (event) => event.preventDefault());

  try {
    return await fn(ses);
  } finally {
    void ses.clearStorageData().catch(() => {});
  }
}

module.exports = { withIsolatedSession };
