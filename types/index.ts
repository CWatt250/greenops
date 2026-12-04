export type UserRole = 'owner' | 'dispatcher' | 'crew' | 'customer';
export type PreferredContact = 'phone' | 'email' | 'sms';
export type PropertyType = 'residential' | 'commercial' | 'hoa';
export type ClientStatus = 'active' | 'inactive' | 'prospect' | 'lead';
export type ServiceCategory =
  | 'mowing' | 'edging' | 'fertilization' | 'aeration'
  | 'cleanup' | 'tree' | 'sprinkler' | 'snow' | 'holiday'
  | 'overseeding' | 'mulch' | 'other';
export type ServiceUnit =
  | 'per_visit' | 'per_sqft' | 'per_hour' | 'flat' | 'per_unit' | 'per_yard';
export type JobStatus =
  | 'unscheduled' | 'scheduled' | 'en_route' | 'in_progress' | 'complete' | 'cancelled' | 'issue';
export type CrewMemberRole = 'lead' | 'member';

export interface Company {
  id: string;
  name: string;
  slug: string;
  timezone?: string | null;
  review_url?: string | null;
  public_requests_enabled?: boolean | null;
  logo_url?: string;
  phone?: string;
  email?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  /** Public marketing site URL — added in migration 017. */
  website?: string | null;
  /** One-line marketing tagline used on PDFs and the customer portal. */
  tagline?: string | null;
  /** Human-readable list of cities/regions served. */
  service_area?: string | null;
  /** Day → "8:00 AM – 4:30 PM" string map for the portal hours block. */
  business_hours?: Record<string, string> | null;
  /** Job-costing overhead % (migration 014). */
  overhead_pct?: number | null;
  /** Portal banner config (migration 012). */
  portal_banner_message?: string | null;
  portal_banner_cta_label?: string | null;
  portal_banner_cta_url?: string | null;
  portal_banner_expires_at?: string | null;
  portal_banner_enabled?: boolean | null;
  /** Weather Watch preferences (migration 021). */
  weather_location_label?: string | null;
  weather_latitude?: number | null;
  weather_longitude?: number | null;
  weather_forecast_days?: number | null;
  weather_units?: 'imperial' | 'metric' | null;
  weather_show_on_dashboard?: boolean | null;
  /** Per-tenant invoice prefix (migration 030). e.g., "TLC", "ABC". */
  invoice_prefix?: string | null;
  /** Depot coords (migration 038). The route optimizer + crew app both pin
   *  the day's start and end to these. */
  depot_latitude?: number | null;
  depot_longitude?: number | null;
  depot_address?: string | null;
  created_at: string;
}

export interface DailySummary {
  id: string;
  company_id: string;
  profile_id: string;
  date: string;
  shift_start_at: string | null;
  shift_end_at: string | null;
  jobs_completed: number;
  worked_minutes: number;
  drive_minutes: number;
  drive_miles: number | null;
  photos_count: number;
  signatures_count: number;
  measurements_count: number;
  equipment_notes: string | null;
  day_mood: 'great' | 'fine' | 'rough' | null;
  created_at: string;
}

export interface Profile {
  id: string;
  company_id?: string;
  full_name?: string;
  phone?: string;
  role: UserRole;
  avatar_url?: string;
  /** Welcome-tour state (migration 018). */
  welcome_tour_completed?: boolean;
  /** Help-banner ids the user has dismissed (migration 018). */
  dismissed_help_banners?: string[];
  /** Crew invitation tracking (migration 022). */
  invited_at?: string | null;
  last_signin_at?: string | null;
  temp_password?: string | null;
  created_at: string;
}

export interface Client {
  id: string;
  company_id: string;
  name: string;
  company_name?: string;
  phone?: string;
  email?: string;
  preferred_contact: PreferredContact;
  property_type: PropertyType;
  service_address: string;
  service_city?: string;
  service_state?: string;
  service_zip?: string;
  billing_same_as_service: boolean;
  billing_address?: string;
  lot_size_sqft?: number;
  access_notes?: string;
  gate_code?: string;
  preferred_crew_id?: string;
  status: ClientStatus;
  sms_consent?: boolean;
  sms_opt_out_at?: string | null;
  primary_measurement_id?: string | null;
  /** Cached service-address coordinates (migration 020). Used by the route
   *  builder to skip live geocoding when the address rarely changes. */
  latitude?: number | null;
  longitude?: number | null;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  company_id: string;
  name: string;
  description?: string;
  category: ServiceCategory;
  unit: ServiceUnit;
  base_price: number;
  is_active: boolean;
  /** Per-square-foot pricing override (migration 010). Optional. */
  per_sqft_rate?: number | null;
  /** Default minutes of on-site work per service (migration 040). */
  estimated_duration_minutes?: number | null;
  created_at: string;
}

