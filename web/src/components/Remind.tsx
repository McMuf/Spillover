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
      className="btn inline-flex items-center gap-1.5 bg-surface-alt px-4 py-2 text-sm font-medium hover:bg-line"
    >
      <Icon name="calendar" size={14} />
      Remind me<span className="sr-only"> before the next {reportName(report).one} (calendar file)</span>
    </a>
  );
}
