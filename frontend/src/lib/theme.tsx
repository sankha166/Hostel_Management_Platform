/**
 * Saved Violet/Blue themes applied as CSS custom properties on <html>.
 */
import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from "react";

export type AppTheme = "violet" | "blue";

type ThemeCtx = {
  theme: AppTheme;
  setTheme: (t: AppTheme) => void;
};
const Ctx = createContext<ThemeCtx>({
  theme: "blue",
  setTheme: () => {},
});

// ─── CSS tokens for each theme ───────────────────────────────────────────────
const TOKENS: Record<AppTheme, Record<string, string>> = {
  violet: {
    "--color-brand":        "#7C3AED",
    "--color-brand-deep":   "#6D28D9",
    "--color-brand-night":  "#4C1D95",
    "--color-brand-bg":     "#F8F5F2",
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
    "--input": "#E9E3F5",
    "--primary": "#7C3AED",
    "--primary-foreground": "#FFFFFF",
    "--secondary": "#EDE9FE",
    "--secondary-foreground": "#6D28D9",
    "--muted": "#F5F3FF",
    "--muted-foreground": "#6B5E82",
    "--accent": "#EDE9FE",
    "--accent-foreground": "#6D28D9",
    "--chart-1": "#7C3AED",
    "--chart-2": "#A78BFA",
    "--chart-3": "#C4B5FD",
    "--chart-4": "#DDD6FE",
    "--chart-5": "#4C1D95",
    "--sidebar": "#FFFFFF",
    "--sidebar-foreground": "#1E1235",
    "--sidebar-primary": "#7C3AED",
    "--sidebar-primary-foreground": "#FFFFFF",
    "--sidebar-accent": "#EDE9FE",
    "--sidebar-accent-foreground": "#7C3AED",
    "--sidebar-border": "#E9E3F5",
    "--sidebar-ring": "#7C3AED",
  },
  blue: {
    "--color-brand":        "#1765E8",
    "--color-brand-deep":   "#1252C0",
    "--color-brand-night":  "#102B55",
    "--color-brand-bg":     "#F8F5F2",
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
    "--input": "#BFDBFE",
    "--primary": "#1765E8",
    "--primary-foreground": "#FFFFFF",
    "--secondary": "#DBEAFE",
    "--secondary-foreground": "#1252C0",
    "--muted": "#EFF6FF",
    "--muted-foreground": "#3B5278",
    "--accent": "#DBEAFE",
    "--accent-foreground": "#1252C0",
    "--chart-1": "#1765E8",
    "--chart-2": "#60A5FA",
    "--chart-3": "#93C5FD",
    "--chart-4": "#BFDBFE",
    "--chart-5": "#102B55",
    "--sidebar": "#FFFFFF",
    "--sidebar-foreground": "#0D1B2E",
    "--sidebar-primary": "#1765E8",
    "--sidebar-primary-foreground": "#FFFFFF",
    "--sidebar-accent": "#DBEAFE",
    "--sidebar-accent-foreground": "#1252C0",
    "--sidebar-border": "#BFDBFE",
    "--sidebar-ring": "#1765E8",
  },
};

function applyTheme(t: AppTheme) {
  const root = document.documentElement;
  for (const [key, value] of Object.entries(TOKENS[t])) {
    root.style.setProperty(key, value);
  }
  document.documentElement.setAttribute("data-theme", t);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(
    () => (localStorage.getItem("rn_theme") as AppTheme | null) ?? "blue"
  );

  useLayoutEffect(() => {
    applyTheme(theme);
    document.documentElement.classList.toggle("dark", localStorage.getItem("rn_appearance") === "dark");
  }, [theme]);

  const setTheme = (t: AppTheme) => {
    setThemeState(t);
    localStorage.setItem("rn_theme", t);
    applyTheme(t);
  };

  return <Ctx.Provider value={{ theme, setTheme }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
