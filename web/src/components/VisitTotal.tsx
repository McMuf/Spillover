/** "Site visits: 1,234", written into the page when the site is built. Nothing when the total is not known. */
export function VisitTotal({ total = __VISITS__ }: { total?: string | null }) {
  if (total === null) return null;
  return (
    <p className="text-base text-on-backdrop">
      <strong>
        Site visits: <span className="tabular-nums">{total}</span>
      </strong>
      <span className="text-xs text-on-backdrop/75"> since December 23, 2026</span>
    </p>
  );
}