export interface Crew {
  id: string;
  company_id: string;
  name: string;
  color: string;
  is_active: boolean;
  created_at: string;
  members?: CrewMember[];
}

export interface CrewMember {
  id: string;
  crew_id: string;
  profile_id: string;
  role: CrewMemberRole;
  /** Hourly billing rate for job-costing (migration 014). */
  hourly_rate?: number | null;
  /** Labor burden % on top of hourly rate (taxes, insurance, equipment). */
  labor_burden_pct?: number | null;
  created_at: string;
  profile?: Profile;
}

export interface Job {
  id: string;
  company_id: string;
  client_id?: string;
  crew_id?: string;
  title: string;
  status: JobStatus;
  scheduled_date?: string;
  scheduled_start?: string;
  scheduled_end?: string;
  actual_start?: string;
  actual_end?: string;
  notes?: string;
  is_recurring: boolean;
  recurrence_rule?: string;
  created_by?: string;
  /** Customer signature captured at job complete (migration 025). */
  signature_url?: string | null;
  signed_by_name?: string | null;
  signed_at?: string | null;
  /** Customer-facing notes shown on the portal (migration 027).
   *  `notes` stays crew-internal. */
  customer_notes?: string | null;
  /** Recurring-job materialization (migration 034). */
  is_recurring_parent?: boolean | null;
  recurring_parent_id?: string | null;
  materialized_through?: string | null;
  rrule?: string | null;
  recurrence_end_date?: string | null;
  /** Issue-flag detail (migration 036). */
  issue_notes?: string | null;
  issue_flagged_at?: string | null;
  issue_flagged_by?: string | null;
  /** Drive-order metadata (migration 038). Populated when a route is saved
   *  from /dashboard/routes/new — the crew app sorts /today by route_order
   *  and shows "X min from previous" between cards. */
  route_order?: number | null;
  drive_minutes_from_previous?: number | null;
  drive_distance_miles_from_previous?: number | null;
  /** Live ETA broadcast when worker taps Get Directions (migration 038). */
  eta_minutes?: number | null;
  en_route_at?: string | null;
  /** Per-job duration override fed to VROOM (migration 040).
   *  Falls back to line-item service durations / category defaults. */
  estimated_duration_minutes?: number | null;
  /** Optional per-job time window (migration 041). When both bounds are
   *  set, VROOM honors them as the job's earliest/latest allowable
   *  service start. Null on either side = unconstrained. */
  time_window_start?: string | null;
  time_window_end?: string | null;
  created_at: string;
  updated_at: string;
  client?: Client;
  crew?: Crew;
}

export interface JobTemplateLineItem {
  service_id: string | null;
  description: string | null;
  quantity: number;
  unit_price: number;
}

/** Reusable job setup tied to a single client (migration 042). */
export interface JobTemplate {
  id: string;
  company_id: string;
  client_id: string;
  name: string;
  service_id?: string | null;
  title?: string | null;
  notes?: string | null;
  customer_notes?: string | null;
  estimated_duration_minutes?: number | null;
  time_window_start?: string | null;
  time_window_end?: string | null;
  default_crew_id?: string | null;
  default_line_items: JobTemplateLineItem[];
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  times_used: number;
  last_used_at?: string | null;
}

/** Live GPS ping from a crew member during an in-progress job (migration 023). */
export interface CrewLocation {
  id: string;
  company_id: string;
  profile_id: string;
  crew_id?: string | null;
  latitude: number;
  longitude: number;
  accuracy_m?: number | null;
  speed_mps?: number | null;
  heading?: number | null;
  recorded_at: string;
  created_at: string;
}

export interface JobLineItem {
  id: string;
  job_id: string;
  service_id?: string;
  description?: string;
  quantity: number;
  unit_price: number;
  total: number;
  created_at: string;
  service?: Service;
}

