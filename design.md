# Residential Nexus — Design and Architecture

This document describes the **implemented** application boundaries and
contributor-facing design conventions. It is intended to help contributors
understand where changes belong and what behavior existing flows rely on.
Feature-specific implementation remains the source of truth when it differs
from this overview.

## Product scope

Residential Nexus supports three roles:

- **Students** discover accommodation, submit booking requests, manage stays and
  payments, and use messaging, food, roommate, and complaint features.
- **Owners** submit properties, manage rooms and tenants, and review bookings,
  payments, and property activity.
- **Administrators** review owners and listings and oversee users, bookings,
  payments, and complaints.

The public experience includes the landing page, property search, property
details, registration, and sign-in.

## System context

```text
Browser
  ├── React single-page application
  └── same-origin /api requests
        ├── Local development: Vite proxy → FastAPI
        └── Deployment: Vercel rewrite → FastAPI
                                 └── PostgreSQL
                                     ├── JSONB application documents
                                     ├── password hashes
                                     ├── hashed session tokens
                                     └── login-attempt records

Optional backend integrations
  ├── Stripe payments
  ├── optional managed object storage (legacy or explicitly selected owner uploads)
  ├── managed email delivery
  └── authenticated scheduled webhooks
```

The browser must never receive server credentials. Frontend API requests use
`/api`, with cookies included for authenticated operations. In local development,
Vite proxies this path to the API at `http://localhost:8001`.

## Technology boundaries

### Frontend

- React and TypeScript application entry: `frontend/src/main.tsx`.
- Route declarations and role-protected route groups:
  `frontend/src/App.tsx`.
- Page-level screens: `frontend/src/pages/`.
- Shared shell and reusable components: `frontend/src/components/`.
- API client and frontend response types: `frontend/src/lib/api.ts` and
  `frontend/src/lib/types.ts`.
- Global design tokens and component styles: `frontend/src/index.css`.

Keep network access in the existing API/query patterns. When a backend response
shape changes, update the matching TypeScript type and the consuming UI together.

### Backend

- ASGI application, `/api` router mounting, CORS, and startup/shutdown:
  `backend/server.py`.
- Feature endpoints: `backend/routers/`.
- Pydantic domain and transport models: `backend/models/nexus.py`.
- Database adapter and schema setup: `backend/lib/db.py`.
- Authentication and ownership checks: `backend/lib/authz.py` and
  `backend/routers/auth.py`.
- Reusable integrations and helpers: `backend/lib/`.

Add a feature to the appropriate router rather than placing domain behavior in
the application bootstrap module. Use Pydantic models for input validation and
response contracts where the route already defines them.

## Persistence model

The active database is PostgreSQL. `backend/lib/db.py` provides a collection-like
adapter that stores application records in the `rn_documents` table as JSONB,
keyed by collection and record key. Authentication has dedicated tables for
password hashes, sessions, and login attempts. Indexes include unique email,
student/property wishlist, and payment-session constraints.

This is a JSONB document store over PostgreSQL, **not** a normalized relational
schema with foreign-key constraints. Do not describe the current database as
MongoDB, and do not assume MongoDB connection variables are used. PostgreSQL
schema and indexes are initialized by the application at startup; database
changes must remain compatible with existing JSONB records.

Demo data is marked and isolated with seed flags/sentinel IDs. Seeding is opt-in
through `SEED_DEMO_DATA`; never enable it against production data.

## Authentication and authorization

- Registration and sign-in use email and password.
- Passwords are validated and hashed before storage.
- The browser receives an opaque session token in an HttpOnly cookie; only a
  hash of the token is stored by the backend.
- Session lifetime and cookie policy are configured through environment
  variables.
- Public registration supports student and owner roles, not admin. Provision
  administrator accounts using `backend/bootstrap_admin.py`.
- Owner and student routes must enforce record ownership in addition to role
  checks. Where an inaccessible record should not be disclosed, use the existing
  not-found behavior.
- Mutating requests are checked for allowed origins; configure exact deployment
  origins in `CORS_ORIGINS`.

Preserve these controls when introducing new routes or changing session flows.

## Important request and data flows

### Property search

Search and filter facets are derived from active listings and active rooms.
Room data contributes live starting prices, occupancy types, amenity options, and
available-bed counts. Keep search results, detail cards, and map views consistent
with the backend response; do not calculate authoritative availability only in
the browser.

