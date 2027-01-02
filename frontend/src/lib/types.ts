// Hand-written mirrors of backend/models/nexus.py (+ router view shapes). Keep in sync.

export type Role = "admin" | "owner" | "student";

export interface Profile {
  user_id: string;
  role: Role;
  full_name: string;
  email: string;
  phone: string;
  avatar_url: string;
  env: string;
  joined_at: string | null;
  bootstrapped_at: string | null;
  college: string;
  course: string;
  dob: string;
  gender: string;
  aadhaar: string;
  address: string;
  city: string;
  guardian_name: string;
  guardian_phone: string;
  medical_notes: string;
  blood_group?: string;
  state?: string;
  district?: string;
  pincode?: string;
  institute_type?: string;
  study_year?: string;
  college_address?: string;
  college_city?: string;
  college_state?: string;
  college_district?: string;
  college_pincode?: string;
  guardian_relation?: string;
  alternate_name?: string;
  alternate_phone?: string;
  alternate_relation?: string;
  business_name: string;
  business_address: string;
  upi_id: string;
  kyc_status: KycStatus;
}

export type KycStatus = "none" | "draft" | "pending" | "verified" | "rejected";
export type PropertyStatus = "pending_review" | "active" | "suspended" | "rejected";
export type PropertyType = "hostel" | "pg" | "coliving" | "apartment";
export type RecommendedFor = "students" | "working_professionals" | "both";

export interface RoomConfig {
  room_type: "single" | "double" | "triple" | "custom";
  label: string;
  beds_per_room: number;
  rooms_count: number;
  price: number;
  price_max: number | null;
}

export interface PropertyDocs {
  ownership_doc: string;
  business_doc: string;
  noc_doc: string;
}

export interface FileRef {
  id: string;
  url: string;
  content_type: string;
  size: number;
  original_filename: string;
}

export interface KycIn {
  personal: { full_name: string; dob: string; gender: string; phone: string; alt_phone: string; whatsapp?: string; email: string };
  address: { line1: string; state: string; district: string; city: string; pincode: string };
  business: { host_type?: "individual" | "registered_business"; gst_registered?: boolean; legal_name: string; brand_name: string; gstin: string; trade_license: string; business_email: string; operating_since: string; description: string };
  identity: { id_type: "aadhaar" | "passport" | "driving_license" | "voter_id"; id_number: string; pan_number: string };
  docs: { photo: string; id_proof: string; id_proof_front?: string; id_proof_back?: string; pan_card: string; business_doc: string; trade_license_doc?: string };
}

export interface Kyc extends KycIn {
  owner_id: string;
  status: "draft" | "pending" | "verified" | "rejected";
  rejection_reason: string;
  host_code: string;
  submitted_at: string | null;
  reviewed_at: string | null;
  updated_at: string | null;
  consented_at?: string | null;
  history?: { action: "submitted" | "verified" | "rejected" | "profile_updated" | "reverification_submitted"; at: string; reason: string }[];
  revision_draft?: KycIn | null;
  revision_updated_at?: string | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  title: string;
  body: string;
  link: string;
  tone: "info" | "success" | "warning" | "danger";
  read: boolean;
  created_at: string | null;
}

export interface NotificationList {
  stay_counts?: Record<string,number>;
  unread: number;
  items: AppNotification[];
}

export interface MeResponse {
  bootstrapped: boolean;
  profile: Profile;
}

export interface PropertyCard {
  contact_phone?: string;
  contact_whatsapp?: string;
  house_rules?:string[];
  id: string;
  name: string;
  type: PropertyType;
  city: string;
  address: string;
  amenities: string[];
  images: string[];
  rating: number;
  reviews_count: number;
  price_from: number;
  owner_name: string;
  meals_available: boolean;
  gender_policy: "any" | "male" | "female";
  status: PropertyStatus;
  recommended_for: RecommendedFor;
  state: string;
  district: string;
  pincode: string;
  lat: number | null;
  lng: number | null;
  occupancy_types: ("single" | "double" | "triple" | "custom")[];
  beds_available: number;
}

export interface PropertySearchFacets {
  cities: string[];
  amenities: string[];
  occupancy_types: ("single" | "double" | "triple" | "custom")[];
}

export interface PropertySearchResult {
  items: PropertyCard[];
  total: number;
}

export interface PropertyFull extends PropertyCard {
  description: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
  maps_url: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  room_configs: RoomConfig[];
}

