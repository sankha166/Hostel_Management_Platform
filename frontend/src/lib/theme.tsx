/**
 * Theme context — Residential Nexus uses a blue, white and orange brand palette.
 * Both legacy theme values resolve to the same blue tokens so older saved
 * preferences cannot reintroduce the previous violet styling.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AppTheme = "blue" | "violet";
type ThemeCtx = { theme: AppTheme; setTheme: (t: AppTheme) => void };
const Ctx = createContext<ThemeCtx>({ theme: "blue", setTheme: () => {} });

const BLUE_TOKENS: Record<string, string> = {
  "--color-brand": "#1765C0",
  "--color-brand-deep": "#1252A5",
  "--color-brand-night": "#102B55",
  "--color-brand-bg": "#F5F8FC",
  "--color-brand-bg2": "#EAF3FF",
  "--color-brand-bg3": "#F7FAFE",
  "--color-brand-line": "#DFE8F2",
  "--color-brand-ink": "#17375F",
  "--color-brand-ink2": "#667B93",
  "--color-brand-navy": "#102B55",
  "--grad-start": "#1765C0",
  "--grad-mid": "#1252A5",
  "--grad-end": "#102B55",
  "--auth-grad-top": "#EAF3FF",
  "--auth-grad-bot": "#D6E8FC",
  "--ring": "#1765C0",
  "--border": "#DFE8F2",
};
const BLUE_TOKENS: Record<string, string> = {
  "--color-brand": "#1765C0",
  "--color-brand-deep": "#1252A5",
  "--color-brand-night": "#102B55",
  "--color-brand-bg": "#F5F8FC",
  "--color-brand-bg2": "#EAF3FF",
  "--color-brand-bg3": "#F7FAFE",
  "--color-brand-line": "#DFE8F2",
  "--color-brand-ink": "#17375F",
  "--color-brand-ink2": "#667B93",
  "--color-brand-navy": "#102B55",
  "--grad-start": "#1765C0",
  "--grad-mid": "#1252A5",
  "--grad-end": "#102B55",
  "--auth-grad-top": "#EAF3FF",
  "--auth-grad-bot": "#D6E8FC",
  "--ring": "#1765C0",
  "--border": "#DFE8F2",
};

const TOKENS: Record<AppTheme, Record<string, string>> = {
  blue: BLUE_TOKENS,
  violet: BLUE_TOKENS,
};

function applyTheme(theme: AppTheme) {
  const root = document.documentElement;
  for (const [key, value] of Object.entries(TOKENS[theme])) root.style.setProperty(key, value);
  root.setAttribute("data-theme", "blue");
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>("blue");

  useEffect(() => {
    applyTheme("blue");
    localStorage.setItem("rn_theme", "blue");
  }, []);

  const setTheme = (_theme: AppTheme) => {
    setThemeState("blue");
    localStorage.setItem("rn_theme", "blue");
    applyTheme("blue");
  };

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
