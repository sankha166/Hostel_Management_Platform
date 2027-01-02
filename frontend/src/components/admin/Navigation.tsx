import { Fragment } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import { adminStatsQuery } from "@/lib/dashboardQueries";
import { activeSection, adminLink, sections, type Section } from "@/lib/admin";
import { cn } from "@/lib/utils";

function Group({ title }: { title: string }) {
  return (
    <p className="rn-side-label px-3 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-[.14em] text-[#98b5d5]">
      {title}
    </p>
  );
}
export function AdminNavigation({ onNavigate }: { onNavigate?: () => void }) {
  const { pathname, search } = useLocation();
  const here = pathname.replace(/\/$/, "") === "/admin";
  const tab = activeSection(new URLSearchParams(search).get("tab"));
  const { data } = useQuery({ ...adminStatsQuery, enabled: here, refetchInterval: 60000 });
  return (
    <>
      {(Object.keys(sections) as Section[]).map((id) => {
        const { icon: Icon, name } = sections[id];
        const active = here && id === tab;
        const count =
          id === "verifications" ? data?.kyc_pending : id === "properties" ? data?.properties_pending : 0;
        return (
          <Fragment key={id}>
            {id === "overview" && <Group title="Workspace" />}
            {id === "verifications" && <Group title="Management" />}
            {id === "theme" && <Group title="Preferences" />}
            <Link
              to={adminLink(id)}
              onClick={onNavigate}
              data-testid={"admin-tab-" + id}
              aria-label={name}
              title={name}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors",
                active
                  ? "bg-[#196bc8] text-white shadow-sm"
                  : "text-[#c8daee] hover:bg-white/10 hover:text-white",
              )}
            >
              <Icon size={17} className="shrink-0" />
              <span className="rn-side-label truncate">{name}</span>
              {!!count && (
                <span
                  className="rn-side-label ml-auto rounded-md bg-white/15 px-1.5 text-xs leading-5 text-white"
                  title="Awaiting review"
                >
                  {count}
                </span>
              )}
            </Link>
          </Fragment>
        );
      })}
      <Group title="Quick links" />
    </>
  );
}
