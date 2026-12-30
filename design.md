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

The browser uses same-origin `/api` requests with session cookies. During development Vite proxies to FastAPI on port 8001. Vercel uses the backend origin configured for the deployment. FastAPI checks the user's role and record ownership and accesses PostgreSQL. See [operations](docs/operations.md) for the optional payment, email and scheduling connections.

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

The backend creates tables and indexes on startup. Keep existing JSONB shapes readable across releases. Uploaded binary content lives in `rn_file_objects`. Some smaller images live within JSONB records. See the [storage map](docs/storage.md) before changing upload or backup behavior.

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

### Invitations and payments

The [invitation dialog](frontend/src/components/InvitationDialog.tsx) shares [inventory logic](frontend/src/lib/invitations.ts) with the Rooms screen. Both entry points submit to `POST /api/owner/properties/{pid}/invite`. The backend checks the owner, current price, deposit, student and vacancy again inside the property transaction.

| Moment | Capacity and payment behavior |
| --- | --- |
| Assign later | Offer a room type and rate. Acceptance holds capacity in that group if still available. |
| Reserve a bed | Sending holds the selected vacant bed. Final allocation still needs owner review. |
| Student accepts | Require a complete profile, photo, government ID, institute ID, signature and guardian proof. Enforce the survey only when selected. |
| Owner reviews | Show the shared submission and compatible options. If the student resubmits, the owner must review the latest version. |
| Owner allocates | Create the stay, first rent and applicable deposit together. Existing student requests can follow separate deposit rules. |
| Owner collects cash | Confirm the amount and apply signature settings. Show paid status immediately and provide a generated receipt or the owner's uploaded copy when available. |

Keep payment status separate from receipt availability. Show pending receipt status until a manual receipt exists. Use server-calculated amounts throughout checkout.

## UI and visual system

Use [global CSS](frontend/src/index.css), [theme tokens](frontend/src/lib/theme.tsx) and [the component library](frontend/src/components/ui) together. [Design tokens](design_guidelines.json) summarize these rules for tools.

| Area | Implementation rule |
| --- | --- |
| Typography | Plus Jakarta Sans Variable. Use semibold section titles, 14 px form text and 12–13 px supporting text. Align money with tabular numerals. |
| Color | Default marketplace action blue `#1765C0`. Use theme ink and secondary ink for text. Preserve blue and violet preferences. Use green for success, amber for attention and red for errors, each with text. |
| Surfaces | Use the shared card, border and muted tokens. The page canvas uses `#F8F5F2` in light mode and `#02050A` in dark mode. Keep QR codes, signatures and brand artwork legible. |
| Layout | Use `rounded-lg` on cards, buttons, inputs and dialogs. Keep dashboard lists tabular. Wrap actions and confine horizontal scrolling to wide tables. |
| Dialogs | Use the shared dialog with a visible title, close control and keyboard focus. Keep primary actions reachable. On small screens stack the summary below the fields and allow vertical scrolling. |
| Feedback | Use skeletons while page data loads. Keep empty, failed and zero-value states distinct. Disable duplicate submissions. Respect reduced motion. |
| Accessibility | Provide labels and visible focus, text equivalents for icons and selected states, and enough contrast in both appearances. Keep existing test IDs. |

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

## Configuration and validation

See [deployment settings](docs/operations.md), [file handling](docs/storage.md) and the [test checklist](CONTRIBUTING.md). Keep these documents current when changing public behavior.
