# Technical blueprint

[Overview](../README.md) · [Business rules](marketplace.md)

Everything below is proposed unless identified as current. Start with the existing FastAPI application and PostgreSQL. Add a worker using the same code and a scheduler. This keeps booking writes transactional and lets verification scale separately.

## Current admin workspace

The web app uses the existing API and PostgreSQL database. Deploy the API before the matching frontend. No additional analytics service or schema migration is required.

- `/admin` uses `GET /api/admin/stats`. PostgreSQL aggregates the full inventory. Recent activity is a separate sample. Collections include all paid rent, bills and deposits, including cash. The legacy `revenue_series` field holds those collections. Platform subscription income is outside this report.
- Analytics reads `GET /api/dashboard/activity` with an optional `property_id`. The app compares consecutive 7, 30 or 90 day periods in the configured business timezone. Both lines show cumulative amounts. The daily CSV uses rupees and excludes personal data. The current day and month can be incomplete.
- Management lists use `GET /api/admin/records/{section}`. Search runs before status counts, then the server filters and pages results. Opening a verification fetches the submitted version from `GET /api/admin/kyc/{owner_id}`. Admins cannot inspect an owner's unsubmitted revision.
- Role changes require confirmation. The API rejects self-edits and ends the affected account's sessions on a change. Owners retain responsibility for allocating rooms and verifying payments. Appearance preferences apply to the current browser.

## Deployment and trust boundaries

```mermaid
flowchart TD
    Browser[Student, owner or operator] --> Edge[Vercel web and API proxy]
    Edge --> API[FastAPI containers]
    API --> PG[(Private PostgreSQL)]
    API --> Public[Sanitized listing photos]
    API --> Vault[Private quarantine and evidence store]
    Timer[Renewal and expiry scheduler] --> PG
    PG -->|Claim queued work| Worker[Background workers]
    Worker --> Vault
    Worker --> Verify[Document and registry providers]
    Worker --> Notify[Email and in-app alerts]
    Worker -->|Decisions and retries| PG
    API --> PSP[Payment provider]
    PSP -->|Signed event| API
```

One deployment option uses ECS Fargate for API and workers, RDS for PostgreSQL, S3 for files and EventBridge for scheduled work. Keep Vercel as the web entry point. Restrict database access to application workloads. Use separate environments, workload identities and managed secrets. Scale workers by oldest queued job age. Limit concurrency per provider and reserve database connections for interactive traffic.

## Remote registration

The current [KYC router](../backend/routers/kyc.py) validates formats and accepts owner evidence. Replace the staff decision with a durable case for each owner and another for each property. Owners can authorize digital retrieval or submit existing evidence online. The platform selects requirements, validates documents, stores proof of decisions and schedules renewal. No operator has to transcribe fields.

```mermaid
flowchart TD
    Start[Select location and property type] --> Supported{All checks available online?}
    Supported -->|No| Block[Unsupported, keep private]
    Supported -->|Yes| Consent[Record consent and fetch evidence]
    Consent --> Scan[Quarantine, scan and extract]
    Scan --> Owner{Owner identity verified?}
    Owner -->|Yes| Property{Address and authority verified?}
    Property -->|Yes| Rules{Required permits current?}
    Rules -->|Yes| Ready[Publish complete inventory]
    Owner -->|No| Resolve[Classify failure]
    Property -->|No| Resolve
    Rules -->|No| Resolve
    Resolve -->|Correctable| Fix[Explain and request replacement]
    Fix --> Consent
    Resolve -->|Temporary outage| Retry[Retry failed check with backoff]
    Retry --> ResolveCheck[Resume saved stage]
    ResolveCheck --> Scan
    Resolve -->|Invalid or revoked| Block
    Ready -->|Expiry or material edit| Hold[Pause new bookings]
    Hold --> Consent
```

