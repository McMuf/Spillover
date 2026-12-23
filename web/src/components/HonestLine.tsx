/** Under every result: what the numbers show, and what they do not. */
export function HonestLine({ className = "", children }: { className?: string; children?: string }) {
  return (
    <p className={`text-sm text-muted ${className}`}>
      This shows what happened around the news, not that the news caused it.{children && ` ${children}`}
    </p>
  );
}
