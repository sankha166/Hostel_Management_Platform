"""All Pydantic models — the single Python source of truth mirrored by
frontend/src/lib/types.ts (keep both in the same edit)."""

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator


def new_id() -> str:
    import uuid
    return str(uuid.uuid4())


# ---- profile / auth ---------------------------------------------------------

class Profile(BaseModel):
    user_id: str
    role: str = "student"
    full_name: str = ""
    email: str = ""
    phone: str = ""
    avatar_url: str = ""
    env: str = "preview"
    joined_at: str | None = None
    bootstrapped_at: str | None = None
    # student fields
    college: str = ""
    course: str = ""
    dob: str = ""
    gender: str = ""
    aadhaar: str = ""
    address: str = ""
    city: str = ""
    guardian_name: str = ""
    guardian_phone: str = ""
    medical_notes: str = ""
    blood_group: str = ""
    state: str = ""
    district: str = ""
    pincode: str = ""
    institute_type: str = ""
    study_year: str = ""
    college_address: str = ""
    college_city: str = ""
    college_state: str = ""
    college_district: str = ""
    college_pincode: str = ""
    guardian_relation: str = ""
    alternate_name: str = ""
    alternate_phone: str = ""
    alternate_relation: str = ""
    # owner fields
    business_name: str = ""
    business_address: str = ""
    upi_id: str = ""
    kyc_status: Literal["none", "draft", "pending", "verified", "rejected"] = "none"


class BootstrapIn(BaseModel):
    full_name: str = ""
    phone: str = ""
    avatar_url: str = ""
    role: Literal["student", "owner"] = "student"


class ProfileUpdate(BaseModel):
    full_name: str | None = None
    phone: str | None = None
    avatar_url: str | None = None
    college: str | None = None
    course: str | None = None
    dob: str | None = None
    gender: str | None = None
    aadhaar: str | None = None
    address: str | None = None
    city: str | None = None
    guardian_name: str | None = None
    guardian_phone: str | None = None
    medical_notes: str | None = Field(None, max_length=1000)
    blood_group: str | None = Field(None, max_length=120)
    state: str | None = Field(None, max_length=120)
    district: str | None = Field(None, max_length=120)
    pincode: str | None = Field(None, max_length=120)
    institute_type: str | None = Field(None, max_length=120)
    study_year: str | None = Field(None, max_length=120)
    college_address: str | None = Field(None, max_length=350)
    college_city: str | None = Field(None, max_length=120)
    college_state: str | None = Field(None, max_length=120)
    college_district: str | None = Field(None, max_length=120)
    college_pincode: str | None = Field(None, max_length=120)
    guardian_relation: str | None = Field(None, max_length=120)
    alternate_name: str | None = Field(None, max_length=120)
    alternate_phone: str | None = Field(None, max_length=120)
    alternate_relation: str | None = Field(None, max_length=120)
    business_name: str | None = None
    business_address: str | None = None
    upi_id: str | None = None


class MeResponse(BaseModel):
    bootstrapped: bool
    profile: Profile


# ---- properties & rooms -----------------------------------------------------

PropertyType = Literal["hostel", "pg", "coliving", "apartment"]
PropertyStatus = Literal["pending_review", "active", "suspended", "rejected"]


class RoomCategory(BaseModel):
    @field_validator("label", check_fields=False)
    @classmethod
    def category_name(cls,value):
        if value.strip() in ("*","__proto__","constructor","toString","single","double","triple"):
            raise ValueError("Choose a distinct custom type name")
        return value.strip()

class RoomConfig(RoomCategory):
    """One room category the owner offers; rooms are generated from it on create."""
    room_type: Literal["single", "double", "triple", "custom"]
    label: str = Field(default="",max_length=40)
    beds_per_room: int = Field(ge=1, le=8)
    rooms_count: int = Field(ge=1, le=200)
    price: float = Field(gt=0,le=10000000,allow_inf_nan=False)
    price_max: float | None = None  # optional custom price range upper bound


class PropertyDocs(BaseModel):
    ownership_doc: str = ""   # property paper / sale deed / rent agreement (file id)
    business_doc: str = ""    # GST certificate or trade licence (file id)
    noc_doc: str = ""         # optional fire / municipal NOC


