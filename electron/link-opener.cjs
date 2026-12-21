const DEFAULT_TRUSTED_URLS = new Set([
  'https://chatgpt.com/settings/usage',
  'https://claude.com/claude-code',
]);

// Shown in dialogs: long enough to see where a link goes, short enough that the dialog stays readable.
const shortUrl = (url) => (url.href.length > 300 ? url.href.slice(0, 300) + '…' : url.href);

function createLinkOpener({ confirm, openExternal, trustedUrls = DEFAULT_TRUSTED_URLS }) {
  let asking = false;

  // Links open in the browser (mailto: in the mail app), never in Doko, and only once the user has seen where they go:
  // a PDF decides both a link's address and its clickable area, which can be invisible and cover the whole page.
  async function open(rawUrl) {
    let url;

    try {
      url = new URL(rawUrl);
    } catch {
      return false;
    }

    if (url.protocol !== 'http:' && url.protocol !== 'https:' && url.protocol !== 'mailto:') return false;

    if (!trustedUrls.has(url.href)) {
      if (asking) return false; // one question at a time
      asking = true;
      const mail = url.protocol === 'mailto:';
      let approved = false;

      try {
        approved = await confirm({
          mail,
          host: url.host,
          detail: shortUrl(url),
        });
      } finally {
        asking = false;
      }

      if (!approved) return false;
    }

    await openExternal(url.href);

    return true;
  }

  return { open };
}

module.exports = { createLinkOpener, shortUrl };
