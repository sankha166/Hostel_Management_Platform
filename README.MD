# Residential Nexus

Student housing platform with a React/Vite frontend and FastAPI backend. The
backend stores application records in PostgreSQL (including Neon) and uses
email/password accounts with secure server-side sessions.

## Local development

### Backend

Create a PostgreSQL database, then configure the backend:

```powershell
cd backend
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set `DATABASE_URL` to the PostgreSQL connection string and `ADMIN_EMAIL` to the
address that will be provisioned as the platform administrator. Do not commit
`.env` or paste database credentials into source files. Start the API:

```powershell
python -m uvicorn server:app --reload --port 8001
```

The app creates/updates its PostgreSQL tables and indexes on startup. Set
`SEED_DEMO_DATA=true` to populate synthetic hostel, booking, and food listings;
these records remain synthetic and are not adopted by real accounts.

Provision the administrator only after setting `ADMIN_EMAIL` and starting with
the intended database:

```powershell
python bootstrap_admin.py
```

The command prompts for a password and creates or resets that account as
administrator. Public registration cannot create an administrator or use the
configured administrator email.

### Frontend

```powershell
cd frontend
yarn install
yarn dev
```

The Vite server runs at `http://localhost:3000` and proxies `/api` to
`http://localhost:8001`. The frontend can also be built with `yarn build`.

## Authentication and database

- Registration and sign-in use email/password. Passwords are bcrypt-hashed;
  sessions are opaque, stored server-side, and delivered in an HttpOnly cookie.
- Passwords must be at least 12 characters. Email verification, password reset,
  and Google sign-in are not implemented.
- `ADMIN_EMAIL` only reserves the address. Run `python bootstrap_admin.py` to
  assign administrator access and set its password; do not make admin role
  assignment depend on public registration.
- PostgreSQL contains a JSONB document store (`rn_documents`) used by the
  existing application routers, plus dedicated password, session, and login
  attempt tables. This keeps current application behavior during the database
  migration, but it is not a normalized relational schema with domain foreign
  keys.
- No MongoDB records are migrated. Start with a fresh PostgreSQL database and
  seed synthetic listings if desired.

## Deployment

### Backend on Render

Create a Python web service with `backend` as its root directory:

- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn server:app --host 0.0.0.0 --port $PORT`
- This backend uses PostgreSQL: set `DATABASE_URL` to the PostgreSQL connection
  string. `MONGO_URL` and `DB_NAME` are from the older MongoDB backend and are
  not used by this version. If Render still logs `KeyError: 'MONGO_URL'`, it is
  deploying an older commit; deploy the commit containing the PostgreSQL backend.
- Set `DATABASE_URL` to the rotated Neon connection string, `ADMIN_EMAIL` to the
  intended administrator address, `APP_ENV=production`, and `COOKIE_SECURE=true`.
- Keep `COOKIE_SAMESITE=lax`; Vercel proxies API requests on the frontend's
  origin, so the session cookie does not need cross-site settings.
- Set `SEED_DEMO_DATA=true` if synthetic public listings should be loaded.

After deployment, run `python bootstrap_admin.py` in the Render shell to
provision the administrator. The startup schema setup is idempotent and uses
the configured database; it does not migrate the old MongoDB database.

### Frontend on Vercel

Set the project root to `frontend`. `frontend/vercel.json` selects the `Other`
framework preset, builds with `npm run build`, serves `dist`, proxies `/api/*`
to Render, and falls back to `index.html` for client-side routes. Set the
Vercel environment variable `BACKEND_URL` to the Render service origin, for
example `https://your-service.onrender.com` (no `/api` suffix). Set backend
`CORS_ORIGINS` to the exact Vercel origin (for example
`https://your-project.vercel.app`); do not use `*` with credentialed cookies.

## Checks

Run the focused password tests from the backend directory:

```powershell
python -m pytest tests/test_passwords.py
```

Run the frontend production build from `frontend`:

```powershell
yarn build
```
