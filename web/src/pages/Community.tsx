import { Banner } from "../components/Banner";
import { Link } from "react-router-dom";

const PAGES = [
  { to: "/questions", title: "Questions", body: "Ask something, or turn a question into a claim." },
  { to: "/scoreboard", title: "Scoreboard", body: "Every claim's graded results, including the ones that failed." },
  { to: "/people", title: "People", body: "Who wrote the claims, and their track records." },
  { to: "/label", title: "Label headlines", body: "Sort headlines by hand to check the labeler." },
  { to: "/architecture", title: "Architecture", body: "How the parts fit together." },
];

/** The pages for people who take part, in one place, reached from the footer. */
export default function CommunityPage() {
  return (
    <>
      <Banner title="Community" art="community">
        <p className="mt-4 text-[17px] text-muted">For people who want to write, check or challenge claims.</p>
      </Banner>
      <ul className="space-y-3">
        {PAGES.map((p) => (
          <li key={p.to}>
            <Link to={p.to} className="lift tap block p-5">
              <span className="block font-semibold">{p.title}</span>
              <span className="block text-sm text-muted">{p.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
