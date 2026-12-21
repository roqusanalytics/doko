export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;

  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;

  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** Returns the http(s) URL in `text`, or null if it isn't a single web link. */
export function parseWebUrl(text: string | null | undefined): string | null {
  const value = (text ?? "").trim();

  if (!value || /\s/.test(value)) return null;

  try {
    const explicit = /^[a-z][a-z\d+.-]*:/i.test(value);
    const url = new URL(explicit ? value : "https://" + value);

    // Without a scheme, only accept text that looks like a domain ("example.com/a.pdf").
    return (url.protocol === "http:" || url.protocol === "https:") && (explicit || url.hostname.includes(".")) ? url.toString() : null;
  } catch {
    return null;
  }
}