class Property(BaseModel):
    id: str = Field(default_factory=new_id)
    owner_id: str
    owner_name: str = ""
    name: str
    type: PropertyType = "hostel"
    recommended_for: Literal["students", "working_professionals", "both"] = "students"
    city: str
    state: str = ""
    district: str = ""
    pincode: str = ""
    landmark: str = ""
    address: str = ""
    lat: float | None = None
    lng: float | None = None
    maps_url: str = ""
    description: str = ""
    amenities: list[str] = []
    images: list[str] = []
    rating: float = 4.5
    reviews_count: int = 0
    base_price: float = 0
    gender_policy: Literal["any", "male", "female"] = "any"
    meals_available: bool = True
    contact_name: str = ""
    contact_phone: str = ""
    contact_email: str = ""
    room_configs: list[RoomConfig] = []
    docs: PropertyDocs = Field(default_factory=PropertyDocs)
    status: PropertyStatus = "pending_review"
    review_note: str = ""
    seed: bool = False
    created_at: str | None = None
    submitted_at: str | None = None
    reviewed_at: str | None = None


class PropertyIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    type: PropertyType = "hostel"
    recommended_for: Literal["students", "working_professionals", "both"] = "students"
    city: str = Field(min_length=2)
    state: str = ""
    district: str = ""
    pincode: str = ""
    landmark: str = ""
    address: str = ""
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    maps_url: str = ""
    description: str = ""
    amenities: list[str] = []
    images: list[str] = Field(default_factory=list, max_length=12)
    base_price: float = 0
    gender_policy: Literal["any", "male", "female"] = "any"
    meals_available: bool = True
    contact_name: str = ""
    contact_phone: str = ""
    contact_email: str = ""
    room_configs: list[RoomConfig] = Field(default_factory=list, max_length=10)
    docs: PropertyDocs = Field(default_factory=PropertyDocs)


class ReviewIn(BaseModel):
    reason: str = Field(default="", max_length=500)


# ---- owner KYC / business verification --------------------------------------

class KycPersonal(BaseModel):
    full_name: str = ""
    dob: str = ""
    gender: str = ""
    phone: str = ""
    alt_phone: str = ""
    whatsapp: str = Field(default="", max_length=30)
    email: str = ""


class KycAddress(BaseModel):
    line1: str = ""
    state: str = ""
    district: str = ""
    city: str = ""
    pincode: str = ""


class KycBusiness(BaseModel):
    host_type: Literal["individual", "registered_business"] = "individual"
    gst_registered: bool = False
    legal_name: str = ""
    brand_name: str = ""
    gstin: str = ""
    trade_license: str = ""
    business_email: str = ""
    operating_since: str = ""
    description: str = ""


class KycIdentity(BaseModel):
    id_type: Literal["aadhaar", "passport", "driving_license", "voter_id"] = "aadhaar"
    id_number: str = ""
    pan_number: str = ""


class KycDocs(BaseModel):
    photo: str = ""         # file ids
    id_proof: str = ""     # legacy combined identity document
    id_proof_front: str = ""
    id_proof_back: str = ""
    pan_card: str = ""
    business_doc: str = ""  # GST certificate (legacy: GST / licence)
    trade_license_doc: str = ""  # optional trade licence / registration proof


class KycIn(BaseModel):
    personal: KycPersonal = Field(default_factory=KycPersonal)
    address: KycAddress = Field(default_factory=KycAddress)
    business: KycBusiness = Field(default_factory=KycBusiness)
    identity: KycIdentity = Field(default_factory=KycIdentity)
    docs: KycDocs = Field(default_factory=KycDocs)


class KycEvent(BaseModel):
    action: Literal["submitted", "verified", "rejected", "profile_updated", "reverification_submitted"]
    at: str
    reason: str = ""


class Kyc(KycIn):
    owner_id: str
    status: Literal["draft", "pending", "verified", "rejected"] = "draft"
    rejection_reason: str = ""
    host_code: str = ""
    submitted_at: str | None = None
    reviewed_at: str | None = None
    updated_at: str | None = None
    consented_at: str | None = None
    history: list[KycEvent] = Field(default_factory=list)
    revision_draft: KycIn | None = None
    revision_updated_at: str | None = None


class OwnerProfileEdit(BaseModel):
    """Only non-verification contact and introduction fields may change directly."""
    model_config = ConfigDict(extra="forbid")
    alt_phone: str = Field(max_length=30)
    whatsapp: str | None = Field(default=None, max_length=30)
    business_email: str = Field(max_length=254)
    description: str = Field(max_length=2000)


class KycRevisionSubmit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    details: KycIn
    consent: bool = False


class FileRef(BaseModel):
    id: str
    url: str
    content_type: str
    size: int
    original_filename: str = ""


class Notification(BaseModel):
    id: str = Field(default_factory=new_id)
    user_id: str
    title: str
    body: str = ""
    link: str = ""
    tone: Literal["info", "success", "warning", "danger"] = "info"
    read: bool = False
    created_at: str | None = None


