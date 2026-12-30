// Only the public upload route is eligible. Do not rewrite saved property data,
// external URLs, authenticated paths, query strings or arbitrary object keys.
const publicPhoto = /^\/api\/public\/images\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export function photoSources(src: string, full: boolean, origin = import.meta.env.VITE_MEDIA_ORIGIN) {
  if (!publicPhoto.test(src)) return { local: src, preferred: src };
  const local = full ? src : src + "?size=card";
  if (origin && /^https:\/\/[a-z\d.-]+\/?$/i.test(origin)) {
    return { local, preferred: origin.replace(/\/$/, "") + local };
  }
  return { local, preferred: local };
}
