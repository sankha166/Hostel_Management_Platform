import { Link, useLocation, type LinkProps } from "react-router-dom";

type AuthModalLinkProps = Omit<LinkProps, "state">;

export function AuthModalLink({ ...props }: AuthModalLinkProps) {
  const location = useLocation();
  const state = location.state as { backgroundLocation?: typeof location } | null;
  const isAuthRoute = location.pathname === "/login" || location.pathname === "/register";
  const backgroundLocation = isAuthRoute
    ? state?.backgroundLocation ?? { pathname: "/", search: "", hash: "" }
    : location;

  return <Link {...props} state={{ backgroundLocation }} />;
}
