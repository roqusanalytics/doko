const crypto = require('node:crypto');

function createCloseCoordinator({
  getWindow,
  send,
  confirmCrashedClose,
  notifySaveFailed,
  onApproved,
  timeoutMs = 15000,
}) {
  let closeRequest = null;
  let closeApproved = false;
  let closeAction = 'close';

  async function requestClose(action) {
    const target = getWindow();

    if (!target || target.isDestroyed()) {
      if (action === 'quit') onApproved('quit', null);

      return;
    }

    if (closeRequest) {
      if (action === 'update' || (action === 'quit' && closeAction === 'close')) closeAction = action;

      return;
    }

    closeAction = action;

    const result = await new Promise((resolve) => {
      const id = crypto.randomUUID();
      const timer = setTimeout(() => finish('timeout'), timeoutMs);
      let finished = false;

      const finish = (outcome) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        closeRequest = null;
        resolve(outcome);
      };

      closeRequest = { id, target, finish };

      if (target.webContents.isCrashed()) {
        void confirmCrashedClose(target).then(
          (proceed) => finish(proceed ? 'ready' : 'cancelled'),
          () => finish('error'),
        );
      } else {
        try {
          send(target, 'folio:prepare-close', id);
        } catch {
          finish('error');
        }
      }
    });

    if (target.isDestroyed()) return;

    if (result !== 'ready') {
      send(target, 'folio:close-cancelled');

      if (result !== 'cancelled') void notifySaveFailed(target, result);

      return;
    }

    closeApproved = true;

    try {
      onApproved(closeAction, target);
    } catch {
      closeApproved = false;
      send(target, 'folio:close-cancelled');
    }
  }

  return {
    requestClose,
    resolvePrepared(id, result) {
      if (id !== closeRequest?.id || !['ready', 'cancelled', 'error'].includes(result)) return false;
      closeRequest.finish(result);

      return true;
    },
    handleRendererGone() {
      closeApproved = false;
      closeRequest?.finish('error');
    },
    handleWindowClosed() {
      closeApproved = false;
      closeRequest?.finish('cancelled');
    },
    abortUpdateClose() {
      if (closeAction !== 'update') return false;
      closeApproved = false;
      const target = getWindow();

      if (target && !target.isDestroyed()) send(target, 'folio:close-cancelled');

      return true;
    },
    isApproved: () => closeApproved,
  };
}

module.exports = { createCloseCoordinator };
