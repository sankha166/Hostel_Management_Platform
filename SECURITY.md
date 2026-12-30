# Security and private data

Report suspected exposure privately to the repository maintainers. Use GitHub's private vulnerability reporting option if enabled. Provide the affected component, release, expected behavior, observed result and a minimal example using test accounts. Keep credentials and personal records out of public issues.

## Development and deployment

- Store secrets in backend environment variables or the deployment secret manager. Keep `.env`, database exports, receipt PDFs, uploaded IDs and browser recordings out of Git. Frontend `VITE_*` variables are public.
- Check role, record ownership and the permitted purpose on the server for every private file. Treat IDs and receipt QR links as references. Use authenticated downloads and preserve private cache policies.
- Use separate credentials and databases for development, staging and production. Limit access to production data, backups and deployment settings. Never test payment mutations against a customer's live account.
- Review provider credentials and signing secrets after moving integrations. Remove unused deployment variables, webhooks and third-party app permissions after checking dependencies.

## If a credential appears in source

Revoke or rotate the exposed credential at the issuer, replace it in each authorized environment and review provider activity. Removing a file from the current branch leaves older commits, forks and clones intact. Coordinate any history cleanup with repository maintainers. Preserve an incident timeline without copying secrets.

For stored content, use the [media inventory and recovery procedure](docs/storage.md). For releases, see [operations](docs/operations.md).
