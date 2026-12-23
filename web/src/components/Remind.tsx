import { asset } from "../lib/site";
import { reminderPath } from "../lib/remind";
import { reportName } from "../lib/lookup";
import { Icon } from "./Icon";

/** Adds the next report to the reader's own calendar. No account, no email. */
export function Remind({ report }: { report: string }) {
  return (
    <a
      href={asset(reminderPath(report))}
      download={`spillover-${report}.ics`}
      className="btn inline-flex items-center gap-1.5 border border-line px-3.5 py-1.5 text-sm font-semibold hover:bg-surface"
    >
      <Icon name="calendar" size={14} />
      Remind me<span className="sr-only"> before the next {reportName(report).one} (calendar file)</span>
    </a>
  );
}
