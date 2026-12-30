# Cloudflare Free for public listing photos

[Storage and backup](storage.md) · [Deployment](operations.md) · [Worker](../cloudflare/media.mjs)

The app works without Cloudflare. PostgreSQL remains the durable store. Cloudflare can serve copies of public hostel photos from the nearest available cache. This setup requires no R2 subscription, payment details, changes to the API domain or private file migration.

## Residential Nexus deployment

Open **Cloudflare → Storage & databases → Workers KV → rn-public-photos → KV pairs**. Keys represent public photos fetched within the cache lifetime. Look for the listing image UUID followed by `:card` or `:full`. To open an image, append its original `/api/public/images/<uuid>` path to `https://rn-media.residential-nexus.workers.dev`. The Worker has no public file browser. Inspect **Workers & Pages → rn-media → Bindings** to confirm PHOTOS.

The SANKHA-G3 Vercel preview uses VITE_MEDIA_ORIGIN for photos. If there is no BACKEND_URL, an optional PUBLIC_PREVIEW_ORIGIN provides anonymous read-only access to public listings and the original image fallback. It never enables account or payment operations. Keep this variable scoped to the preview branch. When a separate preview API is available, BACKEND_URL takes precedence. Local Vite uses its own local API proxy. Never put any credentials in VITE_MEDIA_ORIGIN.

## Same-origin fallback

When BACKEND_URL is configured, Vercel can cache public listing image responses for one hour. Only GET and HEAD for the public image UUID path opt into rewrite caching. The general API rewrite continues to disable it. Use the Vercel cache tag `listing-photo-<uuid>` to purge a photo when necessary. Check the response headers for `x-vercel-cache` on repeated requests. The Cloudflare Worker accounts for the upstream cache age. No Cloudflare credentials belong in Vite.

## Budget and scope

Check **Workers Free** on the account separately from the DNS zone plan. Use a dedicated KV namespace for this deployment. Workers Free includes 100,000 requests per day. KV Free includes 1 GB, 100,000 reads and 1,000 writes per day across the account. Check current [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) and [KV quotas](https://developers.cloudflare.com/kv/platform/pricing/) before rollout. Do not upgrade or enable [metered R2](https://developers.cloudflare.com/r2/pricing/) on a zero-cost budget. Monitor origin bandwidth and database usage separately.

Only anonymous GET requests to `/api/public/images/{uuid}` and the exact `?size=card` variant are supported. The Worker forwards no client cookies, authentication or arbitrary query strings. It rejects redirects, private cache policies, cookies and responses without the API's public photo marker. During migration, LEGACY_PUBLIC_IDS can list previously verified public UUIDs separated by commas. Only inline images with nosniff, a public policy and no negative marker qualify for this exception. Remove the binding after the API upgrade. Never cache the whole API, account photos, payment records, KYC, complaints or receipts.

## Rollout

1. Back up PostgreSQL. Deploy the API first. Startup creates `rn_listing_previews`. Check the API serves an actual public listing photo over HTTPS with status 200, `X-RN-Public-Photo: 1` and a public cache policy. Check both sizes.
2. In Cloudflare, create a Workers KV namespace such as `rn-public-photos`. Create a module Worker such as `rn-media` with [media.mjs](../cloudflare/media.mjs) as the entry point. No build or packages are required. Bind the namespace as **PHOTOS** and set text variable **PUBLIC_ORIGIN** to the trusted production HTTPS API origin, without a path or trailing slash. The Vercel origin also works if its API rewrite passes the checks in step 1. Never use the Worker's own hostname. Deploy separately for staging and production.
3. Use the assigned workers.dev hostname for testing or a [Worker Custom Domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/) on an active zone. Leave the website's existing DNS alone when only the Vercel subdomain is available. Run the checks below before switching traffic.
4. Set **VITE_MEDIA_ORIGIN** in the frontend build environment to the tested HTTPS Worker origin without a path. Redeploy the frontend. Inspect the browser network panel on search and listing pages. Cards should request thumbnails and the main gallery should request full photos. If a content security policy restricts images, allow the exact Worker origin under img-src.
5. Verify the KV objects, Worker error counts and origin requests. Disable the Worker temporarily in staging or block its origin in browser developer tools and confirm the images load directly from the API instead.

## DNS for a domain you own

Before switching providers, export existing records and verify web, mail, TXT verification, CAA and any delegated subdomains. Follow the [Cloudflare full setup](https://developers.cloudflare.com/dns/zone-setups/full-setup/setup/) on the Free plan, including the DNSSEC transition if active. Compare imported records against the export. Use the exact records shown in Vercel project domains for the apex and www, initially **DNS only**. Retain Render's verified DNS settings if it has a custom hostname. Change nameservers at the registrar only after confirming the records, then verify activation, TLS, mail and DNSSEC. Add a dedicated unused media hostname through the Worker's Custom Domains setting. No global cache rule is required. Vercel and Render control their own provider subdomains.

## Checks and recovery

Run `node --test cloudflare/media.test.mjs` from the repository root. For a deployed smoke test set MEDIA to the Worker origin and ID to a public photo UUID from a listing. Use GET because the Worker restricts other methods.

```bash
curl -fsS -D - -o /dev/null "$MEDIA/api/public/images/$ID"
curl -fsS -D - -o /dev/null "$MEDIA/api/public/images/$ID?size=card"
curl -sS -o /dev/null -w '%{http_code}\n' "$MEDIA/api/files/$ID"
curl -sS -o /dev/null -w '%{http_code}\n' "$MEDIA/api/public/images/$ID?unknown=1"
```

Expect two public image responses followed by two 404s. On KV exhaustion the Worker can still serve from edge or origin. When the Worker fails, the image component retries the same-origin URL once. To roll back, clear VITE_MEDIA_ORIGIN and rebuild. Existing links and original database records remain valid.

The cache lifetime is one day. Browser copies can remain after removal. For immediate withdrawal, remove the source, delete both KV keys (`v1:<origin-host>:<uuid>:card` and `:full`) and purge the corresponding edge URLs on the custom domain. For a hostname without purge control, disable the Worker route until caches expire. Give replacement photos fresh IDs. Never use the shared cache as a backup.
