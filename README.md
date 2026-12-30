# Residential Nexus

Residential Nexus helps students find a hostel, request a bed and manage their stay. Owners manage room inventory, invitations, bills and receipts. Administrators review identity documents and listings.

[Setup](#run-locally) · [UI and application design](design.md) · [Uploads and backups](docs/storage.md) · [Cloudflare photo delivery](docs/cloudflare.md) · [Deployment](docs/operations.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

## How the application runs

React and Vite serve the browser application. The browser sends same-origin requests to `/api`. Vite forwards requests locally and Vercel forwards deployed requests to FastAPI. PostgreSQL holds the platform records and uploaded files. Static illustrations and icons ship with the frontend.

**Owner invitations** start in **My Properties → Tenants → Invite tenant** or at a vacant bed in Rooms. Owners can defer assignment or reserve a bed. Students share the required documents and complete any required survey before acceptance. The owner reviews the submission in Requests. Allocation creates the first rent and any applicable deposit. Student-initiated booking rules are separate.

**Upgrading an existing deployment?** Check [missing file content](docs/storage.md#check-an-existing-database) before switching. Configure direct payment and email credentials if you use those features. Reinstall the frontend dependencies with `npm ci`.

## Run locally

The tested setup uses Python 3.12, PostgreSQL, Node.js 24 and npm. Run these Bash commands from the repository root in separate terminals. Use a disposable development database and synthetic documents.

**API** · Create the database once with a local PostgreSQL role that can create databases. Set the matching credentials in `backend/.env` before starting.

```bash
createdb hostel_management
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp -n .env.example .env
# Edit DATABASE_URL in .env and optionally set SEED_DEMO_DATA=true locally
python -m uvicorn server:app --reload --host 127.0.0.1 --port 8001
```

**Web client**

```bash
cd frontend
npm ci
npm run dev
```

Open [Explore](http://localhost:3000/explore) and [API docs](http://localhost:8001/docs). With an empty database, expect no listings. [Vite](frontend/vite.config.ts) forwards `/api` to `127.0.0.1:8001`. Set `DEV_API_PROXY_TARGET` in `frontend/.env.local` only if using a different backend address. [Vercel](frontend/vercel.json) uses `BACKEND_URL` for this rewrite. Keep provider credentials in the backend only.

On Windows PowerShell use `py -3.12 -m venv .venv` and `.\.venv\Scripts\Activate.ps1`. For a new setup, copy the example with `Copy-Item .env.example .env` only if you do not already have a local file. You can also run `.\.venv\Scripts\python.exe` directly.

Set `ADMIN_EMAIL` and run `python bootstrap_admin.py` from the backend directory to create or promote an administrator. Confirm the email and database first. This command sets the account password.

## Verify the setup

Check [direct health](http://127.0.0.1:8001/api/health) and [proxied health](http://localhost:3000/api/health). Both should identify `residential-nexus`. For tests and browser checks, follow [Contributing](CONTRIBUTING.md).

## Planning

The [technical blueprint](docs/architecture.md) and [marketplace plan](docs/marketplace.md) describe proposed automation and commercial decisions. Staff review is still part of the current application.

## What exists and what to build

| Journey | Working surface in the repository | Next delivery |
| --- | --- | --- |
| Find a hostel | [Public pages](frontend/src/pages/Public.tsx) and [property search](backend/routers/properties.py) expose active listings, facets and room availability | Compare rent, deposits, required extras, commute and verification dates side by side |
| Register remotely | [Owner KYC](backend/routers/kyc.py) accepts files and submissions. A verified owner creates a property in `pending_review`. [Admins](backend/routers/admin.py) approve or reject it | Verify the owner once and the right to operate each address separately. Automate both decisions and renewals |
| Move in | [Booking approval](backend/routers/bookings.py) assigns a room, creates a stay and issues first rent | Offer instant booking for eligible inventory with expiring bed holds and payment confirmation |
| Manage a stay | [Stay routes](backend/routers/stays.py) cover tenants, agreement PDFs and checkout. [Payments](backend/routers/payments.py) cover rent, cash recording, checkout and receipts | Add signed agreement evidence, reconciliation, refunds and owner statements |
| Support residents | [App routes](frontend/src/App.tsx) include messaging, Smart Match, roommates, food and wallet | Prioritize accurate availability and complaint resolution before expanding optional services |

A generated agreement PDF alone does not establish that both parties signed. A verified owner alone cannot establish authority over a specific address. Keep those decisions separate in the UI and database.
