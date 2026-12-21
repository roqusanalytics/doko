import { useEffect, useRef } from "react";

export function useSaveShortcut(opts: {
  active: boolean;
  enabled: boolean;
  onSave(saveAs: boolean): void;
}) {
  const current = useRef(opts);
  current.current = opts;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const { active, enabled, onSave } = current.current;

      if (!active || !enabled) return;

      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault();
      event.stopPropagation();

      if (!event.repeat) onSave(event.shiftKey);
    };

    window.addEventListener("keydown", onKey, true);

    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
}

export function useSyncedTheme(onChange: (theme: "light" | "dark") => void) {
  const current = useRef(onChange);
  current.current = onChange;

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === "folio:theme" && (event.newValue === "light" || event.newValue === "dark")) {
        current.current(event.newValue);
      }
    };

    window.addEventListener("storage", onStorage);

    return () => window.removeEventListener("storage", onStorage);
  }, []);
}
