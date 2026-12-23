import type { Ref } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Icon } from "./Icon";

/** Search the claims. On Browse it narrows what the filters already show; elsewhere it opens Browse. */
export function SearchField({ inputRef }: { inputRef?: Ref<HTMLInputElement> }) {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const here = pathname === "/browse";
  return (
    <label className="relative block w-full">
      <span className="sr-only">Search claims</span>
      <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted">
        <Icon name="search" size={16} />
      </span>
      <input
        ref={inputRef}
        type="search"
        value={here ? (params.get("q") ?? "") : ""}
        onChange={(e) => {
          const q = e.target.value;
          const next = new URLSearchParams(here ? window.location.search : undefined);
          if (q) next.set("q", q);
          else next.delete("q");
          void navigate({ pathname: "/browse", search: next.toString() }, { replace: here });
        }}
        placeholder="Search claims"
        className="w-full !rounded-full bg-surface py-2 pl-10 pr-4 text-sm text-fg placeholder:text-muted"
      />
    </label>
  );
}
