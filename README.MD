# Residential Nexus

A student moving to a new city should be able to compare the **full move-in cost**, see what was checked about a hostel and reserve a real bed. An owner should be able to register remotely, publish inventory and manage the stay through checkout.

**Project status** · The application already supports discovery and stay management. Staff currently review owner identity and property submissions. The architecture below proposes automated registration, with no routine staff approval, paper exchange or site visit by the platform.

[Technical design and implementation contracts](docs/architecture.md) · [Business model and launch plan](docs/marketplace.md)

## Marketplace architecture

Solid arrows show the existing application path. Dotted arrows show proposed automation and its publication decision.

```mermaid
flowchart TD
    Student[Student] --> Web[React and Vite]
    Owner[Hostel owner] --> Web
    Admin[Platform operations] --> Web
    Web --> API[FastAPI via /api]
    API --> Trust[Owner KYC and property review]
    API --> Search[Search, rooms and wishlist]
    API --> Stay[Bookings, stays and complaints]
    API --> Money[Rent, wallet and receipts]
    Trust --> DB[(PostgreSQL)]
    Search --> DB
    Stay --> DB
    Money --> DB
    Money --> Pay[Stripe checkout]
    Trust --> Files[Private document storage]
    Trust -.-> Jobs[Verification jobs]
    Jobs -.-> Checks[Issuer and property checks]
    Checks -.-> Gate[Versioned publication policy]
    Gate -.-> DB
```

Each domain box groups routers in one backend. Keep them together while one team owns the product. Run slow document checks in a separate worker so a provider outage cannot block search.

## What exists and what to build

| Journey | Working surface in the repository | Next delivery |
| --- | --- | --- |
| Find a hostel | [Public pages](frontend/src/pages/Public.tsx) and [property search](backend/routers/properties.py) expose active listings, facets and room availability | Compare rent, deposits, required extras, commute and verification dates side by side |
| Register remotely | [Owner KYC](backend/routers/kyc.py) accepts files and submissions. A verified owner creates a property in `pending_review`. [Admins](backend/routers/admin.py) approve or reject it | Verify the owner once and the right to operate each address separately. Automate both decisions and renewals |
| Move in | [Booking approval](backend/routers/bookings.py) assigns a room, creates a stay and issues first rent | Offer instant booking for eligible inventory with expiring bed holds and payment confirmation |
| Manage a stay | [Stay routes](backend/routers/stays.py) cover tenants, agreement PDFs and checkout. [Payments](backend/routers/payments.py) cover rent, cash recording, checkout and receipts | Add signed agreement evidence, reconciliation, refunds and owner statements |
| Support residents | [App routes](frontend/src/App.tsx) include messaging, Smart Match, roommates, food and wallet | Prioritize accurate availability and complaint resolution before expanding optional services |

A generated agreement PDF alone does not establish that both parties signed. A verified owner alone cannot establish authority over a specific address. Keep those decisions separate in the UI and database.

## Run locally

Use Python with venv, PostgreSQL, Node.js and npm. Run these Bash commands from the repository root in separate terminals. Use a disposable development database and synthetic documents.

**API** · Create the database once with a local PostgreSQL role that can create databases. Set the matching credentials in `backend/.env` before starting.

```bash
createdb hostel_management
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp -n .env.example .env
# Edit DATABASE_URL in .env and optionally set SEED_DEMO_DATA=true locally
python -m uvicorn server:app --reload --port 8001
```

**Web client**

```bash
cd frontend
npm install
npm run dev
```

Open [Explore](http://localhost:3000/explore) and [API docs](http://localhost:8001/docs). With an empty database, expect no listings. [Vite](frontend/vite.config.ts) forwards `/api` to port 8001. [Vercel](frontend/vercel.json) uses `BACKEND_URL` for this rewrite. Keep provider credentials in the backend only.

| Check | Command from repository root |
| --- | --- |
| Client | `cd frontend && npm run lint && npm run build` |
| Backend tests | `cd backend && python -m pytest` with the virtual environment active and an isolated test database |
| Smoke test | `curl -fsS http://localhost:8001/api/properties` then compare with the Explore page |

See [environment settings](backend/.env.example), [router registration](backend/server.py) and [database adapter](backend/lib/db.py). File storage, email and payments require separate integration configuration. **Missing Stripe credentials currently enable a demo checkout path.** Block demo settlement and synthetic seeding in production before collecting money.

## Build order

1. Instrument the current flow and test access boundaries. Decide which locations and property types can complete all checks online.
2. Run automated checks alongside existing review on approved test cases. Resolve discrepancies before enabling automatic publication.
3. Launch verified supply in one campus area, then enable bed holds, payments and refunds for a small cohort.
4. Expand only when [launch criteria](docs/marketplace.md#launch-gates) hold. Track successful move-ins and unresolved harm alongside revenue.

The linked documents are a proposed implementation plan. They do not change runtime behaviour or establish regulatory approval.
