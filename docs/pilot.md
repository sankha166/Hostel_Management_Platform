# Residential Nexus pilot

[Setup](../README.md) · [Target design](architecture.md) · [Business plan](marketplace.md)

## Start with synthetic data

1. Use an empty PostgreSQL database and follow the README. In the backend environment set APP_ENV=development, COOKIE_SECURE=false, APP_TZ=Asia/Kolkata, ADMIN_EMAIL and LOCAL_UPLOAD_DIR to a private absolute directory outside the web root. Use CORS_ORIGINS=http://localhost:3000 for Vite. Never use real documents in this exercise.
2. For a local walkthrough without an issuer, explicitly select VERIFICATION_MODE=manual. Start the API and Vite. From the backend virtual environment run `python init_marketplace_admin.py` once. It prompts for the new admin password and refuses to change existing accounts. Use separate browser profiles for each role.
3. Register an owner. Open Profile & KYC, complete the fields, attach synthetic evidence and consent. In local manual mode use Control Center to review the owner. Add a property, pin its address, supply its own evidence and create rooms. Review the property separately.
4. Under Reservations & pricing, enable instant reservations, enter all required charges and describe house rules. Saving constitutes operator acceptance. The current model applies one set of extra charges to all rooms at that property.
5. As a student choose Reservations, filter by city or budget, and select today. Place a ten-minute hold, review the totals, accept the offer and confirm. The owner and student can message each other. Either can cancel before check-in. Both confirm arrival to create one stay, monthly invoice including required extras, and separate deposit and setup invoices when nonzero.
6. Open My Stay for bills and the allotment PDF. In development only, absent Stripe credentials simulate settlement. The owner can also record cash and check the resident out. Instant checkout releases inventory and retains outstanding invoices.

## Enable remote decisions

Set VERIFICATION_MODE=provider on both processes. Run `python worker.py` in a second backend terminal alongside uvicorn. A production process manager should restart both. Use one private S3_BUCKET and AWS_REGION with restricted workload access, or configure the existing managed storage integration. Keep bucket access private. Public listing images are served by their separate API route.

Configure VERIFICATION_URL and VERIFICATION_TOKEN only for an authorized HTTPS processor. The worker sends consented fields and base64 evidence to that URL with a bearer token and case ID as the idempotency key. The processor must support repeated requests returning the latest outcome. See [the exact payload and response schema](../backend/lib/verification.py). The gateway is an external dependency. No built-in connection to an issuing authority is implied.

| Case | Required positive checks |
| --- | --- |
| Owner | identity, business, document_integrity |
| Property | address, authority, permits, unique_premises, document_integrity |

The response includes case_id, reference, outcome (pass, reject or pending), checks as strict booleans, a time-zone-aware expires_at for passes and a safe reason for rejection. A missing check, mismatched case or unavailable service keeps the case private. Jobs retry after 1, 5 and 30 minutes. After four unsuccessful attempts, fix the gateway and use Operations to retry. Admin approval shortcuts are blocked in provider mode. Properties expire no later than their owner evidence. Expired operators must resubmit. Existing stays retain access.

**Migration** · Rehearse on a staging copy. Prior active properties without valid timestamps disappear from discovery in provider mode. Legacy operators can reopen their profile under Reservations & pricing and consent to new checks. After approval, edit and resubmit each property. Resolve outstanding reservations first. Do not switch to manual mode as a workaround for failed checks. Stop new sales during rollback.

## Payments and limits

Set APP_URL to the trusted frontend origin. Set STRIPE_API_KEY and STRIPE_WEBHOOK_SECRET on the backend and send Checkout session completion, asynchronous success, asynchronous failure and expiry events to /api/webhook/stripe. Verify sandbox delivery before accepting money. Checkout uses server amounts. Signed events must match the stored currency, amount and user. Redirects only display status. Duplicate invoice settlement is flagged in Operations for reconciliation.

The pilot reserves current capacity immediately, even for future arrivals. It does not resell the gap or support overlapping date ranges. Reservation acceptance is a timestamped offer record. The PDF does not provide a legally qualified signature. The architecture's prepaid booking, automated refunds, split payouts, deposit disputes, double-entry reconciliation, jurisdiction-specific issuer adapters, file malware scanning and retention enforcement remain production work. Configure these controls before handling real evidence or funds. The PostgreSQL advisory lock serializes pilot writes. Load test and introduce narrower allocation locks before scaling.

## Regression check

Use a **fresh disposable database**. From backend run the following in a shell with the virtual environment active.

```bash
APP_ENV=test RUN_MARKETPLACE_TESTS=yes DATABASE_URL=postgresql://localhost/rn_test python -m pytest -q tests/test_marketplace_flow.py
```

The test creates synthetic users, mocks upload storage and injects gateway outcomes. It exercises cookie sessions, consent, denied access, retry, concurrent holds, expiry, chat, dual arrival, billing, signed payment events, checkout and released capacity using real PostgreSQL. It leaves test rows in the disposable database. Run `npm run lint && npm run build` in frontend.
