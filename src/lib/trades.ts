/**
 * Every trade and service a BoshUp! customer can pick at sign-up. Each one
 * points at the starter template (services, hours, questions) that suits it
 * best, so a tiler and a plasterer both get sensible trade defaults.
 * Anything typed that isn't here is saved to public.trade_suggestions so we
 * can add it (approve it there and it shows up for the next person).
 */
export type Trade = { name: string; template: string; group: string; aliases?: string[] };

const T = (group: string, template: string, names: (string | [string, string[]])[]): Trade[] =>
  names.map((n) => (typeof n === "string" ? { name: n, template, group } : { name: n[0], template, group, aliases: n[1] }));

export const TRADES: Trade[] = [
  // Trades
  ...T("Trades", "plumber", [
    ["Plumber", ["plumbing"]],
    ["Heating engineer", ["boiler", "central heating"]],
    ["Gas engineer", ["gas safe", "boiler service"]],
    "Bathroom fitter",
    "Drainage engineer",
    ["Blocked drains", ["drain unblocking"]],
    "Boiler repair",
    "Heat pump installer",
    "Underfloor heating installer",
    "Water softener installer",
  ]),
  ...T("Trades", "electrician", [
    ["Electrician", ["sparky", "electrics", "rewire"]],
    "EV charger installer",
    "Solar panel installer",
    ["Alarm and CCTV installer", ["security systems", "burglar alarm"]],
    "Aerial and satellite installer",
    "TV wall mounting",
    "Smart home installer",
    "Fire alarm engineer",
    "Data cabling engineer",
    ["PAT tester", ["portable appliance testing"]],
  ]),
  ...T("Trades", "handyman", [
    ["Handyman", ["odd jobs", "handy man", "property maintenance"]],
    "Flat-pack furniture assembler",
    "Picture hanging",
    ["Maintenance technician", ["landlord maintenance"]],
    "Odd job man",
  ]),
  ...T("Trades", "decorator", [
    ["Painter and decorator", ["painting", "decorating"]],
    "Wallpaper hanger",
    "Exterior painter",
    "Spray painter",
    "Furniture painter",
    "Kitchen cabinet painter",
  ]),
  ...T("Trades", "locksmith", [
    "Locksmith",
    "Auto locksmith",
    ["uPVC door and window repair", ["upvc", "door repair"]],
    "Safe engineer",
  ]),
  ...T("Trades", "trade_general", [
    ["Builder", ["building", "extension"]],
    "Bricklayer",
    ["Carpenter", ["joiner", "joinery", "chippy"]],
    "Kitchen fitter",
    "Plasterer",
    ["Tiler", ["tiling"]],
    "Roofer",
    "Flat roofer",
    "Guttering specialist",
    ["Fascias and soffits", ["roofline"]],
    "Chimney sweep",
    "Damp proofing specialist",
    "Loft conversion specialist",
    "Loft insulation installer",
    ["Window fitter", ["double glazing", "windows"]],
    ["Glazier", ["glass", "broken window"]],
    "Door fitter",
    "Garage door specialist",
    "Plasterboard and dry lining",
    "Floor fitter",
    "Carpet fitter",
    "Laminate and wood flooring fitter",
    "Floor sanding",
    "Stonemason",
    "Stair fitter",
    "Shopfitter",
    "Scaffolder",
    "Groundworker",
    "Demolition contractor",
    "Rendering specialist",
    "Pointing and repointing",
    "Steel fabricator",
    "Welder",
    "Metal gates and railings",
    "Air conditioning engineer",
    "Refrigeration engineer",
    "Ventilation specialist",
    "Appliance repair engineer",
    ["Washing machine repair", ["appliance repair"]],
    "Oven and cooker repair",
    "Boiler and appliance installer",
    "Soundproofing installer",
    "Stair lift installer",
    "Disabled adaptations",
    "Surveyor",
    "Architect",
    "Building inspector",
    "Asbestos surveyor",
    "Plant hire",
  ]),
  // Hair & beauty
  ...T("Hair & beauty", "mobile_hair", [
    ["Mobile hairdresser", ["hair"]],
    "Wedding hair stylist",
    "Mobile makeup artist",
    "Bridal makeup artist",
    "Mobile beautician",
  ]),
  ...T("Hair & beauty", "barber", [
    "Barber",
    ["Hair salon", ["hairdresser", "hairdressing"]],
    "Hair colourist",
    "Hair extensions specialist",
    "Braider",
    "Afro hair specialist",
    "Loctician",
    "Wig specialist",
    "Trichologist",
  ]),
  ...T("Hair & beauty", "nails_beauty", [
    ["Nail technician", ["nails", "manicure", "pedicure"]],
    ["Lash technician", ["lashes", "eyelash extensions"]],
    "Brow specialist",
    "Beauty therapist",
    "Waxing specialist",
    "Spray tanner",
    "Aesthetics practitioner",
    "Skin care specialist",
    "Semi-permanent makeup artist",
    "Tattoo artist",
    "Piercer",
    "Teeth whitening",
  ]),
  // Pets
  ...T("Pets", "dog_groomer", [
    ["Dog groomer", ["grooming"]],
    "Mobile dog groomer",
    "Cat groomer",
    "Pet hydrotherapist",
  ]),
  ...T("Pets", "dog_walker", [
    "Dog walker",
    "Pet sitter",
    "Dog trainer",
    "Dog behaviourist",
    "Doggy day care",
    "Pet taxi",
    "Horse riding instructor",
    "Farrier",
  ]),
  // Home & garden
  ...T("Home & garden", "cleaner", [
    ["Cleaner", ["cleaning", "house cleaner"]],
    "End of tenancy cleaner",
    "Deep cleaner",
    "Office cleaner",
    "Carpet cleaner",
    "Upholstery cleaner",
    "Oven cleaner",
    "Window cleaner",
    "Gutter cleaner",
    "Pressure washing",
    "Driveway cleaner",
    "Solar panel cleaner",
    "Ironing service",
    "Laundry service",
    "Housekeeper",
  ]),
  ...T("Home & garden", "gardener", [
    ["Gardener", ["gardening", "garden maintenance"]],
    "Landscaper",
    "Tree surgeon",
    "Hedge cutting",
    "Lawn care specialist",
    "Artificial grass installer",
    "Fencer",
    "Decking installer",
    "Paving and driveway installer",
    "Patio layer",
    "Garden designer",
    "Pond specialist",
    "Irrigation installer",
    "Garden clearance",
  ]),
  ...T("Home & garden", "home_service", [
    "Pest control",
    "Removals",
    "Man and van",
    "Rubbish removal",
    "House clearance",
    "Skip hire",
    "Interior designer",
    "Curtain and blind fitter",
    "Upholsterer",
    "Home organiser",
    "Mobile mechanic",
    "Mobile car valeter",
    "Car detailing",
    "Mobile tyre fitter",
    "Windscreen repair",
    "Computer repair",
    "Phone repair",
    "IT support",
    "Piano tuner",
    "Clock repair",
    "Bike mechanic",
    "Chauffeur",
    "Courier",
    "Caterer",
    "Private chef",
    "Cake maker",
    "Florist",
    "Photographer",
    "Videographer",
    "DJ",
    "Event planner",
    "Party entertainer",
    "Bouncy castle hire",
  ]),
  // Health & fitness
  ...T("Health & fitness", "personal_trainer", [
    ["Personal trainer", ["pt", "fitness"]],
    "Yoga teacher",
    "Pilates instructor",
    "Boxing coach",
    "Martial arts instructor",
    "Swimming teacher",
    "Running coach",
    "Dance teacher",
    "Golf coach",
    "Tennis coach",
    "Football coach",
  ]),
  ...T("Health & fitness", "massage", [
    ["Massage therapist", ["massage"]],
    "Sports massage therapist",
    "Physiotherapist",
    "Osteopath",
    "Chiropractor",
    "Reflexologist",
    "Acupuncturist",
    "Mobile massage",
  ]),
  ...T("Health & fitness", "appointment_general", [
    "Nutritionist",
    "Dietitian",
    "Counsellor",
    "Life coach",
    "Hypnotherapist",
    "Podiatrist",
    "Chiropodist",
    "Optician",
    "Dentist",
    "Hearing specialist",
    "Speech therapist",
    "Occupational therapist",
    "Private tutor",
    "Maths tutor",
    "Music teacher",
    "Guitar teacher",
    "Piano teacher",
    "Singing teacher",
    "Driving instructor",
    "Language tutor",
    "Accountant",
    "Bookkeeper",
    "Mortgage adviser",
    "Solicitor",
    "Estate agent",
    "Tailor and alterations",
    "Dressmaker",
    "Shoe repair",
    "Key cutting",
  ]),
];

/** Lower-cased, trimmed, single-spaced: used to compare what people type. */
export function tradeKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function findTrade(name: string, extra: Trade[] = []): Trade | undefined {
  const key = tradeKey(name);
  return [...TRADES, ...extra].find((t) => tradeKey(t.name) === key);
}

/** Best matches for what's been typed: names starting with it first, then words, then aliases. */
export function searchTrades(query: string, extra: Trade[] = [], limit = 8): Trade[] {
  const all = [...TRADES, ...extra];
  const q = tradeKey(query);
  if (!q) return all.slice(0, limit);
  const scored: { t: Trade; score: number }[] = [];
  for (const t of all) {
    const name = tradeKey(t.name);
    let score = -1;
    if (name.startsWith(q)) score = 0;
    else if (name.split(/[\s/-]+/).some((w) => w.startsWith(q))) score = 1;
    else if (t.aliases?.some((a) => tradeKey(a).startsWith(q) || tradeKey(a).includes(` ${q}`))) score = 2;
    else if (name.includes(q)) score = 3;
    if (score >= 0) scored.push({ t, score });
  }
  return scored.sort((a, b) => a.score - b.score || a.t.name.localeCompare(b.t.name)).slice(0, limit).map((x) => x.t);
}
