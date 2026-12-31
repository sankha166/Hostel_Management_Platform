"""Keep test collection and integration fixtures off the developer's normal database."""

import os

# The shared db instance is created when routers are imported during collection.
# Integration tests use a dedicated disposable database or skip without one.
os.environ["DATABASE_URL"] = os.getenv("KYC_TEST_DATABASE_URL") or "postgresql://localhost:1/no_database"
os.environ.update(APP_ENV="test", SEED_DEMO_DATA="false", OWNER_FILE_STORAGE="postgres",
                  STRIPE_API_KEY="", STRIPE_WEBHOOK_SECRET="", RESEND_API_KEY="",
                  RESET_BREVO_API_KEY="", RESET_MAILPIT="false")
