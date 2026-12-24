import { Banner } from "../components/Banner";
import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <Banner title="Page not found" art="questions">
      <p className="mt-4 text-[17px] text-muted">
        That page does not exist. <Link className="underline" to="/">Go to the home page</Link>.
      </p>
    </Banner>
  );
}
