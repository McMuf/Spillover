import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Simple or Lab: two views of the same page. Simple is the default. The choice is remembered in this
 * browser, and "?view=lab" in a link opens Lab for whoever follows it.
 */
const KEY = "spillover-view";

export function prefersLab(): boolean {
  try {
    return window.localStorage.getItem(KEY) === "lab";
  } catch {
    return false; // storage is blocked: every page starts in Simple
  }
}

export function preferLab(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? "lab" : "simple");
  } catch {
    // Not remembered; a page's address can still carry the choice.
  }
}

export function useView(): { lab: boolean; setLab: (on: boolean) => void } {
  const [params, setParams] = useSearchParams();
  const asked = params.get("view");
  const lab = asked === null ? prefersLab() : asked === "lab";
  const setLab = useCallback(
    (on: boolean) => {
      preferLab(on);
      setParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (on) next.set("view", "lab");
          else next.delete("view");
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [setParams],
  );
  return { lab, setLab };
}
