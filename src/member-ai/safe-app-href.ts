/** In-app path only. */
export function safeAppHref(href: string | undefined | null): string | undefined {
  if (!href) return undefined;
  const t = href.trim();
  if (!t.startsWith('/') || t.startsWith('//')) return undefined;
  if (t.includes('://') || t.includes('\\')) return undefined;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)) return undefined;
  return t;
}