/**
 * One service performed on a job — the unified services spine (migration 043).
 * Snapshotted forward from a proposal's line items on convert, and onward to an
 * invoice's line items when one is generated. `duration_minutes` × `quantity`
 * feeds VROOM route timing; `price` × `quantity` feeds the invoice total.
 */
export interface JobService {
  id: string;
  job_id: string;
  service_id?: string | null;
  /** Snapshot name / freeform name for one-offs. Falls back to service.name. */
  custom_name?: string | null;
  quantity: number;
  duration_minutes?: number | null;
  /** Per-unit billable price. Line total = price × quantity. */
  price: number;
  notes?: string | null;
  sort_order: number;
  created_at: string;
  service?: Service;
}

export interface ActivityLog {
  id: string;
  company_id?: string;
  entity_type?: string;
  entity_id?: string;
  action?: string;
  actor_id?: string;
  metadata?: Record<string, unknown>;
  created_at: string;
  actor?: Profile;
}

export interface ClockEvent {
  id: string;
  company_id: string;
  job_id: string | null;
  profile_id: string;
  event_type: 'clock_in' | 'clock_out' | 'shift_start' | 'shift_end';
  latitude?: number | null;
  longitude?: number | null;
  notes?: string | null;
  created_at: string;
  profile?: Profile;
}

export interface JobPhoto {
  id: string;
  company_id: string;
  job_id: string;
  uploaded_by?: string | null;
  storage_path: string;
  caption?: string | null;
  created_at: string;
}

export interface Notification {
  id: string;
  company_id: string;
  profile_id: string;
  title: string;
  body?: string | null;
  entity_type?: string | null;
  entity_id?: string | null;
  is_read: boolean;
  created_at: string;
}

export type ServiceRequestType = 'new_service' | 'reschedule' | 'quote_request' | 'cancel' | 'seasonal' | 'other';
export type ServiceRequestStatus = 'pending' | 'reviewing' | 'scheduled' | 'completed' | 'declined';
export type ComplaintSeverity = 'low' | 'medium' | 'high';
export type ComplaintStatus = 'open' | 'reviewing' | 'resolved' | 'closed';
export type PortalNotificationType = 'job_scheduled' | 'crew_enroute' | 'job_complete' | 'invoice_ready' | 'request_update' | 'complaint_update' | 'message';

export interface PortalUser {
  id: string;
  client_id: string;
  company_id: string;
  full_name?: string | null;
  phone?: string | null;
  notification_prefs: {
    email_job_reminder: boolean;
    email_invoice: boolean;
    email_request_update: boolean;
    sms_crew_enroute: boolean;
    email_review_request?: boolean;
  };
  last_seen_at?: string | null;
  created_at: string;
}

export interface ServiceRequest {
  id: string;
  company_id: string;
  client_id: string;
  portal_user_id?: string | null;
  type: ServiceRequestType;
  service_id?: string | null;
  title: string;
  description?: string | null;
  preferred_date?: string | null;
  preferred_time?: string | null;
  /** Customer-uploaded photos (migration 028). */
  photo_urls?: string[] | null;
  status: ServiceRequestStatus;
  admin_notes?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  created_at: string;
  updated_at: string;
  client?: Client;
  service?: Service;
}

export interface Message {
  id: string;
  company_id: string;
  client_id: string;
  thread_id: string;
  sender_type: 'portal_user' | 'admin';
  sender_id: string;
  body: string;
  read_at?: string | null;
  created_at: string;
}

export interface Complaint {
  id: string;
  company_id: string;
  client_id: string;
  portal_user_id?: string | null;
  job_id?: string | null;
  title: string;
  description: string;
  photo_urls?: string[] | null;
  severity: ComplaintSeverity;
  status: ComplaintStatus;
  resolution_notes?: string | null;
  resolved_at?: string | null;
  resolved_by?: string | null;
  created_at: string;
  updated_at: string;
  client?: Client;
  job?: Job;
}

export interface PortalNotification {
  id: string;
  portal_user_id: string;
  title: string;
  body?: string | null;
  type?: PortalNotificationType | null;
  entity_type?: string | null;
  entity_id?: string | null;
  read: boolean;
  created_at: string;
}

