export type BookingMode = "approve" | "auto";
export type WorkMode = "mobile" | "premises" | "both";
/** Where a service happens, for businesses that work both ways (migration 0007). */
export type ServiceLocation = "any" | "customer" | "business";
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
  /** Face picked for the assistant (see src/lib/avatars.ts); added in 0010. */
  agent_avatar?: string | null;
  /** The business logo in the public business-logos bucket, and whether new customers get the welcome card (0016). */
  logo_path?: string | null;
  logo_updated_at?: string | null;
  wa_welcome_card?: boolean;
  /** Public page boshup.kai-teq.com/b/<slug>, on by default, with an optional intro (0018). */
  slug?: string | null;
  page_enabled?: boolean;
  page_intro?: string | null;
  faqs: string | null;
  cancellation_policy: string | null;
  plan: Plan;
  /** Day-before reminders to customers. Missing on rows from before migration 0004. */
  reminders_enabled?: boolean;
  first_booking_at: string | null;
  /** When they first picked a paid plan; set by the database (0027). */
  first_subscribed_at?: string | null;
  onboarding_complete: boolean;
  // Billing (migration 0005). Only the server changes these.
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  subscription_status?: string | null;
  current_period_end?: string | null;
  cancel_at_period_end?: boolean;
  // Business checks (migration 0005).
  legal_type?: "sole_trader" | "partnership" | "limited" | null;
  company_number?: string | null;
  company_name?: string | null;
  company_status?: string | null;
  company_checked_at?: string | null;
  owner_mobile_verified_at?: string | null;
  // Automations, on by default; words come from the trade (migration 0005).
  checklist_enabled?: boolean;
  feedback_enabled?: boolean;
  aftercare_enabled?: boolean;
  reminder_note?: string | null;
  job_checklist?: string[] | null;
  feedback_questions?: string[] | null;
  aftercare_message?: string | null;
  // Batch 1 (migration 0008).
  google_review_url?: string | null;
  /** Penny: VAT registered already, and the share of money in to put aside for tax (0021). */
  vat_registered?: boolean;
  tax_pot_pct?: number | null;
  /** JobQuote: on by default, how long quotes stand, and a standard line for each one (0024). */
  quotes_enabled?: boolean;
  quote_valid_days?: number;
  quote_note?: string | null;
  owner_wa_last_inbound_at?: string | null;
  /** The owner can text their business number to talk to Jo (migration 0009, off by default). */
  owner_whatsapp_chat?: boolean;
  // Trust and safety (migration 0006). Only KAI-TEQ changes these.
  whatsapp_off_at?: string | null;
  whatsapp_off_reason?: string | null;
  suspended_at?: string | null;
  suspended_reason?: string | null;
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
  /** Paid in full when booking: deposit_pence is then the whole price (migration 0017). */
  pay_in_full?: boolean;
  /** Usual materials, parts and fuel for one job, for Penny's profit per job (migration 0021). */
  typical_cost_pence?: number | null;
  questions: string[];
  /** Missing on rows from before migration 0007: treat as "any". */
  location?: ServiceLocation;
  /** Which of the owner's trades this is, when they do more than one (migration 0008). */
  trade?: string | null;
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
  /** Replied STOP: no reminders or follow-ups (migration 0008). */
  opted_out_at?: string | null;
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
  /** The upfront payment was the whole price (migration 0017). */
  deposit_full?: boolean;
  /** Getting paid after the job (migration 0017). */
  payment_status?: "none" | "requested" | "paid";
  amount_due_pence?: number | null;
  paid_pence?: number | null;
  payment_method?: string | null;
  conversation_id: string | null;
  // Passed to a team member or someone outside BoshUp! (migration 0011).
  assigned_to?: string | null;
  sub_name?: string | null;
  handoff_status?: string | null;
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
  /** Meta's review of this account's booking_reminder template (migration 0005). */
  reminder_template_status?: string | null;
  /** Meta's review of each of this account's other templates, by name (0015). */
  template_statuses?: Record<string, string> | null;
  /** Result of setting the logo as the WhatsApp profile photo (0016). */
  profile_photo_status?: string | null;
};
