export type BookingMode = "approve" | "auto";
export type WorkMode = "mobile" | "premises" | "both";
export type Plan = "trial" | "starter" | "pro" | "growth" | "cancelled";

export type Business = {
  id: string;
  owner_id: string;
  name: string;
  business_type: string;
  /** What they do, in their words, e.g. "Tiler". Null for businesses set up before trades existed. */
  trade?: string | null;
  /** Older rows may not have it yet; treat missing as worked out from the travel radius. */
  work_mode?: WorkMode;
  owner_name: string | null;
  owner_mobile: string | null;
  timezone: string;
  home_postcode: string | null;
  home_lat: number | null;
  home_lng: number | null;
  travel_radius_miles: number;
  buffer_minutes: number;
  min_notice_hours: number;
  max_days_ahead: number;
  slot_step_minutes: number;
  booking_mode: BookingMode;
  agent_enabled: boolean;
  agent_name: string;
  faqs: string | null;
  cancellation_policy: string | null;
  plan: Plan;
  /** Day-before reminders to customers. Missing on rows from before migration 0004. */
  reminders_enabled?: boolean;
  first_booking_at: string | null;
  onboarding_complete: boolean;
  created_at: string;
};

export type Service = {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  price_from_pence: number | null;
  price_to_pence: number | null;
  price_note: string | null;
  deposit_pence: number;
  questions: string[];
  active: boolean;
  sort: number;
};

export type WorkingHoursRow = {
  id: string;
  business_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
};

export type Customer = {
  id: string;
  business_id: string;
  name: string | null;
  phone: string | null;
  wa_id: string | null;
  postcode: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  notes: string | null;
  created_at: string;
};

export type BookingStatus = "pending" | "confirmed" | "cancelled" | "completed" | "no_show";

export type Booking = {
  id: string;
  business_id: string;
  customer_id: string | null;
  service_id: string | null;
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  source: "whatsapp" | "test" | "manual" | "sms" | "voice" | "web";
  created_by: "agent" | "owner";
  postcode: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  job_details: string | null;
  deposit_status: "none" | "requested" | "paid" | "refunded";
  conversation_id: string | null;
  created_at: string;
};

export type Channel = "whatsapp" | "test" | "sms" | "voice";

export type Conversation = {
  id: string;
  business_id: string;
  customer_id: string | null;
  channel: Channel;
  external_id: string;
  agent_paused: boolean;
  status: "open" | "needs_owner" | "closed";
  last_message_at: string;
  last_inbound_at: string | null;
  created_at: string;
};

export type Message = {
  id: string;
  business_id: string;
  conversation_id: string;
  direction: "in" | "out";
  author: "customer" | "agent" | "owner" | "system";
  body: string;
  wa_message_id: string | null;
  meta: Record<string, unknown>;
  created_at: string;
};

export type Handover = {
  id: string;
  business_id: string;
  conversation_id: string | null;
  reason: string;
  summary: string | null;
  urgent: boolean;
  resolved_at: string | null;
  created_at: string;
};

export type WhatsAppAccount = {
  business_id: string;
  waba_id: string | null;
  phone_number_id: string;
  display_phone: string | null;
  verified_name: string | null;
  coexistence: boolean;
  status: "connected" | "error" | "disconnected";
  last_error: string | null;
  connected_at: string;
};
