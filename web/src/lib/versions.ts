import { useEffect, useState } from "react";

/**
 * How many different questions someone checked against history in this visit. The number is saved with
 * whatever they put forward, because the more versions a person tries, the easier it is to find one that
 * fits the past by luck.
 */
const KEY = "spillover-versions";

function seen(): string[] {
  try {
    const x: unknown = JSON.parse(window.sessionStorage.getItem(KEY) ?? "[]");
    return Array.isArray(x) ? x.filter((c) => typeof c === "string") : [];
  } catch {
    return [];
  }
}

/** `code` is the question on screen now, or null when there is no answer to show for it. */
export function useVersions(code: string | null): number {
  const [codes, setCodes] = useState(seen);
  useEffect(() => {
    if (!code) return;
    setCodes((c) => {
      if (c.includes(code)) return c;
      const next = [...c, code].slice(0, 999);
      try {
        window.sessionStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Counted until the page is closed.
      }
      return next;
    });
  }, [code]);
  return codes.length;
}

export const versionsText = (n: number) => (n === 1 ? "This is the first version you have looked at." : `You have looked at ${n} versions.`);