class Room(BaseModel):
    label: str = ""
    id: str = Field(default_factory=new_id)
    property_id: str
    room_number: str
    room_type: Literal["single", "double", "triple", "custom"] = "double"
    floor: int = 1
    beds_total: int = Field(default=2, ge=1, le=8)
    beds_occupied: int = Field(default=0, ge=0)
    rent_amount: float = Field(gt=0,le=10000000,allow_inf_nan=False)
    amenities: list[str] = []
    status: Literal["active", "maintenance"] = "active"
    created_at: str | None = None


class RoomIn(RoomCategory):
    model_config = ConfigDict(str_strip_whitespace=True)
    label: str = Field(default="", max_length=40)
    status: Literal["active","maintenance"] = "active"
    room_number: str = Field(min_length=1,max_length=25)
    room_type: Literal["single", "double", "triple", "custom"] = "double"
    floor: int = Field(default=1, ge=0, le=30)
    beds_total: int = Field(default=2, ge=1, le=8)
    rent_amount: float = Field(gt=0,le=10000000,allow_inf_nan=False)
    amenities: list[str] = []


# ---- bookings & stays -------------------------------------------------------

class Booking(BaseModel):
    conversation_id: str | None = None
    payment_id:str|None=None
    id: str = Field(default_factory=new_id)
    property_id: str
    property_name: str = ""
    owner_id: str
    student_id: str
    student_name: str = ""
    student_email: str = ""
    room_id: str | None = None
    room_number: str = ""
    room_type_pref: str = ""
    message: str = ""
    move_in_date: str | None = None
    status: Literal["new", "approved", "rejected", "invited", "accepted", "holding"] = "new"
    created_at: str | None = None
    decided_at: str | None = None


class BookingIn(BaseModel):
    priority:bool=False
    category:str|None=None
    expected_rent:float|None=None
    expected_deposit:float|None=None
    property_id: str
    room_id: str | None = None
    message: str = Field(default="",max_length=2000)
    move_in_date: str | None = None


class Stay(BaseModel):
    advance: float = 0
    bed: int | None = None
    signature: str = ""
    resident: dict = {}
    location: dict = {}
    id: str = Field(default_factory=new_id)
    student_id: str
    student_name: str = ""
    owner_id: str
    property_id: str
    property_name: str = ""
    room_id: str | None = None
    room_number: str = ""
    room_type: str = ""
    floor: int = 1
    rent_amount: float = 0
    deposit_amount: float = 0
    check_in: str | None = None
    expected_check_out: str | None = None
    agreement_signed: str | None = None
    status: Literal["active", "notice_given", "checked_out"] = "active"
    created_at: str | None = None


# ---- payments ---------------------------------------------------------------

class Payment(BaseModel):
    period:str=""
    id: str = Field(default_factory=new_id)
    student_id: str
    student_name: str = ""
    owner_id: str
    property_id: str = ""
    property_name: str = ""
    stay_id: str | None = None
    type: Literal["rent", "electricity", "water", "maintenance", "deposit", "mess", "other"] = "rent"
    description: str = ""
    amount: float
    due_date: str
    paid_date: str | None = None
    status: Literal["pending", "paid", "overdue", "waived"] = "pending"
    method: Literal["stripe", "cash", "wallet", "demo", "upi","bank","qr",None] = None
    transaction_id: str | None = None
    rent_month: str = ""
    created_at: str | None = None


class PaymentIn(BaseModel):
    """Owner creates a bill/charge for a tenant."""
    period:str=Field(default="",max_length=48)
    stay_id: str
    type: Literal["rent", "electricity", "water", "maintenance", "deposit", "mess", "other"] = "other"
    description: str = Field(default="",max_length=250)
    amount: float = Field(gt=0,le=10000000,allow_inf_nan=False)
    due_date: str


# ---- complaints -------------------------------------------------------------

class Complaint(BaseModel):
    id: str = Field(default_factory=new_id)
    property_id: str = ""
    property_name: str = ""
    owner_id: str = ""
    student_id: str = ""
    student_name: str = ""
    category: str = "other"
    title: str
    description: str = ""
    priority: Literal["low", "medium", "high", "critical"] = "medium"
    status: Literal["open", "in_progress", "resolved", "closed"] = "open"
    sla_hours: int = 48
    sla_deadline: str | None = None
    sla_breached: bool = False
    resolution_notes: str = ""
    photo_ids: list[str] = []
    created_at: str | None = None
    updated_at: str | None = None


class ComplaintIn(BaseModel):
    title: str
    description: str = ""
    category: str | None = None
    property_id: str | None = None
    photo_ids: list[str] = Field(default_factory=list, max_length=3)


