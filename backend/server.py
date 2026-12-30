from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter, Request
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# PostgreSQL connection
from lib.db import db
from lib.owner_files import UPLOAD_API_VERSION, configured_storage_backend


# Startup runs before the yield, shutdown after it. Add your own setup/teardown here.
@asynccontextmanager
async def lifespan(app: FastAPI):
    await db.open()
    try:
        mode = configured_storage_backend()
        if mode != "postgres":
            raise RuntimeError("Set OWNER_FILE_STORAGE=postgres. Import any external files before switching.")
        logging.getLogger(__name__).info("Upload API %s uses PostgreSQL", UPLOAD_API_VERSION)
        if os.environ.get("SEED_DEMO_DATA", "false").lower() == "true" \
                and await db.properties.count_documents({"seed": True}) == 0:
            from seed import main as seed_demo_data
            await seed_demo_data()
        yield
    finally:
        await db.close()


# Create the main app without a prefix
app = FastAPI(title="Residential Nexus API", lifespan=lifespan)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"service": "Residential Nexus API", "health": "/api/health"}


@api_router.get("/health")
async def health():
    # A public, non-sensitive marker for checking that Vite reaches the current API.
    return {"status": "ok", "service": "residential-nexus", "upload_api": UPLOAD_API_VERSION, "student_documents_api": 2, "report_photos": "postgres-v1"}


# App routers — every route hangs off a router folded into api_router above the final include
from routers import (admin, auth, cron, kyc, notifications, roommates, bookings, complaints, dashboards, food, me,
                     messages, payments, properties, rooms, smart_match,
                     stays, wallet, wishlist)

from routers import operations, admission, activity
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(properties.router)
api_router.include_router(rooms.router)
api_router.include_router(operations.router)
api_router.include_router(admission.router)
api_router.include_router(bookings.router)
api_router.include_router(stays.router)
api_router.include_router(payments.router)
api_router.include_router(complaints.router)
api_router.include_router(wallet.router)
api_router.include_router(wishlist.router)
api_router.include_router(messages.router)
api_router.include_router(food.router)
api_router.include_router(smart_match.router)
api_router.include_router(dashboards.router)
api_router.include_router(activity.router)
api_router.include_router(admin.router)
api_router.include_router(roommates.router)
api_router.include_router(cron.router)
api_router.include_router(kyc.router)
api_router.include_router(notifications.router)

# Include the routers in the main app
app.include_router(api_router)

allowed_origins = {
    origin.strip()
    for origin in os.environ.get("CORS_ORIGINS", "").split(",")
    if origin.strip()
}


@app.middleware("http")
async def validate_mutation_origin(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        fetch_site = request.headers.get("sec-fetch-site")
        if (origin and origin not in allowed_origins) or (not origin and fetch_site == "cross-site"):
            return JSONResponse(status_code=403, content={"detail": "Cross-origin request rejected"})
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=sorted(allowed_origins),
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)
