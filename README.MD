# Residential Nexus

Residential Nexus is a student-housing and hostel-management platform. Students
can discover accommodation, compare live room availability, request bookings,
manage their stay, and use messaging, payments, food, and roommate features.
Owners manage listings and rooms; administrators review and oversee platform
activity.

This repository is a TypeScript/React frontend and Python/FastAPI backend
monorepo. The backend persists application documents in PostgreSQL JSONB and
uses dedicated tables for authentication data.

## Contents

- [Features](#features)
- [Technology](#technology)
- [Repository layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Local development](#local-development)
- [Configuration](#configuration)
- [Tests and quality checks](#tests-and-quality-checks)
- [Architecture and design](#architecture-and-design)
- [Deployment overview](#deployment-overview)
- [Contributing](#contributing)
- [Security](#security)

## Features

- Role-aware student, property-owner, and administrator experiences.
- Property discovery with server-side search, filters, sorting, pagination, and
  list/map views.
- Room and bed availability, pricing, amenities, and property details.
- Booking requests, stays, owner dashboards, and administrative review.
- Email/password authentication with revocable server-side sessions.
- Payments, wallet, food ordering, messaging, roommate matching, notifications,
  and complaint workflows.

Integrations such as payments, managed file storage, and email require their
corresponding provider credentials; the app can be developed without configuring
every optional integration. Without a Stripe key, the checkout API uses its
development demo-payment flow. This is not a production payment configuration.

## Technology

| Area | Stack |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query |
| Backend | Python, FastAPI, Pydantic |
| Database | PostgreSQL, JSONB, psycopg connection pool |
| Tests | pytest, pytest-asyncio |
| Frontend checks | TypeScript project build, Vite, oxlint |

## Repository layout

```text
.
├── backend/
│   ├── lib/                 # Database, auth, email, storage, and shared helpers
│   ├── models/              # Pydantic request/response and domain models
│   ├── routers/             # FastAPI feature routers
│   ├── tests/               # Backend unit and behavior tests
│   ├── .env.example         # Safe backend configuration template
│   ├── bootstrap_admin.py   # Interactive administrator provisioning
│   ├── seed.py              # Isolated synthetic demo data
│   └── server.py            # FastAPI application and lifecycle
├── frontend/
│   ├── public/              # Static assets
│   ├── src/
│   │   ├── components/      # Shared UI and shell components
│   │   ├── lib/             # API client, types, and shared utilities
│   │   └── pages/           # Route-level screens
│   ├── .env.example         # Documents frontend environment requirements
│   ├── package.json
│   └── vite.config.ts       # Local /api proxy to the backend
├── design.md                # Current product and UI design reference
└── design_guidelines.json   # Machine-readable summary of design.md
```

## Prerequisites

- Python 3.10 or later (Python 3.11+ recommended).
- Node.js supported by the installed Vite release (Node.js 20.19+ or 22.12+
  recommended).
- PostgreSQL reachable from the backend.
- npm (the committed `frontend/package-lock.json` is the dependency lockfile).

## Local development

### 1. Configure PostgreSQL

Create an empty PostgreSQL database for local development, for example
`hostel_management`. The backend creates its required tables and indexes on
startup.

### 2. Configure and run the backend

From the repository root in PowerShell:

```powershell
Set-Location backend
Copy-Item .env.example .env
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

Edit `backend/.env` and set `DATABASE_URL` to your local PostgreSQL connection
string. The other local defaults are suitable for development. Do not commit
`.env` or put real credentials in `.env.example`.

Start the API:

```powershell
python -m uvicorn server:app --reload --host 127.0.0.1 --port 8001
```

The API is available at `http://localhost:8001`; interactive OpenAPI
documentation is at `http://localhost:8001/docs`.

Optional: set `SEED_DEMO_DATA=true` in the backend `.env` before startup to add
synthetic listings and related demo records to the configured database. Keep
this disabled for production databases.

### 3. Configure and run the frontend

In a second terminal:

```powershell
Set-Location frontend
npm ci
npm run dev
```

Open `http://localhost:3000`. The Vite development server proxies `/api` to
`http://localhost:8001`; no frontend `.env.local` file is needed for the
standard local setup. `frontend/.env.example` documents this and explains that
the production `BACKEND_URL` belongs in Vercel project settings.

### 4. Provision an administrator (optional)

Set `ADMIN_EMAIL` in `backend/.env`, then, from the backend directory with the
virtual environment active, run:

```powershell
python bootstrap_admin.py
```

The command prompts for a password and provisions that account with the
administrator role. Use a unique password. Public registration cannot create
administrator accounts or register the reserved `ADMIN_EMAIL`.

## Configuration

Backend configuration is read from `backend/.env` in local development. Start
with [`backend/.env.example`](backend/.env.example); it contains placeholders,
not usable secrets.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string. |
| `APP_ENV` | No | Runtime environment label; use `development` locally and `production` when deployed. |
| `ADMIN_EMAIL` | No | Reserves the administrator email and identifies the account to provision. |
| `COOKIE_SECURE` | No | Set `false` for local HTTP; set `true` for HTTPS deployments. |
| `COOKIE_SAMESITE` | No | Session-cookie policy (`lax`, `strict`, or `none`). `none` requires `COOKIE_SECURE=true`. |
| `SESSION_TTL_DAYS` | No | Session lifetime in days (default: 14). |
| `DB_POOL_MAX_SIZE` | No | Maximum PostgreSQL connection-pool size (default: 8). |
| `CORS_ORIGINS` | Deployment-specific | Comma-separated exact browser origins permitted by the API. |
| `SEED_DEMO_DATA` | No | Seeds synthetic records at startup when enabled. Use only in development/demo environments. |
| `APP_TZ` | No | Time zone used by date helpers (default: UTC). |
| `STRIPE_API_KEY` | Integration | Stripe secret key for payment operations. |
| `EMERGENT_LLM_KEY` | Integration | Credential used to initialize managed object storage. |
| `INTEGRATION_PROXY_URL` | Integration | Optional override for the managed storage integration base URL. |
| `EMERGENT_EMAIL_KEY` | Integration | Credential required to send managed email. |
| `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO` | No | Optional email sender display name and reply-to contact. |
| `APP_URL` | Integration | Public frontend origin used when generating email links. |
| `WEBHOOK_CRON_SECRET` | Integration | Bearer secret required by scheduled rent-reminder webhook. |

Do not expose backend secrets through frontend variables such as `VITE_*`. Vite
variables are bundled into client-side code and are public.

To enable the Stripe integration locally, install the optional dependencies
from the backend directory:

```powershell
python -m pip install -r requirements-stripe.txt
```

Configure a Stripe test secret key for development and use production
credentials only in a protected deployment environment.

## Tests and quality checks

From the repository root:

```powershell
Set-Location backend
python -m pytest
```

The backend tests cover password handling, database adapter behavior, and
property search/facets. Backend imports require a valid `DATABASE_URL`; configure
`backend/.env` before running them.

Frontend checks:

```powershell
Set-Location frontend
npm run typecheck
npm run lint
npm run build
```

`npm run build` runs the TypeScript build and creates the production frontend in
`frontend/dist`.

## Architecture and design

See [`design.md`](design.md) for the application boundaries, request/data flows,
authorization expectations, and UI conventions. It is the authoritative
contributor-facing design reference; `design_guidelines.json` is its compact
machine-readable companion.

The API is mounted at `/api`. Feature endpoints are grouped by router under
`backend/routers/`; request and response models live in `backend/models/`.
Frontend API calls use the same-origin `/api` prefix so local Vite and the
production Vercel rewrite can route requests to the backend.

## Deployment overview

The repository includes Vercel routing configuration in
[`frontend/vercel.json`](frontend/vercel.json). The expected deployment shape is:

1. Deploy `backend/` as a Python web service with a reachable PostgreSQL
   database.
2. Set backend production variables, including `DATABASE_URL`, exact
   `CORS_ORIGINS`, `APP_ENV=production`, and `COOKIE_SECURE=true`.
3. Provision the administrator using `python bootstrap_admin.py` against the
   intended production database.
4. Deploy `frontend/` to Vercel and set `BACKEND_URL` to the backend origin,
   without an `/api` suffix. The Vercel rewrite proxies `/api/*`.
5. Configure optional provider credentials only for integrations enabled in the
   deployment.

Never enable demo seeding against production data. Ensure the backend CORS
origin matches the deployed frontend origin exactly; wildcard origins are not
appropriate for credentialed session cookies.

## Contributing

1. Create a focused branch for each change.
2. Keep changes scoped, preserve existing patterns, and update relevant tests and
   documentation.
3. Keep TypeScript API types synchronized with the corresponding FastAPI
   response models.
4. Run relevant backend tests and frontend checks before opening a pull request.
5. Include a clear summary, test results, and screenshots for user-visible UI
   changes.

## Security

- Never commit `.env` files, API keys, database credentials, tokens, or real user
  data.
- Passwords are hashed; session tokens are opaque, stored server-side as hashes,
  and delivered in HttpOnly cookies.
- Protect administrator provisioning and production access to the database.
- Report suspected vulnerabilities privately to the repository maintainers
  rather than publishing exploit details.
