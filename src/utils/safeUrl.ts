/** Allow only http(s) links, and never ones that embed credentials. */
export function safeHttpUrl(raw?: string | null): string | undefined {
  if (!raw) return undefined;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    if (url.username || url.password) return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email.trim())}`;
}
