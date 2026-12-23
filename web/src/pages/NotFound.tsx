import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <div>
      <h1 className="display text-[42px]">Page not found</h1>
      <p className="mt-2 text-muted">
        That page does not exist. <Link className="underline" to="/">Go to the home page</Link>.
      </p>
    </div>
  );
}
