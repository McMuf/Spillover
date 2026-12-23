/** Where the site lives. `BASE_URL` is "/" locally and "/Spillover/" on GitHub Pages. */
export const BASE = import.meta.env.BASE_URL;

/** A file served with the site, such as "icons/x.png". */
export const asset = (path: string): string => `${BASE}${path.replace(/^\//, "")}`;

/** The full address of a page, for links people copy or share. */
export const pageUrl = (path: string): string => `${window.location.origin}${asset(path)}`;

/**
 * Links shared before the site had real addresses look like "/Spillover/#/claims/x". Returns the
 * address that replaced one, or null when the hash is not such a link.
 */
export function fromOldLink(hash: string): string | null {
  return hash.startsWith("#/") ? asset(hash.slice(2)) : null;
}
