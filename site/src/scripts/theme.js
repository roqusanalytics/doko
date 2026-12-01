// Effective colour theme: the visitor's choice (html[data-theme], set by the nav button) wins over the system setting.
const system = matchMedia('(prefers-color-scheme: dark)');
export const isDark = () => (document.documentElement.dataset.theme || (system.matches ? 'dark' : 'light')) === 'dark';
export const onTheme = fn => { system.addEventListener('change', fn); addEventListener('themechange', fn); };

function applyTheme(theme) {
  const override = theme === 'dark' || theme === 'light';

  if (override) document.documentElement.dataset.theme = theme;
  else delete document.documentElement.dataset.theme;
  document.querySelector('meta[name="color-scheme"]').content = override ? theme : 'light dark';
  dispatchEvent(new Event('themechange'));
}

export function toggleTheme() {
  const next = isDark() ? 'light' : 'dark';
  const theme = next === (system.matches ? 'dark' : 'light') ? null : next;

  try {
    if (theme) localStorage.setItem('doko-theme', theme);
    else localStorage.removeItem('doko-theme');
  } catch {} // The current page can use the theme even when storage is disabled.

  applyTheme(theme);
}

addEventListener('storage', e => {
  if (e.key === 'doko-theme' || e.key === null) applyTheme(e.newValue);
});
