import { Banner } from "../components/Banner";
import { Link } from "react-router-dom";
import type { ReactNode } from "react";
import { useAccount } from "../lib/account";
import { COUNTER } from "../lib/count";
import { canSuggest } from "../lib/hunchClient";
import { PROVIDER_NAME } from "../lib/picksConfig";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="display text-[28px] leading-tight">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-muted">{children}</div>
    </section>
  );
}
const A = "underline hover:text-fg";

/** Short and plain. Says only what is true of the site as it is set up now. */
export default function PrivacyPage() {
  const { phase, providers } = useAccount();
  const names = providers.map((p) => PROVIDER_NAME[p]).join(" or ");
  return (
    <>
      <Banner title="Privacy" art="privacy">
        <p className="mt-4 text-lg leading-relaxed">No ads, no tracking, and nothing is sold or shared for marketing. You can read everything here without an account.</p>
      </Banner>

      <Part title="When you read the site">
        <p>
          The site is hosted by GitHub, which sees your IP address, as any web host does. {COUNTER && "Visits are counted by GoatCounter without cookies. It is told which page was opened and sees your IP address and browser, but no name. "}
          Your browser remembers small things for you, such as whether you prefer the Lab view. You can change those on{" "}
          <Link to="/you" className={A}>
            your account page
          </Link>
          , signed in or not.
        </p>
        <p>
          Pictures next to headlines load from the news outlets, and live headlines from the GDELT Project, so those sites see your IP address on the pages that show them. Comments run on GitHub through giscus, under GitHub&apos;s own rules.
        </p>
      </Part>

      <Part title="When you test a hunch">
        {__HUNCH__ ? (
          <>
            <p>
              What you type is sent to our small server at Cloudflare, where an AI sorts it into a kind of news, a market and a direction. We do not keep your words. For 30 days we keep those labels with a one-way code made from the words, so the same hunch is not read twice. Cloudflare sees your IP address, which is also used to stop anyone sending too many.
            </p>
            <p>Please leave out anything private all the same. If the server is off, your words are read in your own browser and go nowhere.</p>
          </>
        ) : (
          <p>What you type is read in your own browser and is not sent anywhere.</p>
        )}
        {canSuggest() && (
          <p>
            If you press &ldquo;Suggest this&rdquo; or &ldquo;Ask for this&rdquo;, we save the choices shown, how many versions you looked at, the time, and your own wording of what would prove you wrong if you changed it. We do not save who you are or what you typed at the top. It is stored by Supabase, which sees your IP address.
          </p>
        )}
      </Part>

      {phase !== "off" && (
        <>
          <Part title="When you sign in">
            <p>You only need to sign in to take a side of a claim. We then keep:</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>what {names} sends us: your email, name and picture address. The email is how we know it is you next time. The name and picture are only shown to you, on your own account page</li>
              <li>which side of which claim you took, and when you started and stopped</li>
              <li>when you signed in, and the IP address and browser you used, which the sign-in service keeps for security</li>
            </ul>
            <p>It is stored by Supabase, a database company, whose servers may be in another country. Other visitors cannot see your picks, and we never show them your name or email. The person who runs this project can open the database to keep it working.</p>
            <p>Your picture loads from {names}, which sees your IP address when it does.</p>
            <p>Please do not sign in if you are under 16.</p>
          </Part>

          <Part title="What becomes public">
            <p>Only totals: how many people took each side, once at least five have, and how many picks were made each day.</p>
            <p>
              Each day we also publish one fingerprint of that day&apos;s picks: a code that would no longer match if a pick were changed later. Nobody can read a pick or a person out of it.
            </p>
          </Part>

          <Part title="Your comments">
            <p>
              Comments and questions are posted on GitHub under your GitHub name, where anyone can read them. This site keeps a public copy of the start of the newest ones, so your account page can list yours. Delete one on GitHub and it leaves here with the next update, usually within about an hour.
            </p>
          </Part>

          <Part title="Seeing and deleting it">
            <p>
              <Link to="/you" className={A}>
                Your account
              </Link>{" "}
              has a button to download everything and one to delete your account. Deleting is immediate. Private backup copies are gone within 30 days.
            </p>
          </Part>
        </>
      )}

      <Part title="Questions">
        <p>
          Spillover is a free open-source project. To ask something privately, use{" "}
          <a className={A} href="https://github.com/McMuf/Spillover/security/advisories/new" rel="noopener noreferrer" target="_blank">
            a private report on GitHub
          </a>
          . If this page changes, the{" "}
          <a className={A} href="https://github.com/McMuf/Spillover/commits/main/web/src/pages/Privacy.tsx" rel="noopener noreferrer" target="_blank">
            full history
          </a>{" "}
          is public.
        </p>
      </Part>
    </>
  );
}