class PhotoUpload(BaseModel):
    id: str
    content_type: str
    size: int


class ComplaintUpdate(BaseModel):
    status: Literal["open", "in_progress", "resolved", "closed"] | None = None
    resolution_notes: str | None = None


# ---- wallet -----------------------------------------------------------------

class WalletTxn(BaseModel):
    id: str = Field(default_factory=new_id)
    student_id: str
    type: Literal["credit", "debit"] = "credit"
    amount: float
    description: str = ""
    ref_type: Literal["topup", "food", "refund", "payment", None] = None
    ref_id: str | None = None
    created_at: str | None = None


class WalletState(BaseModel):
    balance: float
    total_added: float
    total_spent: float
    spent_this_month: float
    transactions: list[WalletTxn]


# ---- messages ---------------------------------------------------------------

class Conversation(BaseModel):
    id: str = Field(default_factory=new_id)
    participants: list[str]
    participant_info: dict[str, Any] = {}
    property_id: str | None = None
    property_name: str = ""
    last_message: str = ""
    last_at: str | None = None
    created_at: str | None = None


class Message(BaseModel):
    id: str = Field(default_factory=new_id)
    conversation_id: str
    sender_id: str
    sender_name: str = ""
    text: str
    created_at: str | None = None


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


class ConversationIn(BaseModel):
    peer_id: str
    property_id: str | None = None


# ---- wishlist ---------------------------------------------------------------

class WishItem(BaseModel):
    id: str = Field(default_factory=new_id)
    student_id: str
    property_id: str
    created_at: str | None = None


# ---- food -------------------------------------------------------------------

class FoodCook(BaseModel):
    id: str = Field(default_factory=new_id)
    name: str
    tagline: str = ""
    avatar_url: str = ""
    cuisine: str = ""
    rating: float = 4.7
    orders_count: int = 0
    delivery_time_mins: int = 30
    city: str = ""


class FoodDish(BaseModel):
    id: str = Field(default_factory=new_id)
    cook_id: str
    name: str
    category: Literal["veg", "nonveg", "snacks", "desserts", "beverages"] = "veg"
    price: float
    veg: bool = True
    image_url: str = ""
    rating: float = 4.6


class OrderItem(BaseModel):
    dish_id: str
    qty: int = Field(default=1, ge=1, le=10)


class FoodOrder(BaseModel):
    id: str = Field(default_factory=new_id)
    student_id: str
    cook_id: str
    cook_name: str = ""
    items: list[dict[str, Any]] = []
    total: float = 0
    status: Literal["placed", "preparing", "out_for_delivery", "delivered", "cancelled"] = "placed"
    payment_method: Literal["wallet", None] = "wallet"
    created_at: str | None = None


class OrderIn(BaseModel):
    cook_id: str
    items: list[OrderItem] = Field(min_length=1)


# ---- smart match ------------------------------------------------------------

class SmartPrefs(BaseModel):
    city: str | None = None
    max_budget: float | None = None
    room_type: str | None = None
    amenities: list[str] = []
    preferred_floor: int | None = None


class Recommendation(BaseModel):
    label:str=""
    deposit_amount:float=0
    quick:bool=False
    property_id: str
    property_name: str
    property_city: str
    property_image: str = ""
    property_rating: float = 4.5
    room_id: str
    room_number: str
    room_type: str
    floor: int
    rent_amount: float
    beds_left: int = 0
    match_percentage: int
    match_breakdown: dict[str, int] = {}
    reasoning: list[str] = []


# ---- stripe payments --------------------------------------------------------

class CheckoutIn(BaseModel):
    payment_id: str | None = None
    wallet_package: str | None = None
    origin_url: str


class CheckoutOut(BaseModel):
    checkout_url: str | None
    session_id: str
    demo: bool = False


# ---- roommate compatibility ---------------------------------------------------

class RoommateProfileIn(BaseModel):
    sleep: Literal["early_bird", "flexible", "night_owl"]
    study: Literal["silent", "music", "group"]
    food: Literal["veg", "eggetarian", "non_veg", "any"]
    cleanliness: Literal["very_tidy", "tidy", "relaxed"]
    noise: Literal["quiet", "moderate", "lively"]


class RoommateProfile(RoommateProfileIn):
    student_id: str
    updated_at: str | None = None


class RoommateMatch(BaseModel):
    avatar_url: str = ""
    first_name: str
    room_number: str
    same_room: bool
    match: int


class CompatPair(BaseModel):
    a_name: str
    a_room: str
    b_name: str
    b_room: str
    same_room: bool
    match: int


class OwnerCompat(BaseModel):
    tenants_total: int
    tenants_with_quiz: int
    pairs: list[CompatPair]
