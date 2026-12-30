# Contributing to Residential Nexus

Start with [local setup](README.md#run-locally) and the [design guide](design.md). Work on a feature branch and review the diff before merging. Keep request models, TypeScript types and user-visible states in sync. Use npm and commit `frontend/package-lock.json` when dependencies change.

## Automated checks

Run these from the repository root with the backend virtual environment active. Use an empty disposable PostgreSQL database. The test runner uses `KYC_TEST_DATABASE_URL` for integration tests and disables provider credentials. Omitting it skips database workflows.

```bash
cd frontend
npm ci
npm run lint
npm test
npm run build
cd ../backend
python -m pip install -r requirements-stripe.txt
KYC_TEST_DATABASE_URL=postgresql://localhost/hostel_test python -m pytest -q
```

In PowerShell, set `$env:KYC_TEST_DATABASE_URL` to your test connection string before running `python -m pytest -q`. Include the Stripe dependency for checkout tests. Provider tests use simulated responses.

## Browser checks

Use separate owner and student sessions with synthetic documents. Check both light and dark appearances at a phone width and a laptop width.

- Open Tenants and invite a registered student. Switch between deferred assignment and a reserved bed. Check custom room rates, vacant beds, empty inventory and the displayed deposit.
- Try both survey policies. Verify an incomplete profile blocks acceptance and that the owner can review only an authorized submission. Resubmit after review and confirm the owner must review again.
- Allocate the last bed. A second allocation must fail. Confirm first rent and any deposit appear once after allocation.
- Collect cash and verify the tenant sees paid status. Test both generated PDFs and a manual receipt uploaded later. Try the same download as an unrelated account.
- Check profile photos, property images, report attachments, public search and sign-out. Scroll dialogs with the keyboard and confirm action buttons remain reachable.

## Review checklist

Include the behavior change, affected roles, test results and any deployment settings or migration steps. Use synthetic examples for screenshots. Update [operations](docs/operations.md), [storage](docs/storage.md) and the [design reference](design.md) when the corresponding behavior changes.
