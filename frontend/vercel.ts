// Choose one backend at build time. An unset route variable is otherwise
// treated as a literal by Vercel, which can send API requests to the SPA.
const preview = process.env.VERCEL_ENV === "preview"
  && process.env.VERCEL_GIT_COMMIT_REF === "SANKHA-G3"
  && process.env.PUBLIC_PREVIEW_ORIGIN;
const photoId = "[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}";
const cache = (enabled: boolean) => ({
  type: "request.headers",
  op: "set",
  target: { key: "x-vercel-enable-rewrite-caching" },
  args: enabled ? "1" : "0",
});

const backendRoutes = [
  {
    src: `/api/public/images/(${photoId})$`,
    methods: ["GET", "HEAD"],
    dest: "${BACKEND_URL}/api/public/images/$1",
    env: ["BACKEND_URL"],
    transforms: [cache(true)],
  },
  {
    src: "/api/(.*)",
    dest: "${BACKEND_URL}/api/$1",
    env: ["BACKEND_URL"],
    transforms: [cache(false)],
  },
];

const publicRoutes = [
  {
    src: `/api/(properties(?:/[a-zA-Z0-9_-]{1,80})?|public/images/${photoId})$`,
    methods: ["GET", "HEAD"],
    dest: "${PUBLIC_PREVIEW_ORIGIN}/api/$1",
    env: ["PUBLIC_PREVIEW_ORIGIN"],
    transforms: [
      { type: "request.headers", op: "delete", target: { key: "cookie" } },
      { type: "request.headers", op: "delete", target: { key: "authorization" } },
      cache(false),
    ],
  },
];

export const config = {
  framework: null,
  buildCommand: "npm run build",
  outputDirectory: "dist",
  routes: [
    ...(process.env.BACKEND_URL ? backendRoutes : preview ? publicRoutes : []),
    { src: "/api/(.*)", status: 404 },
    { handle: "filesystem" },
    { src: "/(.*)", dest: "/index.html" },
  ],
};
