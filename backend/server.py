from contextlib import asynccontextmanager
from fastapi import FastAPI, APIRouter, Request
from fastapi.responses import JSONResponse
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List
import uuid
from datetime import datetime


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
        if mode not in ("postgres", "emergent"):
            raise RuntimeError("OWNER_FILE_STORAGE must be postgres or emergent")
        logging.getLogger(__name__).info("Owner upload API %s; storage=%s", UPLOAD_API_VERSION, mode)
        if mode == "emergent" and not os.environ.get("EMERGENT_LLM_KEY", "").strip():
            logging.getLogger(__name__).warning("Managed storage credentials are missing; local uploads should use OWNER_FILE_STORAGE=postgres")
        if os.environ.get("SEED_DEMO_DATA", "false").lower() == "true" \
                and await db.properties.count_documents({"seed": True}) == 0:
            from seed import main as seed_demo_data
            await seed_demo_data()
        yield
    finally:
        await db.close()


# Create the main app without a prefix
app = FastAPI(lifespan=lifespan)

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")


# Define Models
class StatusCheck(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    client_name: str
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class StatusCheckCreate(BaseModel):
    client_name: str

# Add your routes to the router instead of directly to app
@api_router.get("/")
async def root():
    return {"message": "Hello World"}

@api_router.get("/health")
async def health():
    # A public, non-sensitive marker for checking that Vite reaches the current API.
    return {"status": "ok", "service": "residential-nexus", "upload_api": UPLOAD_API_VERSION, "student_documents_api": 2, "report_photos": "postgres-v1"}

@api_router.post("/status", response_model=StatusCheck)
async def create_status_check(input: StatusCheckCreate):
    status_dict = input.model_dump()
    status_obj = StatusCheck(**status_dict)
    _ = await db.status_checks.insert_one(status_obj.model_dump())
    return status_obj

@api_router.get("/status", response_model=List[StatusCheck])
async def get_status_checks():
    status_checks = await db.status_checks.find().to_list(1000)
    return [StatusCheck(**status_check) for status_check in status_checks]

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
