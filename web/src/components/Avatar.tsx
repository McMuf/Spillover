import { useState } from "react";
import type { Person } from "../lib/accountClient";
import { Icon } from "./Icon";

/** The signed-in person's own picture, or a plain outline when there is none or it does not load. */
export function Avatar({ person, size }: { person: Person | null; size: number }) {
  const [failed, setFailed] = useState<string | null>(null);
  const src = person?.picture;
  return (
    <span className="grid shrink-0 place-items-center overflow-hidden rounded-full bg-surface-alt text-fg" style={{ width: size, height: size }}>
      {src && src !== failed ? (
        <img src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" decoding="async" onError={() => setFailed(src)} className="h-full w-full object-cover" />
      ) : (
        <Icon name="person" size={Math.round(size * 0.55)} />
      )}
    </span>
  );
}
