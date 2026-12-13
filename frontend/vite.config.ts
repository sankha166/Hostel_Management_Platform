import path from "node:path";
import { defineConfig, loadEnv, type UserConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// ---------------------------------------------------------------------------
// Emergent-platform helpers (gracefully absent when running locally)
// ---------------------------------------------------------------------------

// Branded error overlay — fails open so a broken package never kills the dev server.
async function loadEmergentOverlay() {
  if (process.env.DISABLE_EMERGENT_OVERLAY === "true") return null;
  try {
    const mod = await import("@emergentbase/overlay/vite");
    return mod.emergentOverlay();
  } catch (e) {
    console.warn(
      "[emergent-overlay] plugin failed to load; using Vite's overlay instead:",
      e instanceof Error ? e.message : e,
    );
    return null;
  }
}

// Visual-edits plugin (x-* JSX tagging, /edit-file endpoint) — dev-server only.
async function loadVisualEdits() {
  if (process.env.DISABLE_VISUAL_EDITS === "true") return null;
  try {
    const mod = await import("@emergentbase/visual-edits/vite");
    return mod.visualEdits();
  } catch {
    return null;
  }
}

// Pod inotify quota workaround: use polling before Vite evaluates the config.
const hotReloadDisabled = process.env.DISABLE_HOT_RELOAD === "true";
if (!hotReloadDisabled) {
  process.env.CHOKIDAR_USEPOLLING = "true";
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
export default defineConfig(async ({ mode }) => {
  // Read .env / .env.local so we can inspect VITE_* vars at config time.
  const env = loadEnv(mode, process.cwd(), "");
  const clerkKey = env.VITE_CLERK_PUBLISHABLE_KEY ?? "";
  // "stub mode": no key provided, or still the placeholder value → alias
  // @clerk/react to our lightweight mock so the app renders without Clerk.
  const isStubMode = !clerkKey || clerkKey === "pk_test_placeholder";

  const [emergentOverlay, visualEdits] = await Promise.all([
    loadEmergentOverlay(),
    loadVisualEdits(),
  ]);

  return {
    plugins: [
      react(),
      tailwindcss(),
      ...(visualEdits ? [visualEdits] : []),
      ...(emergentOverlay ? [emergentOverlay] : []),
    ],
    resolve: {
      alias: [
        { find: "@", replacement: path.resolve(__dirname, "./src") },
        // lucide 1.x removed brand logos; src/lib/lucide-react.tsx re-adds them.
        { find: /^lucide-react$/, replacement: path.resolve(__dirname, "./src/lib/lucide-react.tsx") },
        { find: "lucide-react-upstream", replacement: path.resolve(__dirname, "./node_modules/lucide-react") },
        // recharts 3 broke Tooltip generics; src/lib/recharts.tsx adapts the types.
        { find: /^recharts$/, replacement: path.resolve(__dirname, "./src/lib/recharts.tsx") },
        { find: "recharts-upstream", replacement: path.resolve(__dirname, "./node_modules/recharts") },
        // Stub mode: replace @clerk/react with a lightweight mock that lets all pages
        // render without a Clerk tenant or backend. Remove once you have a real key.
        ...(isStubMode
          ? [{ find: /^@clerk\/react(?:\/legacy)?$/, replacement: path.resolve(__dirname, "./src/lib/clerk-stub.tsx") }]
          : []),
      ],
    },
    // Pre-bundle every shipped dep so lazy discovery never triggers a mid-session reload.
    optimizeDeps: {
      include: [
        "@base-ui/react/button",
        "@base-ui/react/checkbox",
        "@base-ui/react/dialog",
        "@base-ui/react/input",
        "@base-ui/react/menu",
        "@base-ui/react/merge-props",
        "@base-ui/react/popover",
        "@base-ui/react/select",
        "@base-ui/react/tabs",
        "@base-ui/react/use-render",
        "@tanstack/react-query",
        "class-variance-authority",
        "clsx",
        "date-fns",
        "@icons-pack/react-simple-icons",
        "lucide-react-upstream",
        "motion/react",
        "next-themes",
        "react",
        "react-day-picker",
        "react-dom/client",
        "react-is",
        "react-router-dom",
        "recharts-upstream",
        "sonner",
        "tailwind-merge",
      ],
    },
    server: {
      host: true,
      port: 3000,
      allowedHosts: true,
      cors: true,
      hmr: hotReloadDisabled ? false : { overlay: !emergentOverlay },
      watch: hotReloadDisabled ? null : { usePolling: true, interval: 300 },
      proxy: {
        "/api": {
          target: "http://localhost:3000",
          changeOrigin: true,
        },
      },
    },
  } satisfies UserConfig;
});
