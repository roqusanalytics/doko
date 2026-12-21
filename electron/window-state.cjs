const fs = require('node:fs');

function createWindowState({ statePath, getDisplayWorkArea, fsModule = fs, debounceMs = 300 }) {
  function load() {
    try {
      const saved = JSON.parse(fsModule.readFileSync(statePath, 'utf8'));
      const bounds = saved?.bounds;

      if (bounds && [bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) && bounds.width >= 600 && bounds.height >= 400) {
        const area = getDisplayWorkArea(bounds);
        const width = Math.min(bounds.width, area.width);
        const height = Math.min(bounds.height, area.height);

        return {
          bounds: {
            width,
            height,
            x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
            y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
          },
          maximized: saved.maximized === true,
        };
      }
    } catch {}

    return null;
  }

  function attach(win) {
    let timer;

    const saveNow = () => {
      if (win.isDestroyed() || win.isMinimized() || win.isFullScreen()) return;

      try {
        fsModule.writeFileSync(statePath, JSON.stringify({ bounds: win.getNormalBounds(), maximized: win.isMaximized() }));
      } catch {}
    };

    const scheduleSave = () => {
      clearTimeout(timer);
      timer = setTimeout(saveNow, debounceMs);
    };

    win.on('resize', scheduleSave);
    win.on('move', scheduleSave);

    return {
      saveNow,
      dispose: () => clearTimeout(timer),
    };
  }

  return { load, attach };
}

module.exports = { createWindowState };
