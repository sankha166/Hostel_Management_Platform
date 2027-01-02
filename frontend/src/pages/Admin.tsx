import { lazy, Suspense, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, Palette } from "lucide-react";
import { Loading } from "@/components/Loading";
import { Heading } from "@/components/admin/Shared";
import { activeSection } from "@/lib/admin";
import { useTheme } from "@/lib/theme";
import "./admin.css";

const Overview = lazy(() => import("@/components/admin/Overview").then((m) => ({ default: m.Overview })));
const Analytics = lazy(() => import("@/components/admin/Analytics").then((m) => ({ default: m.Analytics })));
const Records = lazy(() => import("@/components/admin/Records"));

function Appearance() {
  const { theme, setTheme } = useTheme();
  return (
    <>
      <Heading
        title="Appearance"
        description="Choose a colour palette for this browser. Other devices are unaffected."
      />
      <div className="grid gap-4 sm:grid-cols-2">
        {(["blue", "violet"] as const).map((id) => {
          const blue = id === "blue";
          const colors = blue
            ? ["#102b55", "#1765e8", "#ff8a24", "#e4efff"]
            : ["#361961", "#7c3aed", "#b59bec", "#f2eaff"];
          return (
            <button
              className="ad-panel ad-inset text-left"
              key={id}
              data-testid={"theme-option-" + id}
              onClick={() => setTheme(id)}
              aria-pressed={theme === id}
            >
              <span className="flex mb-5 p-3 rounded-lg h-36 gap-3" style={{ background: colors[3] }}>
                <span className="rounded-md w-1/4 p-2" style={{ background: colors[0] }}>
                  <Palette className="text-white" size={18} />
                  <span className="block h-3 mt-3 rounded" style={{ background: colors[1] }} />
                </span>
                <span className="grid flex-1 grid-cols-3 gap-2" aria-hidden="true">
                  {colors.slice(0, 3).map((c) => (
                    <span key={c} className="rounded-md bg-white border-t-4" style={{ borderTopColor: c }} />
                  ))}
                  <span className="col-span-3 flex items-end gap-2 px-3 rounded-md bg-white">
                    {[25, 40, 75, 45, 80, 60, 90].map((h, i) => (
                      <span
                        key={i}
                        className="flex-1 rounded-t"
                        style={{ height: h + "%", background: colors[i === 4 ? 2 : 1] }}
                      />
                    ))}
                  </span>
                </span>
              </span>
              <span className="ad-row font-semibold">
                {blue ? "Nexus blue" : "Classic violet"}
                {theme === id && (
                  <span className="ad-link">
                    <Check size={16} />
                    Selected
                  </span>
                )}
              </span>
              <span className="ad-muted">
                {blue ? "Navy, bright blue and warm orange" : "Deep violet and lavender"}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export function AdminHome() {
  const [params] = useSearchParams();
  const tab = activeSection(params.get("tab"));
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  return (
    <div className="rn-admin">
      <Suspense fallback={<Loading layout="ledger" label="Opening workspace" />}>
        {tab === "overview" ? (
          <Overview />
        ) : tab === "analytics" ? (
          <Analytics />
        ) : tab === "theme" ? (
          <Appearance />
        ) : (
          <Records key={tab} tab={tab} />
        )}
      </Suspense>
    </div>
  );
}