| Check | Input and pass condition | Failure visible to owner |
| --- | --- | --- |
| Eligibility | Resolve versioned requirements by jurisdiction, property type, operator type and effective date. Require remote coverage for every mandatory item | Explain unsupported category before collecting sensitive files |
| Owner | Match authorized identity or business provider results to the submitting account and authorized representative | Request a corrected name or valid credential |
| Right to operate | Match normalized address and property reference to current ownership or a valid lease plus operating authorization from an accepted source | Identify the missing address or authority evidence |
| Local requirements | For each applicable permit, check issuer, premises, validity and revocation status through an approved source | Show which item expired and how to replace it online |
| Listing readiness | Check duplicate premises, complete price terms, occupancy limits, usable rooms and publishable photos | Return field-level errors. Send competing claims to a private dispute process |
| Payout readiness | Match provider beneficiary to verified operator before accepting paid reservations | Disable paid booking until onboarding succeeds |

These are candidate checks. Configure the actual requirements only after local review. If a mandatory inspection or external approval cannot be completed remotely, exclude that category from the automated launch. Platform publication and government registration are separate outcomes. Only display an external registration number after issuer confirmation.

**Decision algorithm.** Store the immutable input version, policy version, check results, references, reason codes and earliest expiry. OCR helps fill fields. Only trusted verification results can pass a check. Missing results remain pending. Reuse completed checks only while current and bound to unchanged inputs. Retry transient failures after 1, 5 and 30 minutes, then park the job, notify the owner and alert operations. Resume at the failed stage after recovery. A new submission supersedes older runs. Ignore stale callbacks.

**Publication invariant.** In one transaction lock the property and current case versions, require all applicable checks to pass, then set the public status to `active` and write an outbox event. Enforce the same eligibility predicate in search, facets, detail, recommendation and booking routes, including admin-created properties. A sold-out property may remain visible with booking disabled. Remove unrestricted activation paths when switching over. Admins can suspend or request a fresh check. Appeals do not bypass evidence requirements.

Send reminders 30, 7 and 1 day before expiry. Check validity at request time even if the scheduler is late. Pause affected listings on revocation, ownership change or expiry. Preserve resident access to receipts, messages and support. For a changed owner, recheck all dependent properties.

## Proposed persistence model

Today [lib/db.py](../backend/lib/db.py) stores application documents in PostgreSQL JSONB with separate password and session tables. The following is a logical target. Introduce typed tables first for records that require concurrency or uniqueness guarantees.

```mermaid
erDiagram
    ACCOUNT ||--o{ PROPERTY : operates
    ACCOUNT ||--o{ VERIFICATION : submits
    PROPERTY o|--o{ VERIFICATION : scopes
    VERIFICATION ||--o{ EVIDENCE : references
    VERIFICATION ||--o{ CHECK_RESULT : records
    PROPERTY ||--o{ ROOM : contains
    ROOM ||--o{ BED : contains
    BED ||--o{ ALLOCATION : reserves
    ACCOUNT ||--o{ BOOKING : requests
    BOOKING ||--o{ ALLOCATION : holds
    BOOKING ||--o| STAY : creates
    BOOKING ||--o{ AGREEMENT : versions
    BOOKING ||--o{ INVOICE : incurs
    INVOICE ||--o{ PAYMENT_ATTEMPT : tracks
    PAYMENT_ATTEMPT ||--o{ REFUND : reverses
    PAYMENT_ATTEMPT ||--o{ LEDGER_ENTRY : posts
    STAY ||--o{ COMPLAINT : receives
```

- **Verification** stores owner ID, optional property ID, revision, policy ID, status and expiry. Enforce one current revision per subject. Store object references and digests separately from display data.
- **Allocation** stores bed ID, booking ID, half-open stay interval, state and hold deadline. Use a PostgreSQL exclusion constraint on bed equality and overlapping intervals for held or occupied rows. Release expired rows transactionally before attempting allocation. Index by property, date and status.
- **Invoice** snapshots currency, itemized amounts in minor units, tax treatment, policy version and due date. Enforce one rent invoice per stay and billing period, including paid invoices. Enforce one stay per booking and one posted provider event per provider and event ID.
- **Ledger** groups balanced entries by transaction and currency. Separate deposits, owner payable, platform fees and refunds. Reverse entries instead of editing posted history. Reconcile daily with provider reports.
- **Outbox** stores event ID, aggregate ID, version, payload reference, attempt count and next attempt. Write it with the domain change. Workers claim rows with short leases and `SKIP LOCKED`, perform network calls outside locks and deduplicate deliveries.

