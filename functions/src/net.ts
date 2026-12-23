// The caller's network address, for throttles and the one-day visitor hash (never stored as such).
// The functions framework trusts proxies, so Express's req.ip is the FIRST X-Forwarded-For entry, which the
// caller can write itself. Google's front end appends the address it actually saw, so the LAST entry is the
// one a caller cannot forge. If the platform ever adds its own hop after it, throttles get stricter, not weaker.
export function clientIp(raw: { headers?: Record<string, string | string[] | undefined>; ip?: string } | undefined): string {
  const h = raw?.headers?.['x-forwarded-for'];
  const list = (Array.isArray(h) ? h.join(',') : h ?? '').split(',').map(s => s.trim()).filter(Boolean);
  return list[list.length - 1] ?? raw?.ip ?? 'unknown';
}