### Property submission and approval

Owner property submissions are subject to owner verification and review.
Administrators can review and activate listings. Public property queries should
continue to return only records allowed by their route's status rules.

### Payments and external integrations

Payment operations use Stripe when configured; without a Stripe key, checkout
uses the development demo-payment flow and must not be treated as production
payment processing. Owner uploads default to PostgreSQL binary storage in a dedicated table, with access metadata committed atomically. Existing managed files retain their provider. Set `OWNER_FILE_STORAGE=emergent` only with working managed credentials. Email uses managed integration endpoints and server-side credentials. Handle integration errors explicitly;
email delivery may run asynchronously and is logged on failure. Never expose
credentials to the frontend.

### Scheduled work

Rent-reminder cron requests require `WEBHOOK_CRON_SECRET`. Treat this endpoint as
a server-to-server integration, not a public browser action.

## UI and visual system

`frontend/src/index.css` defines the base tokens and reusable component classes.
The existing interface uses a light, white-surface visual system with a warm
page canvas (`#F8F5F2`), restrained borders, compact rounded corners, and a
mixture of violet brand tokens and fixed blue marketplace actions. Some
individual screens contain deliberate, product-specific colors. Prefer existing
tokens and nearby component patterns rather than introducing a new global
palette or making broad color substitutions.

Cards, navigation, filters, result cards, map/list views, and dashboards must
remain responsive. Search filter controls retain their values when collapsed;
the mobile filter layout should keep the result list easy to reach. Use
semantic controls and accessible names for icon-only actions.

When changing user-visible UI:

- Preserve keyboard operation and visible focus indicators.
- Include loading, empty, error, and disabled states where data is asynchronous.
- Keep actions and status labels descriptive; never imply verification,
  availability, or policy terms that are not backed by application data.
- Add or preserve `data-testid` attributes on critical user flows.

## API conventions

- Application endpoints are mounted under `/api`.
- FastAPI's interactive schema is available at `/docs` in a running local
  backend.
- Keep authorization, ownership filtering, validation, and response models close
  to the relevant route.
- Return explicit errors for invalid or unauthorized operations; avoid
  success-shaped fallback responses.
- Frontend request/response types are maintained manually. Keep them aligned
  with backend Pydantic models and route behavior.

## Configuration and integrations

The backend reads local configuration from `backend/.env`; use
`backend/.env.example` as the safe template. Main settings include:

- `DATABASE_URL` (required).
- `APP_ENV`, `APP_TZ`, `CORS_ORIGINS`, and database pool size.
- `ADMIN_EMAIL`, session lifetime, and cookie settings.
- Optional payment, object-storage, email, application URL, and cron credentials.

Do not commit local `.env` files. Never place secrets in frontend `VITE_*`
variables: those are embedded in client bundles.

## Tests and validation

Backend tests are under `backend/tests/` and run with pytest from the backend
directory after configuring `DATABASE_URL`:

```powershell
python -m pytest
```

Frontend checks from `frontend/`:

```powershell
npm run typecheck
npm run lint
npm run build
```

Add focused tests for behavior introduced or fixed. For route changes, cover
authorization and invalid-input behavior as well as the expected success path.

## Known boundaries

- The PostgreSQL JSONB adapter preserves a collection-like access pattern; it is
  not a substitute for relational constraints between every domain entity.
- There is no MongoDB runtime dependency in the active backend configuration.
- Owner KYC saves and decisions update the owner account and application atomically. Submitted identity details are frozen for admin review while rejected drafts are edited. A verified owner can update only support email, alternate phone and host introduction directly. Identity, photograph, host type and other verification fields require re-verification. A separate private re-verification draft retains the existing verified status until submission; submission pauses new listings until admin approval. Previously published properties retain their separate review state and the issued host code is retained. Admins never see unsubmitted revision drafts.
- New owner files default to PostgreSQL (maximum 8 MB each); size database storage and backups accordingly. Legacy managed objects and email still require the configured integration.
- External payment, map, and storage services must be configured and tested in
  the target environment; a successful local frontend build does not verify
  those providers.
- Do not claim a CI pipeline or deployment workflow unless one is added to the
  repository.