Backfill stable IDs from JSONB, compare counts, occupied beds and invoice totals, then switch reads behind flags. During transition write both representations in one database transaction. Keep rollback reads until parity and restore tests pass.

## Instant booking proposal

Today [owner approval](../backend/routers/bookings.py) creates a stay and first rent. Keep that mode for request-only properties. For instant bookings, the owner pre-authorizes inventory and terms. Use one allocation service for both paths.

```sequenceDiagram
    participant S as Student
    participant A as FastAPI
    participant D as PostgreSQL
    participant P as Payment provider
    S->>A: Select bed dates and accept quoted terms
    A->>D: Recheck eligibility and reserve for 10 minutes
    alt No bed available
        D-->>A: Conflict
        A-->>S: Offer alternatives
    else Hold created
        A->>P: Create checkout for invoice
        A-->>S: Checkout link and hold deadline
        S->>P: Complete payment
        P->>A: Signed payment event
        A->>D: Deduplicate and lock booking
        alt Valid hold and matching amount
            A->>D: Confirm allocation, post ledger and queue receipt
            A-->>S: Confirmed booking
        else Paid after expiry or lost eligibility
            A->>D: Queue refund and keep bed unavailable to this booking
            A-->>S: Refund pending
        end
    end
```

Capture required agreement acceptances against the same immutable version before checkout. Use an approved signing provider where required. Store the signed artifact and timestamps. Create the stay on confirmed check-in and apply any prepaid rent to its first invoice. Release inventory on cancellation or checkout. A pending refund remains visible until provider confirmation. Route amount or currency mismatches to reconciliation without confirming the booking. Redirects only display server state.

## API changes

All paths below are proposed under `/api`. Authenticate by session, enforce role and resource ownership server-side and protect mutating cookie requests against CSRF. Require an idempotency key for creation and monetary commands. Reusing a key with a different body returns 409.

| Endpoint | Contract |
| --- | --- |
| GET /registration/requirements | City, property type and operator type return supported flag, policy version and evidence list |
| POST /owner/verifications | Subject, consent reference and private file IDs return 202 with case ID and revision |
| GET /owner/verifications/{id} | Return status, redacted reasons, next action and expiry |
| POST /webhooks/verification | Authenticate provider, bind event to current case and enqueue once |
| POST /booking-holds | Property, room type, dates and quote version return 201 with hold ID, total and deadline or 409 for stale inventory |
| POST /booking-holds/{id}/checkout | Validate terms, hold and beneficiary. Return checkout session for the server-calculated invoice |
| POST /bookings/{id}/cancel | Apply recorded cancellation terms, release allocation and return refund reference if due |

Extend existing `/webhook/stripe` and payment status handling with verified signatures, replay protection, amount checks and reconciliation. Keep [TypeScript client](../frontend/src/lib/api.ts) contracts synchronized with FastAPI response models.

## Release tests and operations

| Scenario | Required result |
| --- | --- |
| Owner B requests owner A's document or a KYC ID through the public image route | Deny access. Serve only sanitized public derivatives. Log the access decision |
| Malformed file, malware or mismatch between extension and bytes | Quarantine before parsing. Apply size limits and isolate parsers |
| Provider unavailable, duplicate callback or changed lease during verification | No premature publication. Only current evidence can activate a listing |
| Two students request the last bed concurrently | Exactly one live hold. Repeated requests with the same key return the original result |
| Duplicate payment event, expired hold, partial refund or worker crash | One financial effect per event, no overbooking and a recoverable reconciliation record |
| Production missing provider secrets | Disable affected operations. Reject demo completion and test data creation |

Encrypt evidence, issue short-lived scoped download links and audit access. Keep identifiers, document bodies and signed URLs out of logs. Define deletion schedules by document purpose before accepting uploads, including provider copies and backups. Test deletion with a synthetic case.

CI should run client lint/build, backend tests against temporary PostgreSQL, migration checks and a sandbox registration-to-refund journey. Deploy to staging first. Alert on queue age, unexpected publication, payment mismatch and inventory conflicts. On failure disable new publication or checkout independently, preserve existing stays and replay pending events after recovery. Test database restoration before rollout.