export interface Room {
  advance?:number;label?:string; beds?:Record<number,string>; quote?:Quote; deposit_amount?:number; discount?:number;
  id: string;
  property_id: string;
  room_number: string;
  room_type: "single" | "double" | "triple" | "custom";
  floor: number;
  beds_total: number;
  beds_occupied: number;
  beds_left?: number;
  rent_amount: number;
  amenities: string[];
  status: "active" | "maintenance";
  created_at: string | null;
}

export interface PropertyDetail extends PropertyFull {
  reviews?:HostelReview[];
  business_date?:string;
  quick?:boolean;house_rules:string[];
  rooms: (Quote & {label:string;room_type:Room["room_type"];max_price:number;beds_left:number})[];
  occupancy: number;
  owner_id: string;
}

export interface OwnerProperty extends PropertyFull {
  collected:number;due:number;listed:boolean; rules?:Partial<Rules>;
  review_note: string;
  rooms_count: number;
  beds_total: number;
  beds_occupied: number;
  occupancy: number;
}

export interface OwnerPropertyDetail extends OwnerProperty {
  pending_requests?: number;
  rooms: Room[];
  tenants_count: number;
  owner_id: string;
  docs: PropertyDocs;
}

export interface PropertyIn {
  name: string;
  type: PropertyType;
  recommended_for: RecommendedFor;
  city: string;
  state: string;
  district: string;
  pincode: string;
  landmark: string;
  address: string;
  lat: number | null;
  lng: number | null;
  maps_url: string;
  description: string;
  amenities: string[];
  images: string[];
  base_price: number;
  gender_policy: "any" | "male" | "female";
  meals_available: boolean;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  room_configs: RoomConfig[];
  docs: PropertyDocs;
}

export interface RoomIn {
  room_number: string;
  room_type: "single" | "double" | "triple" | "custom";
  floor: number;
  beds_total: number;
  rent_amount: number;
  amenities: string[];
}

export type RoomGroup = Pick<Room, "room_type" | "beds_total" | "rent_amount"> & { label: string };

export interface Booking {
  room_group?: RoomGroup | null;
  survey_required?: boolean;
  survey_pending?: boolean;
  survey_completed?: boolean;
  accepted_at?: string;
  business_date?:string;
  conversation_id?:string; priority?:boolean; deposit_paid?:boolean; submitted?:boolean; stay_id?:string;

  decision?:string;phone?:string;avatar_url?:string;source?:string;payment_id?:string;house_rules?:string[];bed?:number; quote?:Quote;
  id: string;
  property_id: string;
  property_name: string;
  property_city?: string;
  owner_id: string;
  student_id: string;
  student_name: string;
  student_email: string;
  room_id: string | null;
  room_number: string;
  room_type_pref: string;
  message: string;
  move_in_date: string | null;
  status: "new" | "approved" | "rejected" | "invited" | "accepted" | "holding";
  created_at: string | null;
  decided_at: string | null;
}

export interface OwnerLite {
  name: string;
  phone: string;
  email: string;
  avatar_url?: string;
}

export interface HostelReview {rating:number;comment:string;updated_at:string}
export interface RoommateCard {avatar_url?:string;name:string;bed?:number;college?:string;course?:string;study_year?:string}
export interface Stay {
  business_date?:string;
  increases?: {id:string; previous:number;rent:number;mode:"percent"|"amount";value:number;note:string;at:string;document:boolean}[];
  booking_id?:string; original_rent?:number; conversation_id?:string;house_rules?:string[];
  roommates?:RoommateCard[];
  beds?:{bed:number;status:"mine"|"occupied"|"reserved"|"vacant"}[];
  review?:HostelReview|null;

  advance?:number;bed?:number;signature?:string;resident?:{college?:string;course?:string;city?:string;guardian_name?:string;guardian_phone?:string;phone?:string;email?:string;avatar_url?:string;full_name?:string};
  id: string;
  student_id: string;
  student_name: string;
  owner_id: string;
  property_id: string;
  property_name: string;
  property_city?: string;
  room_id: string | null;
  room_number: string;
  room_type: string;
  floor: number;
  rent_amount: number;
  deposit_amount: number;
  check_in: string | null;
  expected_check_out: string | null;
  agreement_signed: string | null;
  status: "active" | "notice_given" | "checked_out";
  pending_dues?: number;
  created_at: string | null;
}

export interface StayView extends Stay {
  property: PropertyCard | null;
  owner: OwnerLite;
}

export type PaymentType = "rent" | "electricity" | "water" | "maintenance" | "deposit" | "mess" | "other";

