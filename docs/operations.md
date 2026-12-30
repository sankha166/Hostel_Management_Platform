# Deployment and operations

[Project](../README.md) · [Storage and recovery](storage.md) · [Release checks](../CONTRIBUTING.md)

## Deploy the two services

1. Back up PostgreSQL and run the [media check](storage.md#check-an-existing-database) against an existing installation. Resolve any missing legacy content before cutover.
2. Use `backend` as the API working directory. Install `requirements.txt` or `requirements-stripe.txt` for checkout. The latter includes the base requirements. Start with `python -m uvicorn server:app --host 0.0.0.0 --port "$PORT"` on a host that supplies `PORT`. The startup role needs permission to create the application tables and indexes.
3. Use `frontend` as the Vercel project root. Install with `npm ci`, build with `npm run build`, and serve `dist`. Set `BACKEND_URL` to the API origin without a trailing slash or `/api` before deployment. Check [the rewrite](../frontend/vercel.json) on a preview deployment. An HTML response from `/api/health` indicates incorrect routing.
4. Confirm that direct and forwarded `/api/health` return JSON with the same service and upload markers. Sign in using the frontend origin, refresh the page and try a synthetic upload. Sign out and confirm the private download now fails.

## Configuration by service

Use [backend examples](../backend/.env.example) and [frontend examples](../frontend/.env.example). Existing environment variables take precedence over local dotenv values.

| Location | Setting | Meaning |
| --- | --- | --- |
| API | `DATABASE_URL` | Private PostgreSQL connection string. Use a different database per environment. |
| API | `APP_URL` | Public **frontend** origin for receipt links, email links and checkout redirects, such as `https://housing.example.org`. |
| API | `CORS_ORIGINS` | Exact browser origins separated by commas. Include scheme and local port. |
| API | `APP_ENV`, `APP_TZ` | Set production to `production`. Use `Asia/Kolkata` for Indian business dates if appropriate. The default time zone is UTC. |
| API | `COOKIE_SECURE`, `COOKIE_SAMESITE`, `SESSION_TTL_DAYS` | Use secure cookies over HTTPS. Default same-site policy is lax and sessions last 14 days. |
| API | `DB_POOL_MAX_SIZE` | Maximum connections per API process. Budget across all processes. |
| API | `OWNER_FILE_STORAGE` | Use `postgres` or leave unset. Other values stop startup. |
| API | `SEED_DEMO_DATA` | Leave false in production. Enable only on disposable demo databases. |
| Frontend | `DEV_API_PROXY_TARGET` | Optional override for the local Vite API target. |
| Frontend | `VITE_MEDIA_ORIGIN` | Optional HTTPS origin of a verified [Cloudflare photo Worker](cloudflare.md). Leave blank for same-origin delivery. |
| Vercel | `BACKEND_URL` | Public **backend** origin for the same-origin API rewrite. |

## Optional services

**Stripe Checkout** uses the [official Python client](https://docs.stripe.com/api/checkout/sessions/create?lang=python). Set `STRIPE_API_KEY` and register the public HTTPS API endpoint `/api/webhook/stripe`. Set its signing secret in `STRIPE_WEBHOOK_SECRET`. Subscribe to `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `checkout.session.expired`. Check test-mode checkout and redelivery in staging. Verify one ledger credit and one receipt. The status endpoint can reconcile paid sessions. Without a key, simulated checkout is limited to development, local and test environments.

**Email** uses the [Resend HTTP API](https://resend.com/docs/api-reference/emails/send-email). Set `RESEND_API_KEY` and a verified sender in `EMAIL_FROM_ADDRESS`. Optionally set `EMAIL_FROM_NAME` and `EMAIL_REPLY_TO`. Use a public HTTPS frontend URL for email links. Without credentials the API skips outbound delivery. In-app receipts remain accessible under the configured receipt policy. Inspect `email_log` for delivery attempts. A provider acceptance ID does not guarantee inbox delivery.

**Reminders** require an external scheduler. Send a daily POST to `/api/cron/rent-reminders` with `Authorization: Bearer <WEBHOOK_CRON_SECRET>` and an optional unique `X-Webhook-Id` per run. Reuse the ID for retries. HTTP 202 acknowledges scheduling. Check the logs for completed sends. Jobs run in the API process and may be interrupted by a restart.

**IFSC lookup** sends the branch code to Razorpay's public IFSC directory. A branch match does not verify account ownership.

## Troubleshooting and rollback

- For a missing upload endpoint, compare the API host and frontend `/api/health`. Current markers include `upload_api=postgres-v2`, `student_documents_api=2` and `report_photos=postgres-v1`.
- For a 502, check that the proxy can reach the API process. For storage errors, sign in as an owner and check `/api/owner/files/status` for `ready: true`. Verify database permissions before retrying.
- A 403 on a write can indicate an unlisted browser origin. A 401 after refresh can indicate an expired session or incorrect cookie settings.
- Revert the affected release or redeploy the last compatible frontend and API together. Preserve payment records and uploaded content. Restore backups into an isolated database first and reconcile any newer writes before switching databases.
