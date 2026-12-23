import { Link } from "react-router-dom";
import { isOwnDiscussion, type Question } from "../lib/community";
import { Icon } from "./Icon";
import { Identicon } from "./Identicon";

function ago(iso: string, now = Date.now()): string {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const mins = Math.round((now - t) / 60000);
  if (mins >= 0 && mins < 60) return `${Math.max(1, mins)}m ago`;
  if (mins >= 0 && mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const ACTION = "btn inline-flex shrink-0 items-center gap-1 border border-line px-3 py-1 text-[13px] font-semibold hover:bg-surface-alt";

/** One question from this project's GitHub Discussions. People's text is shown as text, never as HTML. */
export function QuestionRow({ q }: { q: Question }) {
  if (!isOwnDiscussion(q.url)) return null;
  return (
    <li className="flex gap-3 border-b border-line py-5">
      {q.author && (
        <div className="w-10 shrink-0">
          <Identicon handle={q.author} size={40} />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="min-w-0 truncate text-[15px]">
            <span className="font-bold">{q.author ?? "Someone"}</span> <span className="text-sm text-muted">{ago(q.created_at)}</span>
          </p>
          <span className="shrink-0 bg-surface-alt px-2.5 py-0.5 text-xs font-medium text-muted">{q.answered ? "Answered" : "Question"}</span>
        </div>
        <a href={q.url} target="_blank" rel="noopener noreferrer" className="mt-1 block text-[16px] font-semibold leading-snug hover:underline">
          {q.title}
        </a>
        {q.excerpt && <p className="mt-1 line-clamp-2 text-[15px] leading-relaxed text-muted">{q.excerpt}</p>}
        <div className="no-scrollbar -mr-4 mt-3 flex gap-2 overflow-x-auto pr-4">
          <a href={q.url} target="_blank" rel="noopener noreferrer" className={ACTION}>
            <Icon name="message" size={14} />
            {q.comments ? `${q.comments} repl${q.comments === 1 ? "y" : "ies"}` : "Answer"}
          </a>
          <Link to={`/submit?statement=${encodeURIComponent(q.title)}`} className={ACTION}>
            <Icon name="pen" size={14} />
            Shape into a claim
          </Link>
        </div>
      </div>
    </li>
  );
}
