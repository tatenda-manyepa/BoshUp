/**
 * Starter setups by business type. Picking one pre-fills services, prices,
 * hours and the questions BoshUp! asks, so sign-up takes minutes. Everything can
 * be edited afterwards. Prices are typical UK starting points, not advice.
 */
export type TemplateService = {
  name: string;
  duration_minutes: number;
  price_from_pence?: number;
  price_to_pence?: number;
  price_note?: string;
  deposit_pence?: number;
  questions: string[];
};

export type BusinessTemplate = {
  id: string;
  label: string;
  group: "Trades" | "Hair & beauty" | "Pets" | "Home & garden" | "Health & fitness" | "Other";
  mobile: boolean; // travels to the customer
  hours: { weekdays: number[]; start: string; end: string };
  services: TemplateService[];
};

const weekdays = [1, 2, 3, 4, 5];
const sixDays = [1, 2, 3, 4, 5, 6];
const gbp = (pounds: number) => pounds * 100;

export const TEMPLATES: BusinessTemplate[] = [
  {
    id: "plumber",
    label: "Plumber / heating engineer",
    group: "Trades",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "17:00" },
    services: [
      { name: "Boiler service", duration_minutes: 60, price_from_pence: gbp(80), price_to_pence: gbp(110), questions: ["Boiler make and model", "When it was last serviced", "Full postcode"] },
      { name: "Leak or repair call-out", duration_minutes: 60, price_from_pence: gbp(75), price_note: "first hour, plus parts", questions: ["What's leaking and where", "Is water still running? (if so, turn off the stopcock)", "A photo if possible", "Full postcode"] },
      { name: "Quote visit (bathroom/heating)", duration_minutes: 45, price_from_pence: 0, price_note: "free quote", questions: ["What work is needed", "Rough timescale", "Full postcode"] },
    ],
  },
  {
    id: "electrician",
    label: "Electrician",
    group: "Trades",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "17:00" },
    services: [
      { name: "Fault finding", duration_minutes: 60, price_from_pence: gbp(80), price_note: "first hour", questions: ["What's not working", "Has anything tripped", "Full postcode"] },
      { name: "EICR (electrical safety report)", duration_minutes: 180, price_from_pence: gbp(150), price_to_pence: gbp(250), questions: ["Number of bedrooms", "Is it a rental property", "Full postcode"] },
      { name: "Small job (sockets, lights)", duration_minutes: 90, price_from_pence: gbp(70), price_note: "plus materials", questions: ["What needs doing", "A photo if possible", "Full postcode"] },
    ],
  },
  {
    id: "handyman",
    label: "Handyman / odd jobs",
    group: "Trades",
    mobile: true,
    hours: { weekdays: sixDays, start: "08:00", end: "18:00" },
    services: [
      { name: "Half day", duration_minutes: 240, price_from_pence: gbp(120), questions: ["List of jobs", "Photos if possible", "Full postcode"] },
      { name: "Hourly job", duration_minutes: 60, price_from_pence: gbp(40), price_note: "per hour", questions: ["What needs doing", "Full postcode"] },
      { name: "Flat-pack assembly", duration_minutes: 120, price_from_pence: gbp(60), questions: ["Which items", "Full postcode"] },
    ],
  },
  {
    id: "decorator",
    label: "Painter & decorator",
    group: "Trades",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "17:00" },
    services: [
      { name: "Quote visit", duration_minutes: 45, price_from_pence: 0, price_note: "free quote", questions: ["Rooms or areas", "Walls, ceilings, woodwork?", "Full postcode"] },
    ],
  },
  {
    id: "locksmith",
    label: "Locksmith",
    group: "Trades",
    mobile: true,
    hours: { weekdays: [1, 2, 3, 4, 5, 6, 7], start: "07:00", end: "21:00" },
    services: [
      { name: "Lock change", duration_minutes: 60, price_from_pence: gbp(90), price_note: "plus lock", questions: ["Door type (uPVC, wooden, composite)", "Full postcode"] },
      { name: "Lockout", duration_minutes: 45, price_from_pence: gbp(80), questions: ["Door type", "Is anyone vulnerable locked in or out", "Full postcode"] },
    ],
  },
  {
    id: "mobile_hair",
    label: "Mobile hairdresser",
    group: "Hair & beauty",
    mobile: true,
    hours: { weekdays: [2, 3, 4, 5, 6], start: "09:00", end: "18:00" },
    services: [
      { name: "Cut & blow dry", duration_minutes: 60, price_from_pence: gbp(40), deposit_pence: gbp(10), questions: ["Hair length", "Full postcode"] },
      { name: "Full colour", duration_minutes: 120, price_from_pence: gbp(65), deposit_pence: gbp(15), questions: ["Hair length", "Any colour in the last 6 months", "Patch test done in the last 6 months?", "Full postcode"] },
      { name: "Gents cut", duration_minutes: 30, price_from_pence: gbp(18), questions: ["Full postcode"] },
    ],
  },
  {
    id: "barber",
    label: "Barber / salon (customers come to you)",
    group: "Hair & beauty",
    mobile: false,
    hours: { weekdays: [2, 3, 4, 5, 6], start: "09:00", end: "18:00" },
    services: [
      { name: "Haircut", duration_minutes: 30, price_from_pence: gbp(18), questions: [] },
      { name: "Cut & beard trim", duration_minutes: 45, price_from_pence: gbp(25), questions: [] },
    ],
  },
  {
    id: "nails_beauty",
    label: "Nails, lashes & beauty",
    group: "Hair & beauty",
    mobile: false,
    hours: { weekdays: [2, 3, 4, 5, 6], start: "09:00", end: "18:00" },
    services: [
      { name: "Gel manicure", duration_minutes: 60, price_from_pence: gbp(30), deposit_pence: gbp(10), questions: ["Any removal needed"] },
      { name: "Lash extensions (full set)", duration_minutes: 120, price_from_pence: gbp(60), deposit_pence: gbp(15), questions: ["Patch test done in the last 48 hours?"] },
    ],
  },
  {
    id: "dog_groomer",
    label: "Dog groomer",
    group: "Pets",
    mobile: false,
    hours: { weekdays: [1, 2, 3, 4, 5, 6], start: "08:30", end: "17:00" },
    services: [
      { name: "Full groom (small dog)", duration_minutes: 90, price_from_pence: gbp(40), deposit_pence: gbp(10), questions: ["Dog's name and breed", "Any matting", "Any behaviour or health notes"] },
      { name: "Full groom (large dog)", duration_minutes: 150, price_from_pence: gbp(60), deposit_pence: gbp(15), questions: ["Dog's name and breed", "Any matting", "Any behaviour or health notes"] },
      { name: "Bath & tidy", duration_minutes: 60, price_from_pence: gbp(30), questions: ["Dog's name and breed"] },
    ],
  },
  {
    id: "dog_walker",
    label: "Dog walker / pet sitter",
    group: "Pets",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "18:00" },
    services: [
      { name: "Meet & greet", duration_minutes: 30, price_from_pence: 0, price_note: "free", questions: ["Pet's name, breed and age", "Full postcode"] },
      { name: "1-hour walk", duration_minutes: 60, price_from_pence: gbp(15), questions: ["Pet's name", "Full postcode"] },
    ],
  },
  {
    id: "cleaner",
    label: "Cleaner",
    group: "Home & garden",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "17:00" },
    services: [
      { name: "Regular clean (3 hours)", duration_minutes: 180, price_from_pence: gbp(54), price_note: "£18/hour", questions: ["Number of bedrooms and bathrooms", "Weekly or fortnightly", "Any pets", "Full postcode"] },
      { name: "End of tenancy clean", duration_minutes: 360, price_from_pence: gbp(180), deposit_pence: gbp(30), questions: ["Number of bedrooms", "Oven clean needed", "Full postcode"] },
    ],
  },
  {
    id: "gardener",
    label: "Gardener",
    group: "Home & garden",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "17:00" },
    services: [
      { name: "Garden tidy (half day)", duration_minutes: 240, price_from_pence: gbp(100), questions: ["Rough garden size", "Green waste removal needed", "Full postcode"] },
      { name: "Lawn mow", duration_minutes: 60, price_from_pence: gbp(30), questions: ["Rough lawn size", "Full postcode"] },
    ],
  },
  {
    id: "personal_trainer",
    label: "Personal trainer",
    group: "Health & fitness",
    mobile: false,
    hours: { weekdays: sixDays, start: "06:00", end: "20:00" },
    services: [
      { name: "Free consultation", duration_minutes: 30, price_from_pence: 0, questions: ["Main goal", "Any injuries or health conditions"] },
      { name: "1:1 session", duration_minutes: 60, price_from_pence: gbp(40), questions: ["Main goal"] },
    ],
  },
  {
    id: "massage",
    label: "Massage / sports therapist",
    group: "Health & fitness",
    mobile: false,
    hours: { weekdays: sixDays, start: "09:00", end: "19:00" },
    services: [
      { name: "Sports massage (60 min)", duration_minutes: 60, price_from_pence: gbp(50), deposit_pence: gbp(10), questions: ["Area of concern", "Any injuries or medical conditions"] },
    ],
  },
  {
    id: "trade_general",
    label: "Other trade",
    group: "Trades",
    mobile: true,
    hours: { weekdays, start: "08:00", end: "17:00" },
    services: [
      { name: "Quote visit", duration_minutes: 45, price_from_pence: 0, price_note: "free quote", questions: ["What work is needed", "A photo if possible", "Rough timescale", "Full postcode"] },
      { name: "Call-out / small job", duration_minutes: 60, price_note: "price on inspection", questions: ["What needs doing", "A photo if possible", "Full postcode"] },
    ],
  },
  {
    id: "home_service",
    label: "Other home service",
    group: "Home & garden",
    mobile: true,
    hours: { weekdays: sixDays, start: "08:00", end: "18:00" },
    services: [
      { name: "Standard visit", duration_minutes: 60, price_note: "price on request", questions: ["What you need doing", "Size of the job or property", "Full postcode"] },
      { name: "Quote visit", duration_minutes: 30, price_from_pence: 0, price_note: "free quote", questions: ["What you need doing", "Full postcode"] },
    ],
  },
  {
    id: "appointment_general",
    label: "Other appointments",
    group: "Health & fitness",
    mobile: false,
    hours: { weekdays: sixDays, start: "09:00", end: "18:00" },
    services: [
      { name: "Consultation", duration_minutes: 30, price_note: "price on request", questions: ["What you'd like help with", "Anything we should know beforehand"] },
      { name: "Standard appointment", duration_minutes: 60, price_note: "price on request", questions: ["What you'd like booked"] },
    ],
  },
  {
    id: "other",
    label: "Something else",
    group: "Other",
    mobile: false,
    hours: { weekdays, start: "09:00", end: "17:00" },
    services: [{ name: "Appointment", duration_minutes: 60, questions: ["What do you need"] }],
  },
];

export function getTemplate(id: string): BusinessTemplate {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[TEMPLATES.length - 1];
}

export function formatPence(pence: number | null | undefined): string {
  if (pence == null) return "";
  if (pence === 0) return "Free";
  const pounds = pence / 100;
  return `£${Number.isInteger(pounds) ? pounds : pounds.toFixed(2)}`;
}

export function priceText(s: { price_from_pence: number | null; price_to_pence: number | null; price_note: string | null }): string {
  if (s.price_from_pence == null) return s.price_note ?? "Price on request";
  let text =
    s.price_to_pence != null && s.price_to_pence > s.price_from_pence
      ? `${formatPence(s.price_from_pence)}–${formatPence(s.price_to_pence)}`
      : s.price_from_pence === 0
        ? "Free"
        : `from ${formatPence(s.price_from_pence)}`;
  if (s.price_note) text += ` (${s.price_note})`;
  return text;
}
