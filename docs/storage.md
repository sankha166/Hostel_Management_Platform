# File and media storage

[Project](../README.md) · [Operations](operations.md) · [Security](../SECURITY.md)

The running API uses the PostgreSQL database identified by its **server-side** `DATABASE_URL`. A local URL and a deployed URL can point to different databases. Check the hostname and database name in the deployment dashboard privately. Never paste the connection string into an issue or screenshot.

| Content | Location | How it is served |
| --- | --- | --- |
| Interface images, icons and bank marks | [Public assets](../frontend/public) and [collection icons](../frontend/src/assets/collection) | Built into the frontend deployment. Keep private files out of these folders. |
| Property photos, KYC, property proofs and complaint photos | PostgreSQL `rn_file_objects.content` holds the bytes. The `files` collection in `rn_documents` holds metadata and access references. | Public listing images use `/api/public/images/{id}`. Private documents and reports use scoped endpoints. |
| Admission documents, payment proof, manual receipts and uploaded attachments | `rn_file_objects`, linked by file ID from the relevant application records | FastAPI looks up the submitting student, owner or applicable record permissions before delivering content. |
| Settings avatars, saved owner signatures, receipt logos and account QR images | JSONB in `rn_documents`, including `profile_pictures`, `owner_payment_signatures`, property settings and `collection_accounts` | Delivered through application endpoints. Settings avatars use a token URL with a signed-in session. |
| Generated receipt and agreement PDFs | Rendered from current records by [PDF helpers](../backend/lib/pdfgen.py) and [receipt renderer](../backend/lib/receipts.py) | Generated on request. An emailed attachment also passes through the configured email provider. |
| Demo and fallback photos | Some references are external URLs, including Unsplash | The browser requests them from their source. Database backups preserve URLs only. |

The upload limit in the binary table is 8 MiB per object. Individual endpoints can impose smaller limits, image dimensions or format restrictions. The API does not need a persistent local uploads directory.

## Public listing images

New property photos are stored as optimized WebP files up to 1600 pixels on the longest side. The API strips metadata and rejects animated images or photos over 24 megapixels. Retain original source photographs separately if needed. A smaller 600-pixel version, when useful, goes into `rn_listing_previews` in the same transaction. Include this table in storage estimates and backups. The first card request for an older public photo above 128 KiB generates and stores a smaller preview when possible. The original remains available. If the preview cannot be stored, the response can still use the generated image.

For older uploads, run `python prepare_previews.py` from `backend` after startup to count public images above 32 KiB without a preview. After checking the target database, backup and free space, run `python prepare_previews.py --apply` off peak. This adds only smaller copies, processes one image at a time and skips private or deleted files. Existing full-size images remain unchanged. Previously cached copies may remain visible until expiry.

See [Cloudflare photo delivery](cloudflare.md) for the optional public cache. Private files continue to use their existing access checks.

## Check an existing database

Before replacing an installation that stored files elsewhere, take a database backup and retain authorized exports of the original bytes. Run the following from `backend` against the intended database with the application tables already initialized.

```bash
python import_media.py
```

This read-only check lists active `files` IDs missing matching bytes. It exits with status 1 when files remain. It does not check every attachment reference or external image URL. Keep its output private. An old path or ID alone cannot restore content.

To restore missing records, obtain the original files from your own backup or authorized export. In a private directory outside the repository, name each original file by its exact UUID without an extension. Verify the mapping from the export before importing. Size and media type checks alone cannot prove a file's identity.

```bash
python import_media.py --directory /private/export --apply
python import_media.py
```

The importer checks file IDs, signatures, declared media type and known size. Each successful insert and metadata change commits together. Existing bytes and deleted records are skipped. Resolve any remaining IDs before rollout. Verify a public photo, a private document and denial of access from a different account on a restored copy.

## Backup and recovery

Back up the entire PostgreSQL database, including binary objects, JSONB, passwords and session tables. Protect backups like production data. Use a private test database to rehearse restores with email, scheduled jobs and checkout disabled. Compare row counts and sample authorized downloads. Do not commit database dumps, raw exports or credentials.

```sql
SELECT count(*) AS objects,
       pg_size_pretty(coalesce(sum(octet_length(content)), 0)::bigint) AS media_bytes
FROM rn_file_objects;
```

This query counts binary content only. Allow additional space for JSONB images, indexes and retained backups.