export interface Payment {
  reminder_date?: string;
  review_id?: string;
  proof_file?: string | null;
  invoice_file?: string;
  student_note?: string;
  approval_file?: string;
  approval_method?: "saved" | "drawn" | "confirmed";
  approval_id?: string;
  cash_collection_requested?: string | null;
  approved_at?: string;
  approver_name?: string;
  room_number?: string;
  bed?: number | null;
  avatar_url?:string;period?:string;review_pending?:boolean;review_reference?:string;review_method?:string;review_note?:string;account_label?:string;review_at?:string;
  manual?:boolean;receipt_file?:string;cash_request?:string;signature?:string;
  id: string;
  student_id: string;
  student_name: string;
  owner_id: string;
  property_id: string;
  property_name: string;
  stay_id: string | null;
  type: PaymentType;
  description: string;
  amount: number;
  due_date: string;
  paid_date: string | null;
  status: "pending" | "paid" | "overdue" | "waived";
  method: "stripe" | "cash" | "wallet" | "demo" | "upi" | "bank" | "qr" | null;
  transaction_id: string | null;
  rent_month: string;
  days_until_due?: number;
  created_at: string | null;
}

export interface Complaint {
  id: string;
  property_id: string;
  property_name: string;
  owner_id: string;
  student_id: string;
  student_name: string;
  category: string;
  title: string;
  description: string;
  priority: "low" | "medium" | "high" | "critical";
  status: "open" | "in_progress" | "resolved" | "closed";
  sla_hours: number;
  sla_deadline: string | null;
  sla_breached: boolean;
  resolution_notes: string;
  photo_ids: string[];
  created_at: string | null;
  updated_at: string | null;
}

export interface PhotoUpload {
  id: string;
  content_type: string;
  size: number;
}

export interface RoommateProfileIn {
  sleep: "early_bird" | "flexible" | "night_owl";
  study: "silent" | "music" | "group";
  food: "veg" | "eggetarian" | "non_veg" | "any";
  cleanliness: "very_tidy" | "tidy" | "relaxed";
  noise: "quiet" | "moderate" | "lively";
}

export interface RoommateProfile extends RoommateProfileIn {
  student_id: string;
  updated_at: string | null;
}

export interface RoommateMatch {
  avatar_url?: string;
  first_name: string;
  room_number: string;
  same_room: boolean;
  match: number;
}

export interface CompatPair {
  a_name: string;
  a_room: string;
  b_name: string;
  b_room: string;
  same_room: boolean;
  match: number;
}

export interface OwnerCompat {
  tenants_total: number;
  tenants_with_quiz: number;
  pairs: CompatPair[];
}

export interface WalletTxn {
  id: string;
  student_id: string;
  type: "credit" | "debit";
  amount: number;
  description: string;
  ref_type: "topup" | "food" | "refund" | "payment" | null;
  ref_id: string | null;
  created_at: string | null;
}

export interface WalletState {
  balance: number;
  total_added: number;
  total_spent: number;
  spent_this_month: number;
  transactions: WalletTxn[];
}

export interface ConversationView {
  peer_avatar_url?:string;
  city?:string;thumbnail?:string;last_id?:string;unread?:boolean;available?:boolean;sent_by_me?:boolean;
  id: string;
  peer_id: string;
  peer_name: string;
  peer_role: string;
  property_id: string | null;
  property_name: string;
  last_message: string;
  last_at: string | null;
}

export interface Message {
  event?:boolean;
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_name: string;
  text: string;
  created_at: string | null;
}

export interface FoodCook {
  id: string;
  name: string;
  tagline: string;
  avatar_url: string;
  cuisine: string;
  rating: number;
  orders_count: number;
  delivery_time_mins: number;
  city: string;
}

export interface FoodDish {
  id: string;
  cook_id: string;
  cook_name?: string;
  cook_avatar?: string;
  name: string;
  category: "veg" | "nonveg" | "snacks" | "desserts" | "beverages";
  price: number;
  veg: boolean;
  image_url: string;
  rating: number;
}

export interface FoodCategory {
  id: string;
  label: string;
  emoji: string;
}

export interface FoodOrder {
  id: string;
  student_id: string;
  cook_id: string;
  cook_name: string;
  items: { dish_id: string; name: string; qty: number; price: number }[];
  total: number;
  status: "placed" | "preparing" | "out_for_delivery" | "delivered" | "cancelled";
  payment_method: "wallet" | null;
  created_at: string | null;
}

