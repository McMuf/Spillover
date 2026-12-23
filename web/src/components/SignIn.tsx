import { useState } from "react";
import { Link } from "react-router-dom";
import { useAccount, type Wanted } from "../lib/account";
import { PROVIDER_NAME, type Provider } from "../lib/picksConfig";

/** The sign-in buttons, and what is kept, said before anyone presses one. */
export function SignIn({ wanted = null }: { wanted?: Wanted | null }) {
  const { providers, signIn } = useAccount();
  const [going, setGoing] = useState(false);
  const [failed, setFailed] = useState(false);
  const go = async (p: Provider) => {
    setGoing(true);
    setFailed(false);
    try {
      await signIn(p, wanted);
    } catch {
      setFailed(true);
      setGoing(false);
    }
  };
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {providers.map((p) => (
          <button key={p} type="button" disabled={going} onClick={() => void go(p)} className="btn inline-flex items-center bg-pop px-4 py-2 text-sm font-medium text-on-pop hover:brightness-110 disabled:opacity-60">
            Continue with {PROVIDER_NAME[p]}
          </button>
        ))}
      </div>
      <p className="mt-3 max-w-xl text-[13px] leading-relaxed text-muted">
        We keep your sign-in details, the sides you take and when. Other visitors never see them, and you can delete it all at any time.{" "}
        <Link to="/privacy" className="underline hover:text-fg">
          Privacy
        </Link>
      </p>
      <p role="status" className="text-[13px] text-muted">
        {failed && "Sign-in is unavailable right now. The rest of the site still works."}
      </p>
    </div>
  );
}
