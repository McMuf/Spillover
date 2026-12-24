/** The hunch reader's address: "" when none is set, null when it cannot be right. Read while the site is built. */
export function hunchServer(raw: string | undefined): string | null {
  const url = (raw ?? "").trim().replace(/\/+$/, "");
  if (!url) return "";
  return /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(url) ? url : null;
}
