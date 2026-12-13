/**
 * Theme context — admin can switch between Violet (default) and Blue themes.
 * The choice is persisted in localStorage and applied as CSS custom properties
 * on <html> so every component that uses var(--color-brand-*) reflects it.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type AppTheme = "violet" | "blue";

type ThemeCtx = { theme: AppTheme; setTheme: (t: AppTheme) => void };
const Ctx = createContext<ThemeCtx>({ theme: "violet", setTheme: () => {} });

// ─── CSS tokens for each theme ───────────────────────────────────────────────
const TOKENS: Record<AppTheme, Record<string, string>> = {
  violet: {
    "--color-brand":        "#7C3AED",
    "--color-brand-deep":   "#6D28D9",
    "--color-brand-night":  "#4C1D95",
    "--color-brand-bg":     "#F4F0FA",
    "--color-brand-bg2":    "#EDE9FE",
    "--color-brand-bg3":    "#F5F3FF",
    "--color-brand-line":   "#E9E3F5",
    "--color-brand-ink":    "#1E1235",
    "--color-brand-ink2":   "#6B5E82",
    "--color-brand-navy":   "#180E2B",
    // gradient used by hero / sidebar
    "--grad-start":         "#7C3AED",
    "--grad-mid":           "#6D28D9",
    "--grad-end":           "#4C1D95",
    // auth left panel gradient
    "--auth-grad-top":      "#EDE4FF",
    "--auth-grad-bot":      "#D9C8FF",
    // ring / border
    "--ring": "#7C3AED",
    "--border": "#E9E3F5",
  },
  blue: {
    "--color-brand":        "#1765E8",
    "--color-brand-deep":   "#1252C0",
    "--color-brand-night":  "#102B55",
    "--color-brand-bg":     "#F0F4FF",
    "--color-brand-bg2":    "#DBEAFE",
    "--color-brand-bg3":    "#EFF6FF",
    "--color-brand-line":   "#BFDBFE",
    "--color-brand-ink":    "#0D1B2E",
    "--color-brand-ink2":   "#3B5278",
    "--color-brand-navy":   "#102B55",
    "--grad-start":         "#1765E8",
    "--grad-mid":           "#1252C0",
    "--grad-end":           "#102B55",
    "--auth-grad-top":      "#DBEAFE",
    "--auth-grad-bot":      "#BFDBFE",
    "--ring": "#1765E8",
    "--border": "#BFDBFE",
  },
};

function applyTheme(t: AppTheme) {
  const root = document.documentElement;
  for (const [k, v] of Object.entries(TOKENS[t])) {
    root.style.setProperty(k, v);
  }
  root.setAttribute("data-theme", t);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(
    () => (localStorage.getItem("rn_theme") as AppTheme | null) ?? "violet"
  );

  useEffect(() => { applyTheme(theme); }, [theme]);

  const setTheme = (t: AppTheme) => {
    setThemeState(t);
    localStorage.setItem("rn_theme", t);
    applyTheme(t);
  };

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
