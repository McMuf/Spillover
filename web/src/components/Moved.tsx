import { Navigate, useLocation } from "react-router-dom";

/** An address a page used to have. Sends the reader on, keeping whatever filters were in the link. */
export function Moved({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={{ pathname: to, search }} replace />;
}
