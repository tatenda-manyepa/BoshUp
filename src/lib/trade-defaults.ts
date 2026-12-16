/**
 * Everything switched on from day one, with the words already written for the
 * trade picked at sign-up: the note added to reminders, the owner's pre-job
 * checklist, the feedback questions and the aftercare message. Owners can
 * change any of it in Settings > Automations.
 *
 * Keyed by starter template id (src/lib/templates.ts), which every trade in
 * src/lib/trades.ts points at.
 */
export type TradeDefaults = {
  /** Added to the day-before reminder when WhatsApp allows free text. */
  reminderNote: string;
  /** Sent to the owner the morning of each job (Phase 2). */
  checklist: string[];
  /** Asked after each job (Phase 2). The first is always the 1–5 rating. */
  feedbackQuestions: string[];
  /** Sent to the customer after the job (Phase 3, Pro). */
  aftercare: string;
};

const RATE = "How would you rate the job, from 1 to 5?";

const DEFAULTS: Record<string, TradeDefaults> = {
  plumber: {
    reminderNote: "Please make sure we can get to the stopcock and the boiler, and leave space to park if you can.",
    checklist: ["Fittings, washers and PTFE tape", "Pipe cutter and grips", "Dust sheets and towels", "Leak detection spray", "Gas Safe ID card"],
    feedbackQuestions: [RATE, "Was everything left clean and dry?", "Anything we could do better?"],
    aftercare: "Thanks for having us. Keep an eye on the joints we worked on for the next day or two, and message us here straight away if you spot any drips. Boilers are best serviced once a year.",
  },
  electrician: {
    reminderNote: "Please let us know where the fuse box is, and that the power may be off for a short while.",
    checklist: ["Voltage tester and proving unit", "Spare MCBs and RCDs", "Cable, clips and connectors", "Dust sheets", "Test certificates"],
    feedbackQuestions: [RATE, "Did we explain what we did clearly?", "Anything we could do better?"],
    aftercare: "Thanks for having us. Your certificate will follow by email. If anything trips or stops working, don't reset it more than once: message us here.",
  },
  handyman: {
    reminderNote: "Please clear the area we'll be working in, and have any parts or furniture you've bought ready.",
    checklist: ["Drill, bits and wall plugs", "Spirit level and tape", "Screws and fixings", "Dust sheets", "Hoover for clean-up"],
    feedbackQuestions: [RATE, "Was the job done the way you wanted?", "Anything else we can help with?"],
    aftercare: "Thanks for having us. Give any fixings a day before hanging anything heavy, and message us here if anything needs a tweak.",
  },
  decorator: {
    reminderNote: "Please move small items and ornaments out of the room. We'll cover the rest.",
    checklist: ["Dust sheets and masking tape", "Filler and sandpaper", "Paint, checked against the colour", "Rollers, brushes and trays", "Step ladder"],
    feedbackQuestions: [RATE, "Are you happy with the finish?", "Anything we could do better?"],
    aftercare: "Thanks for having us. Paint takes about two weeks to fully harden, so wipe gently until then. We've left the colour details with you for touch-ups.",
  },
  locksmith: {
    reminderNote: "Please have proof of address to hand, as we need to see it before changing locks.",
    checklist: ["Lock picks and bypass tools", "Spare cylinders in common sizes", "Drill and spare bits", "Keys to hand over", "Invoice pad"],
    feedbackQuestions: [RATE, "Did we arrive when we said?", "Anything we could do better?"],
    aftercare: "Thanks for calling us. Keep spare keys somewhere safe and away from the door, and test the new lock from both sides. Message us here if it sticks.",
  },
  mobile_hair: {
    reminderNote: "Please come with clean, dry hair unless we agreed otherwise, and have a chair near a plug socket.",
    checklist: ["Scissors, clippers and combs", "Colour and developer, checked", "Towels and gown", "Hairdryer and straighteners", "Card reader"],
    feedbackQuestions: [RATE, "Are you happy with your hair?", "Would you book again?"],
    aftercare: "Thanks for booking. Wait 48 hours before washing coloured hair, and use a colour-safe shampoo. Message us here if you'd like your next appointment.",
  },
  barber: {
    reminderNote: "If you're running late, just message here and we'll do our best to fit you in.",
    checklist: ["Clippers charged and oiled", "Fresh blades and razors", "Clean capes and towels", "Products restocked", "Card reader charged"],
    feedbackQuestions: [RATE, "Happy with the cut?", "Would you book again?"],
    aftercare: "Thanks for coming in. Most cuts look their best for 3 to 4 weeks. Message us here when you're ready for the next one.",
  },
  nails_beauty: {
    reminderNote: "Please come with clean skin and no make-up or polish on the area we're treating, unless we agreed otherwise.",
    checklist: ["Products and colours for today's bookings", "Patch tests done where needed", "Clean towels and tools", "Sterilised equipment", "Aftercare cards"],
    feedbackQuestions: [RATE, "Are you happy with the result?", "Would you book again?"],
    aftercare: "Thanks for booking. Keep the area dry and avoid heat, steam and oils for the next 24 to 48 hours. Message us here if anything doesn't feel right.",
  },
  dog_groomer: {
    reminderNote: "Please give your dog a chance to go to the toilet before we start, and let us know about any new health issues.",
    checklist: ["Clippers, blades and scissors", "Shampoo for sensitive skin", "Towels and dryer", "Treats", "Vaccination records checked"],
    feedbackQuestions: [RATE, "Was your dog relaxed and happy afterwards?", "Anything we could do better?"],
    aftercare: "Thanks for trusting us with your dog. Their skin may be a little sensitive for a day, so skip baths for a week. Most dogs need a groom every 6 to 8 weeks.",
  },
  dog_walker: {
    reminderNote: "Please leave the lead, harness and any treats where we agreed, and let us know about any changes.",
    checklist: ["Leads and spare harness", "Poo bags", "Water and bowl", "Towel for muddy paws", "Keys and access codes"],
    feedbackQuestions: [RATE, "Was your pet happy after the visit?", "Anything we should know for next time?"],
    aftercare: "Thanks for booking. We'll send a quick update after each visit. Message us here any time to change the days.",
  },
  cleaner: {
    reminderNote: "Please let us know how we'll get in, and any rooms or items to avoid.",
    checklist: ["Cloths, mops and buckets", "Products, including eco options", "Hoover and spare bags", "Gloves", "Access details and keys"],
    feedbackQuestions: [RATE, "Was anything missed?", "Would you like a regular clean?"],
    aftercare: "Thanks for booking. Let floors dry fully before walking on them. Message us here if anything was missed and we'll put it right.",
  },
  gardener: {
    reminderNote: "Please leave the side gate unlocked, and let us know where we can put green waste.",
    checklist: ["Mower, fuel and strimmer", "Hedge trimmer and blades", "Gloves and eye protection", "Green waste bags", "Waste carrier licence"],
    feedbackQuestions: [RATE, "Is the garden how you wanted it?", "Would you like regular visits?"],
    aftercare: "Thanks for booking. Water anything newly planted in the evenings for the next week. Message us here to book your next visit.",
  },
  personal_trainer: {
    reminderNote: "Bring water and a towel, and eat something light a couple of hours before.",
    checklist: ["Session plan", "Mats and resistance bands", "Weights checked", "Health questionnaire on file", "First aid kit"],
    feedbackQuestions: [RATE, "Was the session the right level for you?", "What would you like to work on next?"],
    aftercare: "Great session. Drink plenty of water, stretch tonight, and expect some stiffness for a day or two. Message us here with any questions.",
  },
  massage: {
    reminderNote: "Please arrive a few minutes early, and let us know about any injuries or health changes.",
    checklist: ["Clean towels and couch roll", "Oils and lotions", "Consultation forms", "Music and warm room", "Card reader"],
    feedbackQuestions: [RATE, "How do you feel after the treatment?", "Would you book again?"],
    aftercare: "Thanks for booking. Drink plenty of water and take it easy for the rest of the day. Some soreness is normal for 24 to 48 hours.",
  },
  trade_general: {
    reminderNote: "Please make sure we can get to the work area, and leave space to park if you can.",
    checklist: ["Tools for the job", "Materials, checked against the quote", "Dust sheets and protection", "PPE", "Waste bags"],
    feedbackQuestions: [RATE, "Was the job done the way you wanted?", "Anything we could do better?"],
    aftercare: "Thanks for having us. Message us here if anything needs looking at, and we'll come back to sort it.",
  },
  home_service: {
    reminderNote: "Please let us know how we'll get in, and anything we should know before we arrive.",
    checklist: ["Everything needed for the job", "Access details", "Protection for floors and surfaces", "Waste bags", "Card reader"],
    feedbackQuestions: [RATE, "Was everything done as you expected?", "Anything we could do better?"],
    aftercare: "Thanks for booking. Message us here if anything needs another look.",
  },
  appointment_general: {
    reminderNote: "If you need to change your time, just reply here.",
    checklist: ["Today's bookings checked", "Room or space ready", "Notes from last time", "Card reader charged"],
    feedbackQuestions: [RATE, "Did the session give you what you needed?", "Would you book again?"],
    aftercare: "Thanks for booking. Message us here with any questions, or to book your next session.",
  },
  other: {
    reminderNote: "If you need to change your time, just reply here.",
    checklist: ["Today's bookings checked", "Everything needed for the job", "Card reader charged"],
    feedbackQuestions: [RATE, "Was everything as you expected?", "Anything we could do better?"],
    aftercare: "Thanks for booking. Message us here if there's anything else we can help with.",
  },
};

export function tradeDefaults(template: string | null | undefined): TradeDefaults {
  return DEFAULTS[template ?? ""] ?? DEFAULTS.other;
}

export const TEMPLATES_WITH_DEFAULTS = Object.keys(DEFAULTS);

/** What a business actually uses: its own edits, or its trade's words. */
export function automationsFor(b: {
  business_type: string;
  reminders_enabled?: boolean;
  checklist_enabled?: boolean;
  feedback_enabled?: boolean;
  aftercare_enabled?: boolean;
  reminder_note?: string | null;
  job_checklist?: string[] | null;
  feedback_questions?: string[] | null;
  aftercare_message?: string | null;
}) {
  const d = tradeDefaults(b.business_type);
  return {
    reminders: { on: b.reminders_enabled ?? true, note: b.reminder_note ?? d.reminderNote },
    checklist: { on: b.checklist_enabled ?? true, items: b.job_checklist?.length ? b.job_checklist : d.checklist },
    feedback: { on: b.feedback_enabled ?? true, questions: b.feedback_questions?.length ? b.feedback_questions : d.feedbackQuestions },
    aftercare: { on: b.aftercare_enabled ?? true, message: b.aftercare_message ?? d.aftercare },
  };
}
