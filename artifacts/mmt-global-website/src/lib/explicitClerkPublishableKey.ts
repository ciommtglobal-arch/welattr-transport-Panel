/** Decode only the explicit key; never construct one from window.location. */
export function explicitClerkPublishableKey(value: unknown, production: boolean): string {
  if (typeof value !== "string" || value.length > 512) return "";
  const match = /^(pk_(?:live|test)_)([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || (production && match[1] !== "pk_live_")) return "";
  try {
    const decoded = atob(match[2]);
    const canonical = btoa(decoded);
    if (match[2] !== canonical && match[2] !== canonical.replace(/=+$/, "")) return "";
    if (!decoded.endsWith("$")) return "";
    const host = decoded.slice(0, -1);
    if (host.length > 253 || host.endsWith(".localhost") ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)) return "";
    return value;
  } catch { return ""; }
}