export interface Recommendation {
  label:string;
  deposit_amount:number;quick:boolean;
  property_id: string;
  property_name: string;
  property_city: string;
  property_image: string;
  property_rating: number;
  room_id: string;
  room_number: string;
  room_type: string;
  floor: number;
  rent_amount: number;
  beds_left: number;
  match_percentage: number;
  match_breakdown: Record<string, number>;
  reasoning: string[];
}

export interface CheckoutOut {
  checkout_url: string | null;
  session_id: string;
  demo: boolean;
}

export interface PaymentStatus {
  session_id: string;
  status: string;
  payment_status: string;
}

export interface RevenuePoint {
  month: string;
  revenue: number;
}

export interface OwnerDashboard {
  total_properties: number;
  total_rooms: number;
  beds_total: number;
  beds_occupied: number;
  occupancy: number;
  monthly_revenue: number;
  expected_monthly: number;
  outstanding: number;
  revenue_series: RevenuePoint[];
  recent_requests: Booking[];
  recent_payments: Payment[];
  room_overview: { type: string; count: number; avg_rent: number; occupancy: number }[];
  open_complaints: number;
  total_tenants: number;
  properties_active: number;
  properties_pending: number;
  rooms_occupied: number;
  total_revenue: number;
  due_revenue: number;
  overdue_revenue: number;
  revenue_growth: number;
  pending_requests: number;
  property_summary: OwnerPropertySummary[];
  recent_activity: ActivityItem[];
}

export interface OwnerPropertySummary {
  id: string;
  name: string;
  city: string;
  state: string;
  image: string;
  status: PropertyStatus;
  rooms_count: number;
  beds_total: number;
  beds_occupied: number;
  occupancy: number;
  price_from: number;
  tenants: number;
}

export interface ActivityItem {
  avatar_url?: string;
  student_id?: string; property_id?: string; stay_id?: string;
  kind: "booking" | "complaint" | "payment" | "checkin";
  title: string;
  subtitle: string;
  detail: string;
  status: string;
  at: string;
}

export interface StudentDashboard {
  stay: (Stay & { property: PropertyCard | null; owner: OwnerLite }) | null;
  next_due: {
    cash_request?: boolean;review_note?:string;review_pending?:boolean;
    id: string;
    amount: number;
    due_date: string;
    days_remaining: number;
    rent_month: string;
    status: string;
  } | null;
  pending_bills: Payment[];
  recent_payments: Payment[];
  wallet_balance: number;
  unread_messages: number;
  due_anchor?: string;
}

export interface AdminUser {
  avatar_url?: string;
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  joined_at: string;
  env: string;
  role: Role;
}

export interface AdminStats {
  overdue_payments: number;
  users_total: number;
  users_by_role: Record<string, number>;
  properties_total: number;
  properties_active: number;
  properties_pending: number;
  kyc_pending: number;
  rooms_total: number;
  beds_total: number;
  beds_occupied: number;
  occupancy: number;
  revenue_series: RevenuePoint[];
  collected_total: number;
  pending_payments: number;
  bookings: { total: number; new: number; approved: number; rejected: number };
  complaints: { total: number; open_only: number; open: number; resolved: number };
  recent_bookings: Booking[];
  recent_complaints: Complaint[];
  recent_users: { user_id: string; avatar_url?: string; full_name: string; email: string; role: Role; joined_at: string }[];
}

export interface AdminProperty {
  id: string;
  name: string;
  type: string;
  city: string;
  state: string;
  district: string;
  pincode: string;
  address: string;
  owner_name: string;
  owner_id: string;
  rating: number;
  status: PropertyStatus;
  created_at: string;
  submitted_at: string | null;
  review_note: string;
  maps_url: string;
  contact_phone: string;
  lat: number | null;
  lng: number | null;
  images: string[];
  docs: Partial<PropertyDocs>;
  beds_total: number;
  rooms_count: number;
  occupancy: number;
}

export interface Quote {discount_target?:"rent"|"deposit";rent_amount:number; deposit_amount:number; discount:number}
export interface ReceiptStyle {brand:string;gst:string;footer:string;color:string;method:boolean;category:boolean;logo:string;manual:boolean}
export interface Rules {auto_verify:boolean;house_rules:string[];quick:boolean;reminders:boolean;offers:Record<string,{target?:"rent"|"deposit";start:string;end:string;percent:number}>;deposits:Record<string,number>;receipt:ReceiptStyle}