export type RouteStatus = 'draft' | 'active' | 'in_progress' | 'complete';
export type StopStatus = 'pending' | 'en_route' | 'arrived' | 'complete' | 'skipped';

export interface Route {
  id: string;
  company_id: string;
  crew_id?: string | null;
  route_date: string;
  title?: string | null;
  status: RouteStatus;
  total_drive_minutes?: number | null;
  total_job_minutes?: number | null;
  total_stops?: number | null;
  optimized_at?: string | null;
  weather_checked_at?: string | null;
  weather_summary?: string | null;
  weather_flag: boolean;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  crew?: Crew;
}

export type InvoiceStatus = 'draft' | 'sent' | 'viewed' | 'partial' | 'paid' | 'overdue' | 'cancelled';
export type PaymentMethod = 'cash' | 'check' | 'card' | 'ach' | 'other';

export type EstimateStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'expired' | 'converted';
export type PropertyComplexity = 'simple' | 'moderate' | 'complex';
export type LineItemFrequency =
  | 'one_time' | 'weekly' | 'biweekly' | 'monthly' | 'seasonal' | 'annual';
export type BillingMode = 'per_visit' | 'per_month';

export interface Estimate {
  id: string;
  company_id: string;
  client_id: string | null;
  title: string;
  status: EstimateStatus;
  valid_until?: string | null;
  notes?: string | null;
  tax_rate: number;
  // Phase 9 columns (migration 009)
  property_complexity?: PropertyComplexity | null;
  has_slopes?: boolean;
  has_dogs?: boolean;
  has_obstacles?: boolean;
  payment_terms?: string | null;
  annual_value?: number | null;
  // Public share link + e-sign acceptance (migration 054)
  public_token?: string | null;
  public_token_created_at?: string | null;
  viewed_at?: string | null;
  accepted_at?: string | null;
  declined_at?: string | null;
  decline_reason?: string | null;
  acceptance_name?: string | null;
  /** Customer signature as a PNG data URL. */
  acceptance_signature?: string | null;
  acceptance_ip?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface EstimateLineItem {
  id: string;
  estimate_id: string;
  service_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  markup_pct: number;
  discount_pct: number;
  total: number;
  sort_order: number;
  // Phase 9 columns (migration 009)
  frequency?: LineItemFrequency | null;
  frequency_discount_pct?: number | null;
  /** Property labor multiplier the wizard priced this line with (migration 062). */
  labor_multiplier?: number | null;
  // Phase 13 columns (migration 013)
  is_custom?: boolean;
  billing_mode?: BillingMode | null;
  monthly_rate?: number | null;
  unit?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface ServicePreset {
  id: string;
  company_id: string;
  name: string;
  description?: string | null;
  service_ids: string[];
  is_active: boolean;
  created_at: string;
}

export type JobCostCategory = 'material' | 'equipment' | 'other';

export type FormFieldType =
  | 'text' | 'textarea' | 'number' | 'yes_no' | 'radio'
  | 'multi_select' | 'date' | 'rating' | 'signature';

export type FormTrigger = 'pre_job' | 'post_job' | 'on_demand' | 'customer_signoff';

export interface FormFieldDef {
  /** Stable id used as the response key. */
  id: string;
  type: FormFieldType;
  label: string;
  /** Display-only placeholder hint. */
  placeholder?: string;
  /** Required to submit. */
  required?: boolean;
  /** For radio / multi_select. */
  choices?: string[];
}

export interface FormTemplate {
  id: string;
  company_id: string;
  name: string;
  description?: string | null;
  trigger: FormTrigger;
  service_categories?: string[];
  fields: FormFieldDef[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FormSubmission {
  id: string;
  company_id: string;
  template_id?: string | null;
  job_id?: string | null;
  client_id?: string | null;
  submitted_by?: string | null;
  responses: Record<string, unknown>;
  signature_url?: string | null;
  submitted_at: string;
}


export interface JobCostEntry {
  id: string;
  company_id: string;
  job_id: string;
  category: JobCostCategory;
  description: string;
  quantity: number;
  unit_cost: number;
  total_cost: number;
  added_by?: string | null;
  added_at: string;
}

export interface NoteTemplate {
  id: string;
  company_id: string;
  label: string;
  body: string;
  created_by?: string | null;
  created_at: string;
}

export type MeasurementStatus = 'draft' | 'submitted' | 'reviewed' | 'quoted' | 'archived';

export interface PropertyMeasurement {
  id: string;
  company_id: string;
  client_id: string | null;
  measured_by?: string | null;
  total_turf_sqft: number;
  total_hardscape_sqft: number;
  total_bed_sqft: number;
  total_other_sqft: number;
  shapes: unknown; // jsonb — see lib/measurement.ts MeasuredShape[]
  notes?: string | null;
  imagery_source?: string | null;
  measured_at: string;
  /** Field-suggestion fields (migration 037). */
  submitted_by_profile_id?: string | null;
  field_note?: string | null;
  submitted_to_office_at?: string | null;
  status?: MeasurementStatus | null;
}

export interface Invoice {
  id: string;
  company_id: string;
  client_id: string;
  job_id?: string | null;
  estimate_id?: string | null;
  invoice_number: string;
  status: InvoiceStatus;
  issued_date: string;
  due_date?: string | null;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  amount_paid: number;
  balance_due: number;
  notes?: string | null;
  internal_notes?: string | null;
  sent_at?: string | null;
  paid_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  client?: Client;
  job?: Job;
}

export interface InvoiceLineItem {
  id: string;
  invoice_id: string;
  service_id?: string | null;
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  sort_order: number;
  created_at: string;
  service?: Service;
}

export interface Payment {
  id: string;
  company_id: string;
  invoice_id: string;
  amount: number;
  method: PaymentMethod;
  reference_number?: string | null;
  payment_date: string;
  notes?: string | null;
  created_by?: string | null;
  created_at: string;
}

export interface BillingSchedule {
  id: string;
  company_id: string;
  client_id: string;
  job_id?: string | null;
  recurrence_rule: string;
  next_invoice_date?: string | null;
  auto_send: boolean;
  is_active: boolean;
  /** Decimal tax rate applied to generated invoices (0.085 = 8.5%). */
  tax_rate: number;
  template_notes?: string | null;
  last_generated_at?: string | null;
  created_at: string;
  updated_at: string;
  client?: Client;
  job?: Job;
}

export interface RouteStop {
  id: string;
  route_id: string;
  job_id: string | null;
  // Ad-hoc stop fields (when job_id is null)
  label?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  stop_order: number;
  estimated_arrival?: string | null;
  estimated_duration_minutes?: number | null;
  drive_minutes_from_prev?: number | null;
  drive_distance_miles?: number | null;
  status: StopStatus;
  actual_arrival?: string | null;
  actual_departure?: string | null;
  created_at: string;
  job?: Job;
}

// ── Chemical tracking (migrations 015 + 053) ────────────────────────────────

export type ChemicalProductType =
  | 'herbicide' | 'insecticide' | 'fungicide'
  | 'fertilizer' | 'growth_regulator' | 'other';

export interface ChemicalProduct {
  id: string;
  company_id: string;
  name: string;
  manufacturer?: string | null;
  epa_registration_number?: string | null;
  active_ingredient?: string | null;
  product_type?: ChemicalProductType | null;
  default_rate?: number | null;
  rate_unit?: string | null;
  /** Hours people/pets must stay off the treated area. */
  reentry_interval_hours?: number | null;
  sds_url?: string | null;
  notes?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ApplicatorLicense {
  id: string;
  profile_id: string;
  license_number: string;
  license_type?: string | null;
  state?: string | null;
  issued_date?: string | null;
  expiration_date?: string | null;
  created_at: string;
  profile?: { full_name: string | null } | null;
}

export interface ChemicalApplication {
  id: string;
  company_id: string;
  job_id?: string | null;
  client_id: string;
  product_id: string;
  applicator_id: string;
  applied_at: string;
  target_pest?: string | null;
  area_treated_sqft?: number | null;
  amount_applied: number;
  amount_unit: string;
  dilution_rate?: string | null;
  total_solution_gallons?: number | null;
  weather_temp_f?: number | null;
  weather_wind_mph?: number | null;
  weather_conditions?: string | null;
  site_address?: string | null;
  reentry_until?: string | null;
  notes?: string | null;
  created_at: string;
  product?: ChemicalProduct | null;
  applicator?: { full_name: string | null } | null;
  client?: { name: string } | null;
}
