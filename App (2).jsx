import React, { useState, useEffect, useRef, useMemo } from "react";
import { supabase, supabaseConfigured } from "./supabase";
import { createSync, applyRecord, downloadJSON, isNetworkError } from "./sync";
import { C, GRAD, GOLD_GRAD, FONT, DISPLAY, TEAM, FULLNAME, gbp, gbp2, uid, todayISO, fmtDate, Avatar, Chip, Dot, Card, Field, inputStyle, Btn, Modal, Topbar, Stat, Tabs, SectionTitle, LinkBtn, custName, projName, dueInfo, COLS, TASK_TYPES, PROPOSAL_STATUS, customerEmail, customerPhone, firstName, capWords, personOf } from "./ui";
import { withCoords } from "./geo";
import { LeadsPage, LeadModal, DEFAULT_TEMPLATES } from "./leads";
import { NotesPage } from "./notes";
import { CashflowChart, MonthlyOutgoings } from "./cashflow";
import { useReceipts, ReceiptButton, ReceiptPicker, uploadReceipt } from "./receipts";
import { DocumentFiles } from "./documents";
import { AssigneeSelect, assigneeList, notifyAssignee, PeopleCard } from "./people";
import { AttendeePicker, TeamsSwitch, JoinTeamsButton, PhoneJoinHint, useGoogle } from "./teams";
import { MailAttachments, ComposeAttachments, useInlineImages } from "./emailattach";
import { PAY_TYPES, payTypeOf, TimelineEditor, ProjectTimelineCard, calcTimeline, timelineText } from "./timeline";
import { SubscriptionModal, SubscriptionsCard, missingSubPayments, subMonthly, isLiveSub } from "./subscriptions";
import { AppCtx, useApp, uploadDocument, openStoredFile, fetchStoredFile } from "./appctx";
import { DEFAULT_COMPANY, renderPdf, downloadBlob } from "./pdf";
import { PaymentPlanCard, PlanModal, PaymentModal, MarkPaidModal, ProjectTracker, ReceivablesOverview, paySummary, payState, sortPayments, buildPlan, FREQUENCIES } from "./money";
import { TemplateButtons, TemplatesGallery, DocGenModal, discoverySpec, templateById } from "./templates";
import { SendModal, TaskSendModal, waLink, brandedEmailHtml } from "./send";
import { SignRequestModal, SignaturesPanel } from "./signing";
import { MeetingNotesPanel, RemindersEditor, ReminderStatus, AutomationStatus } from "./meetings";
import { RepeatPicker, InviteTimingPicker, checkSendAt, buildMeetingRows, sendInvitesNow, defaultAgendaHtml, InviteScheduleCard, SeriesPanel, DeleteSeriesModal, MeetingScheduleChips, whenShort } from "./meetingschedule";
import { NO_REPEAT, seriesOf } from "./recurrence";
import { ProductChecklists, MeetingBackgrounds } from "./productlists";
import { IdeasBoard, IdeaModal } from "./ideas";
import { CompanySettingsCard, PersonalSignatureCard } from "./settings";
import { RecurringCostsCard, RecurringModal, missingEntries, chargeDates } from "./recurring";
import { AIButton, AIBriefing, AIUsageCard, draftProposal } from "./ai";
import { useSessionGuard, LockScreen, SecurityCard, QuickUnlockPrompt, biometricAvailable, quickUnlock, DEFAULT_SECURITY } from "./lock";
import { googleConfigured, googleConnect, googleDisconnect, googleAccount, googleError, restoreGoogleSession, listCalendars, createCalendarEvent, importCalendarEvents, createMeetMeeting, updateMeetMeeting, cancelMeetMeeting, endMeetSeries, listMailMessages, getMailMessage, markMailRead, sendMailMessage, replyToMailMessage } from "./google";
import {
  LayoutDashboard, FolderKanban, ListChecks, CalendarDays, Users, ClipboardList,
  Receipt, Sparkles, FileText, Workflow, LogOut, Plus, Clock, CircleCheck, CircleDot,
  Circle, ChevronRight, Phone, Mail, Globe, MapPin, Building2, Paperclip, Upload,
  ArrowRight, ArrowLeft, Brain, Cog, Share2, BarChart3, AlertTriangle, CheckCircle2,
  Video, X, Trash2, Target, Search, Rocket, Lightbulb, Bug, TrendingUp, PoundSterling,
  Wallet, Pencil, BookOpen, Briefcase, CalendarClock, Package, Map, Download,
  ShieldCheck, Bot, RefreshCw, ExternalLink, Link2, Bell, Settings, LockKeyhole, Cloud, UserCog, FileCheck2,
  PenLine, Send, MessageCircle, Wand2, CreditCard, NotebookPen, Sun
} from "lucide-react";

/* ===========================================================================
   KAI-TEQ — Operating System
   Clients · projects · finance · tasks · meetings · discovery · proposals · AI
   Authentication and the shared KAI-TEQ workspace are connected to Supabase.
=========================================================================== */

/* Brand tokens: light, glassy navy and gold, matching kai-teq.com */
const STORAGE_KEY = "kai_teq_data_v5";
const WORKSPACE_ID = "main";
const LEGACY_STORAGE_KEYS = [];

const CITY_COORDS = { london: [51.5074, -0.1278], birmingham: [52.4862, -1.8904], manchester: [53.4808, -2.2426], leeds: [53.8008, -1.5491], liverpool: [53.4084, -2.9916], bristol: [51.4545, -2.5879], sheffield: [53.3811, -1.4701], newcastle: [54.9783, -1.6178], nottingham: [52.9548, -1.1581], leicester: [52.6369, -1.1398], cardiff: [51.4816, -3.1791], glasgow: [55.8642, -4.2518], edinburgh: [55.9533, -3.1883], belfast: [54.5973, -5.9301], southampton: [50.9097, -1.4044], reading: [51.4543, -0.9781], brighton: [50.8225, -0.1372], oxford: [51.7520, -1.2577], cambridge: [52.2053, 0.1218], coventry: [52.4068, -1.5197], derby: [52.9225, -1.4746] };
function coordsOf(c) { if (c && typeof c.lat === "number" && typeof c.lng === "number" && (c.lat || c.lng)) return [c.lat, c.lng]; const k = ((c && c.city) || "").trim().toLowerCase(); if (CITY_COORDS[k]) return CITY_COORDS[k]; return null; }
function csvCell(x) { const s = String(x == null ? "" : x); const QQ = String.fromCharCode(34); if (s.indexOf(",") >= 0 || s.indexOf(QQ) >= 0) return QQ + s.split(QQ).join(QQ + QQ) + QQ; return s; }
function downloadCSV(filename, rows) { const NL = String.fromCharCode(10); const csv = rows.map((r) => r.map(csvCell).join(",")).join(NL); const blob = new Blob([csv], { type: "text/csv" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
const ROUTE_VIEWS = new Set(["dashboard", "pipeline", "customers", "ideas", "products", "map", "projects", "finance", "tasks", "email", "leads", "notes", "meetings", "discovery", "proposals", "ai", "documents", "manager", "admin", "workflow"]);
function readRoute() {
  try { const [, v = "", id = ""] = (window.location.hash || "").replace(/^#/, "").split("/"); if (ROUTE_VIEWS.has(v)) return { view: v, id: id ? decodeURIComponent(id) : null }; } catch {}
  return { view: "dashboard", id: null };
}
function meetWho(customers, m) { return m?.customerId ? custName(customers, m.customerId) : (m?.type ? `Internal · ${m.type}` : "Internal"); }
function meetingWhen(m) {
  if (m.start) { const d = new Date(m.start); if (!Number.isNaN(d.getTime())) return d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }); }
  return m.when || "—";
}
function downloadMeetingICS(m, customerName) {
  const start = m.start ? new Date(m.start) : null; if (!start || Number.isNaN(start.getTime())) return;
  const end = m.end ? new Date(m.end) : new Date(start.getTime() + 3600000);
  const fmt = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const esc = (v) => String(v || "").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
  const lines = ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//KAI-TEQ//Customer Calendar//EN","BEGIN:VEVENT",`UID:${m.id}@kai-teq`,`DTSTAMP:${fmt(new Date())}`,`DTSTART:${fmt(start)}`,`DTEND:${fmt(end)}`,`SUMMARY:${esc(m.title)}`,`DESCRIPTION:${esc(`KAI-TEQ customer meeting — ${customerName}`)}`,`LOCATION:${esc(m.location || "")}`,"END:VEVENT","END:VCALENDAR"];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" }); const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `${m.title.replace(/[^a-z0-9]+/gi,"-").replace(/^-|-$/g,"") || "meeting"}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ----- delivery lifecycle (8 stages) ----- */
const STAGES = [
  { key: "lead", name: "Lead / Opportunity", devops: "Plan", icon: Target, desc: "Who the client is, the problem, budget, urgency, the decision maker, and whether it's a good fit." },
  { key: "discovery", name: "Discovery", devops: "Plan", icon: Search, desc: "Meeting notes, pain points, current process, tools, risks and success metrics." },
  { key: "proposal", name: "Proposal / Scope", devops: "Plan", icon: FileText, desc: "Proposal, pricing, deliverables, timeline, assumptions and approval status." },
  { key: "design", name: "Design", devops: "Develop", icon: Workflow, desc: "Process maps, automation ideas, AI workflow design, integrations and architecture." },
  { key: "build", name: "Build Sprint", devops: "Build", icon: Cog, desc: "Work broken into small tasks across the board." },
  { key: "review", name: "Testing / Client Review", devops: "Test", icon: CircleCheck, desc: "Demo feedback, bugs, requested changes and client sign-off." },
  { key: "deploy", name: "Deploy / Handover", devops: "Release / Deploy", icon: Rocket, desc: "Launch checklist, access, documentation, training and the support agreement." },
  { key: "support", name: "Support / Optimise", devops: "Operate / Monitor", icon: BarChart3, desc: "Issues, improvements, monthly value delivered and upsell opportunities." },
];

const INVOICE_STATUS = [
  { key: "none", label: "Not invoiced", color: C.mut2 }, { key: "outstanding", label: "Outstanding", color: C.orange },
  { key: "part", label: "Part-paid", color: C.amber }, { key: "paid", label: "Paid", color: C.green },
];
const PROJECT_STATUS = [
  { key: "planned", label: "Planned", color: C.mut },
  { key: "active", label: "Active", color: C.green },
  { key: "hold", label: "On hold", color: C.amber },
  { key: "maintenance", label: "Maintenance & Support", color: C.purple },
  { key: "archived", label: "Archived", color: C.mut2 },
];
const EXPENSE_CATEGORIES = ["Software / Hosting", "Domain", "Google Workspace / Email", "Contractor", "AI / API", "Travel", "Equipment", "Marketing", "Accounting / Legal", "Insurance", "Banking / Fees", "Other"];
const EXPENSE_TYPES = [
  { key: "overhead", label: "Business overhead", desc: "General KAI-TEQ running cost" },
  { key: "customer", label: "Customer / pre-sales cost", desc: "Cost linked to a customer before or outside a project" },
  { key: "project", label: "Project cost", desc: "Cost attributable to a client project" },
  { key: "product", label: "Internal product cost", desc: "Cost attributable to a KAI-TEQ-owned product" },
];
const REVENUE_TYPES = ["Project delivery", "Consulting", "Implementation", "Support / Retainer", "Internal product", "Other"];
const expenseTypeOf = (e) => e.costType || (e.productId ? "product" : e.projectId ? "project" : e.customerId ? "customer" : "overhead");
const projectStatus = (p) => PROJECT_STATUS.find((x) => x.key === (p.lifecycle || "active")) || PROJECT_STATUS[1];
const projectCosts = (expenses, pid) => expenses.filter((e) => e.projectId === pid).reduce((a, e) => a + (Number(e.amount) || 0), 0);
const projectProfit = (p, expenses) => (Number(p.revenueRecognised) || 0) - projectCosts(expenses, p.id);
const projectMargin = (p, expenses) => { const r = Number(p.revenueRecognised) || 0; return r > 0 ? (projectProfit(p, expenses) / r) * 100 : 0; };
const OPP_STATUS = [
  { key: "idea", label: "Idea", color: C.mut }, { key: "proposed", label: "Proposed", color: C.cyan },
  { key: "approved", label: "Approved", color: C.blue }, { key: "build", label: "In Build", color: C.purple },
  { key: "delivered", label: "Delivered", color: C.green },
];
const HEALTH = { healthy: { label: "Healthy", color: C.green }, attention: { label: "Needs attention", color: C.amber }, risk: { label: "At risk", color: C.red } };
const SOURCES = ["Referral", "Social media", "Website", "Networking", "Cold outreach", "Event", "Repeat client", "Other"];
const SOURCE_COLOR = { "Referral": C.green, "Social media": C.cyan, "Website": C.blue, "Networking": C.purple, "Cold outreach": "#C2410C", "Event": "#DB2777", "Repeat client": C.amber, "Other": C.mut2 };
const STATUS_COLOR = { "Lead": C.mut2, "Discovery": C.cyan, "Proposal": C.blue, "Active": C.green, "Retainer": C.purple, "Closed": C.mut };
const DISCOVERY_QUESTIONS = [
  "What problem are we solving, in the client's own words?",
  "What's the current process, and which tools do they use?",
  "Where does it break down — the main pain points?",
  "Who are the stakeholders and the decision maker?",
  "What does success look like? (measurable metrics)",
  "What's the budget range?",
  "What's the urgency and timeline?",
  "What risks, constraints or compliance needs exist?",
];
/* default question set; ids match the legacy numeric answer keys so existing notes stay aligned */
const defaultQuestions = () => DISCOVERY_QUESTIONS.map((q, i) => ({ id: String(i), q }));
const getQuestions = (disc) => (disc && Array.isArray(disc.questions) && disc.questions.length) ? disc.questions : defaultQuestions();
const DEV_FLOW = ["Idea", "Backlog", "Design", "Build", "Test", "Deploy", "Improve"];

/* --------------------------- Seed data (your real clients) --------------------------- */
const seedCustomers = [
  { id: "c1", company: "New Leaf Oasis", industry: "Care / Supported Living", website: "newleafoasis.co.uk", status: "Active", health: "healthy", source: "Referral", city: "", postcode: "", country: "United Kingdom", lat: "", lng: "", contacts: { owner: "", manager: "", accounts: "", technical: "" }, services: ["Website"], notes: "First KAI-TEQ website customer. Add contacts, location and account notes as needed." },
];
const seedProjects = [
  { id: "p1", customerId: "c1", name: "New Leaf Oasis Website", lead: "Tatenda", health: "on", stageIdx: 7, tags: ["Website"], value: 0, paid: 0, retainer: 0, revenueRecognised: 0, invoiceStatus: "none", lifecycle: "archived" },
];
const seedTasks = [];
const seedMeetings = [];
const seedProposals = [];
const seedOpps = [];
const seedDiscovery = {};
const seedExpenses = [];
const seedDocs = [
  { id: "d1", name: "Master Services Agreement.docx", cat: "Internal" },
  { id: "d2", name: "Project proposal template.docx", cat: "Internal" },
  { id: "d3", name: "Discovery call script.pdf", cat: "Internal" },
  { id: "d4", name: "SOW template.docx", cat: "Internal" },
  { id: "d5", name: "Brand guidelines.pdf", cat: "Internal" },
];
const clientDocs = { c1: [] };

const seedProducts = [];
const PRODUCT_STATUS = [
  { key: "idea", label: "Idea", color: C.mut }, { key: "build", label: "In Build", color: C.cyan },
  { key: "live", label: "Live", color: C.green }, { key: "paused", label: "Paused", color: C.amber },
];

/* ----- persistence ----- */
function loadData() {
  const def = { customers: seedCustomers, projects: seedProjects, products: seedProducts, tasks: seedTasks, meetings: seedMeetings,
    proposals: seedProposals, opportunities: seedOpps, discovery: seedDiscovery, expenses: seedExpenses, payments: [], ideas: [], settings: [], recurring: [], leads: [], notes: [], subscriptions: [] };
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const key of LEGACY_STORAGE_KEYS) { const legacy = localStorage.getItem(key); if (legacy) { raw = legacy; break; } }
    }
    if (raw) {
      const d = JSON.parse(raw);
      const migratedProjects = (d.projects || def.projects).map((p) => ({ ...p, lifecycle: p.lifecycle || (p.stageIdx === STAGES.length - 1 ? "maintenance" : "active") }));
      const migratedExpenses = (d.expenses || def.expenses).map((e) => { const x = { category: "Other", projectId: "", productId: "", customerId: "", ...e }; return { ...x, costType: expenseTypeOf(x) }; });
      return { ...def, ...d, projects: migratedProjects, expenses: migratedExpenses };
    }
  } catch (e) {}
  return def;
}

function normaliseSharedData(raw, fallback) {
  const base = fallback || loadData();
  const d = raw && typeof raw === "object" ? raw : {};
  const projects = (Array.isArray(d.projects) ? d.projects : base.projects || []).map((p) => ({ ...p, lifecycle: p.lifecycle || (p.stageIdx === STAGES.length - 1 ? "maintenance" : "active") }));
  const expenses = (Array.isArray(d.expenses) ? d.expenses : base.expenses || []).map((e) => { const x = { category: "Other", projectId: "", productId: "", customerId: "", ...e }; return { ...x, costType: expenseTypeOf(x) }; });
  return {
    customers: Array.isArray(d.customers) ? d.customers : base.customers || [],
    projects,
    products: Array.isArray(d.products) ? d.products : base.products || [],
    tasks: Array.isArray(d.tasks) ? d.tasks : base.tasks || [],
    meetings: Array.isArray(d.meetings) ? d.meetings : base.meetings || [],
    proposals: Array.isArray(d.proposals) ? d.proposals : base.proposals || [],
    opportunities: Array.isArray(d.opportunities) ? d.opportunities : base.opportunities || [],
    discovery: d.discovery && typeof d.discovery === "object" ? d.discovery : base.discovery || {},
    expenses,
    payments: Array.isArray(d.payments) ? d.payments : base.payments || [],
    ideas: Array.isArray(d.ideas) ? d.ideas : base.ideas || [],
    settings: Array.isArray(d.settings) ? d.settings : base.settings || [],
    recurring: Array.isArray(d.recurring) ? d.recurring : base.recurring || [],
    leads: Array.isArray(d.leads) ? d.leads : base.leads || [],
    notes: Array.isArray(d.notes) ? d.notes : base.notes || [],
    subscriptions: Array.isArray(d.subscriptions) ? d.subscriptions : base.subscriptions || [],
  };
}

/* --------------------------- shared UI --------------------------- */
function Logo({ size = 34 }) {
  const id = "kg" + size;
  return (<svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
    <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor={C.cyan} /><stop offset="50%" stopColor={C.blue} /><stop offset="100%" stopColor={C.purple} /></linearGradient></defs>
    <rect x="6" y="6" width="88" height="88" rx="22" fill={`url(#${id})`} opacity="0.16" />
    <g fill={`url(#${id})`}><rect x="26" y="20" width="13" height="60" rx="3" /><polygon points="44,50 66,20 80,20 56,52" /><polygon points="56,52 80,80 65,80 47,56" /></g></svg>);
}
/* Tight gradient K glyph (no box) used as the first letter of the wordmark */
function KMark({ size = 22 }) {
  return (<span aria-hidden style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: size * 1.25, height: size * 1.25, borderRadius: size * 0.36, background: GRAD, color: C.gold, fontFamily: DISPLAY, fontWeight: 800, fontSize: size * 0.78, letterSpacing: "-0.04em", flex: "none" }}>Q</span>);
}
function Wordmark({ size = 18 }) {
  return (<div style={{ fontFamily: DISPLAY, fontWeight: 800, fontSize: size * 1.3, letterSpacing: "-0.045em", lineHeight: 1, color: C.navy }}>
    KAI-TE<span style={{ color: "#E8B700" }}>Q</span>
    <div style={{ fontFamily: FONT, fontSize: Math.max(7.5, size * 0.36), letterSpacing: "0.2em", fontWeight: 600, color: "#6B7A90", marginTop: 4 }}>OPERATIONS WORKSPACE</div></div>);
}
function FuturisticBackdrop({ strong = false }) {
  const blob = (w, pos, color) => <div style={{ position: "absolute", width: w, height: w, borderRadius: "50%", filter: "blur(80px)", background: color, ...pos }} />;
  return (<div aria-hidden="true" style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", zIndex: 0 }}>
    {blob(strong ? 620 : 520, { right: -160, top: -140 }, strong ? "rgba(255,212,59,.34)" : "rgba(255,212,59,.18)")}
    {blob(strong ? 700 : 560, { left: -220, bottom: -260 }, strong ? "rgba(120,170,235,.30)" : "rgba(120,170,235,.16)")}
    {strong && blob(380, { left: "42%", top: "38%" }, "rgba(255,246,204,.5)")}
  </div>);
}
function HealthPill({ health }) {
  const on = health === "on"; return (<span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ fontSize: 11, background: on ? "rgba(33,64,106,0.12)" : "rgba(255,138,0,0.14)", color: on ? C.cyan : C.orange }}>{on ? <CheckCircle2 size={12} /> : <AlertTriangle size={12} />}{on ? "On track" : "At risk"}</span>);
}
function RelHealth({ h }) { const x = HEALTH[h] || HEALTH.healthy; return (<span className="inline-flex items-center gap-1.5" style={{ fontSize: 12, color: x.color }}><Dot color={x.color} /> {x.label}</span>); }
const progressOf = (p) => Math.round((p.stageIdx / (STAGES.length - 1)) * 100);
function Pipeline({ stageIdx, compact = false }) {
  return (<div className="flex items-center" style={{ gap: compact ? 4 : 6 }}>{STAGES.map((s, i) => {
    const done = i < stageIdx, active = i === stageIdx, dot = compact ? 8 : 10;
    return (<React.Fragment key={s.key}>
      <div className="rounded-full" title={s.name} style={{ width: dot, height: dot, flexShrink: 0, background: done || active ? GRAD : "transparent", border: done || active ? "none" : `1.5px solid ${C.line}`, boxShadow: active ? `0 0 0 3px rgba(33,64,106,0.18)` : "none" }} />
      {i < STAGES.length - 1 && (<div style={{ height: 2, flex: 1, borderRadius: 2, background: i < stageIdx ? GRAD : C.line }} />)}</React.Fragment>); })}</div>);
}

/* due-date helper */

function userLabelFromEmail(email = "") {
  const e = email.toLowerCase();
  if (e === "kudzai.muriro@kai-teq.com") return "Kudzai";
  if (e === "tatenda.manyepa@kai-teq.com") return "Tatenda";
  const first = e.split("@")[0].split(".")[0] || "User";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function AuthLoading() {
  return <div className="min-h-screen relative overflow-hidden flex items-center justify-center" style={{ background: C.bg, fontFamily: FONT, color: C.text }}>
    <FuturisticBackdrop strong />
    <div className="relative text-center" style={{ zIndex: 1 }}><Wordmark size={30} /><div style={{ color: C.mut, fontSize: 12, marginTop: 18, letterSpacing: ".08em" }}>OPENING YOUR KAI-TEQ WORKSPACE…</div></div>
  </div>;
}

/* --------------------------- Login --------------------------- */
function Login({ onLogin }) {
  const [email, setEmail] = useState(() => { try { return localStorage.getItem("kt_last_email") || ""; } catch { return ""; } }); const [pw, setPw] = useState(""); const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(() => { try { return sessionStorage.getItem("kt_signout_msg") || ""; } catch { return ""; } });
  useEffect(() => { try { sessionStorage.removeItem("kt_signout_msg"); } catch {} }, []);
  const submit = async (e) => {
    e?.preventDefault?.();
    if (!email || !pw) { setErr("Enter your email and password to continue."); return; }
    if (!supabaseConfigured || !supabase) { setErr("Authentication is not configured yet. Please contact the KAI-TEQ administrator."); return; }
    setErr(""); setLoading(true);
    try { sessionStorage.setItem("kt_fresh_login", String(Date.now())); sessionStorage.setItem("kt_prompt_quick", "1"); } catch {}
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
    setLoading(false);
    if (error) { setErr("Email or password is incorrect."); return; }
    try { localStorage.setItem("kt_last_email", email.trim()); } catch {}
    if (data?.user) onLogin(userLabelFromEmail(data.user.email));
  };
  return (<div className="min-h-screen relative overflow-hidden" style={{ background: C.bg, fontFamily: FONT, color: C.text }}>
    <FuturisticBackdrop strong />
    <div className="relative min-h-screen flex items-center" style={{ zIndex: 1 }}>
      <div className="w-full mx-auto grid lg:grid-cols-2 gap-12 items-center px-6 sm:px-10 lg:px-16 py-10" style={{ maxWidth: 1320 }}>
        <section className="hidden lg:block" style={{ maxWidth: 520 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 10, padding: "6px 10px", border: `1px solid rgba(33,64,106,.22)`, borderRadius: 999, color: C.cyan, fontSize: 10.5, letterSpacing: ".16em", background: "rgba(33,64,106,.045)" }}>KAI-TEQ OPERATING SYSTEM</div>
          <h1 style={{ fontSize: 58, lineHeight: 1.02, letterSpacing: "-0.045em", fontWeight: 800, marginTop: 24, fontFamily: DISPLAY, color: C.navy }}>From Ideas to <span style={{ color: "#E8B700" }}>Impact.</span></h1>
          <p style={{ color: C.mut, fontSize: 16, lineHeight: 1.75, maxWidth: 440, marginTop: 18 }}>Customers, projects, finances and workflows connected in one place to help KAI-TEQ operate smarter, move faster and scale with confidence.</p>
          <div className="grid grid-cols-3 gap-3 mt-9" style={{ maxWidth: 470 }}>
            {[['01','OPERATE','Everything connected'],['02','AUTOMATE','Less manual work'],['03','SCALE','Built for growth']].map(([n,a,b])=><div key={n} style={{ padding: "14px 14px 13px", borderTop: `1px solid ${C.line}`, background: "linear-gradient(180deg, rgba(13,33,61,0.035), transparent)" }}><div style={{ color: C.cyan, fontSize: 9, letterSpacing: ".16em" }}>{n}</div><div style={{ fontSize: 11, letterSpacing: ".12em", marginTop: 8 }}>{a}</div><div style={{ color: C.mut2, fontSize: 10.5, marginTop: 4 }}>{b}</div></div>)}
          </div>
        </section>
        <section className="w-full" style={{ maxWidth: 490, justifySelf: "center" }}>
          <div className="rounded-2xl p-8 sm:p-10 relative" style={{ background: "linear-gradient(180deg, rgba(255,255,255,.92), rgba(255,255,255,.95))", border: `1px solid rgba(33,64,106,.28)`, boxShadow: "0 32px 90px rgba(13,33,61,0.168), 0 0 70px rgba(33,64,106,.08)", backdropFilter: "blur(18px)" }}>
            <div style={{ position: "absolute", width: 120, height: 2, left: 32, top: -1, background: GRAD, borderRadius: 2 }} />
            <div className="flex flex-col items-center text-center mb-8"><Wordmark size={31} />
              <div style={{ letterSpacing: "0.20em", fontSize: 10, color: "#9A7400", marginTop: 14, fontWeight: 600 }}>TEAM SIGN-IN</div></div>
            <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 4 }}>Welcome back</div>
            <div style={{ color: C.mut2, fontSize: 12, marginBottom: 22 }}>Sign in to your KAI-TEQ workspace</div>
            <form onSubmit={submit}>
            <label style={{ fontSize: 12, color: C.mut }}>Work email</label>
            <input type="email" name="username" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="firstname.lastname@kai-teq.com" className="w-full rounded-lg px-3 py-3 mt-1.5 mb-4 outline-none" style={{ background: "rgba(255,255,255,.82)", border: `1px solid ${C.line}`, color: C.text, fontSize: 14, boxShadow: "inset 0 1px 0 rgba(13,33,61,0.035)" }} />
            <label style={{ fontSize: 12, color: C.mut }}>Password</label>
            <input value={pw} type="password" name="password" autoComplete="current-password" onChange={(e) => setPw(e.target.value)} placeholder="••••••••" className="w-full rounded-lg px-3 py-3 mt-1.5 outline-none" style={{ background: "rgba(255,255,255,.82)", border: `1px solid ${C.line}`, color: C.text, fontSize: 14 }} />
            {err && <div style={{ color: C.orange, fontSize: 12, marginTop: 10 }}>{err}</div>}
            <button type="submit" disabled={loading} className="w-full rounded-lg py-3 mt-6 font-semibold" style={{ background: GOLD_GRAD, color: C.navy, fontSize: 14, boxShadow: "0 14px 30px -12px rgba(242,183,5,.7)", opacity: loading ? .72 : 1, cursor: loading ? "wait" : "pointer" }}>{loading ? "Signing in…" : <>Sign in <span style={{ marginLeft: 5 }}>→</span></>}</button>
            </form>
            <div style={{ minHeight: 22 }} />
          </div>
          <div className="flex items-center justify-center gap-3 mt-6" style={{ color: C.mut2, fontSize: 9.5, letterSpacing: ".15em" }}><span>PLAN</span><span style={{color:C.cyan}}>•</span><span>AUTOMATE</span><span style={{color:C.blue}}>•</span><span>DELIVER</span><span style={{color:C.purple}}>•</span><span>GROW</span></div>
        </section>
      </div>
    </div>
  </div>);
}

/* --------------------------- Sidebar --------------------------- */
/* Menu: grouped in the order work flows through the business.
   Pages folded into a parent (Map, AI opportunities, Manager alerts) are reached from that parent's tabs. */
const NAV_GROUPS = [
  { label: null, items: [{ key: "dashboard", label: "My Day", icon: LayoutDashboard, also: ["manager"] }] },
  { label: "Sell", items: [
    { key: "pipeline", label: "Pipeline", icon: Workflow },
    { key: "leads", label: "Leads", icon: Target },
    { key: "customers", label: "Customers", icon: Users, also: ["map"] },
    { key: "discovery", label: "Discovery", icon: Search, also: ["ai"] },
    { key: "proposals", label: "Proposals", icon: FileText },
  ] },
  { label: "Deliver", items: [
    { key: "projects", label: "Projects", icon: FolderKanban },
    { key: "tasks", label: "Tasks", icon: ListChecks },
    { key: "meetings", label: "Calendar", icon: CalendarDays },
  ] },
  { label: "Products", items: [{ key: "products", label: "Products", icon: Package, also: ["ideas"] }] },
  { label: "Money", items: [{ key: "finance", label: "Finance", icon: PoundSterling }] },
  { label: "Workspace", items: [
    { key: "email", label: "Email", icon: Mail },
    { key: "notes", label: "Notes", icon: NotebookPen },
    { key: "documents", label: "Documents", icon: Paperclip },
  ] },
];
const NAV_BOTTOM = [
  { key: "admin", label: "Team & Security", icon: ShieldCheck },
  { key: "workflow", label: "Help", icon: BookOpen },
];
const NAV = [...NAV_GROUPS.flatMap((g) => g.items), ...NAV_BOTTOM];
const navActive = (item, view) => item.key === view || (item.also || []).includes(view);
/* tabs shown above pages that have a folded-in companion page */
const SUBNAV = {
  dashboard: [["dashboard", "My Day"], ["manager", "AI briefing & alerts"]],
  manager: [["dashboard", "My Day"], ["manager", "AI briefing & alerts"]],
  customers: [["customers", "List"], ["map", "Map"]],
  map: [["customers", "List"], ["map", "Map"]],
  discovery: [["discovery", "Discovery notes"], ["ai", "AI opportunities"]],
  ai: [["discovery", "Discovery notes"], ["ai", "AI opportunities"]],
  products: [["products", "Products"], ["ideas", "Ideas & viability"]],
  ideas: [["products", "Products"], ["ideas", "Ideas & viability"]],
};
const QUICK_ADD = [
  { type: "task", label: "Task", icon: ListChecks },
  { type: "lead", label: "Lead", icon: Target },
  { type: "note", label: "Meeting notes", icon: NotebookPen },
  { type: "customer", label: "Customer", icon: Users },
  { type: "meeting", label: "Meeting", icon: CalendarDays },
  { type: "project", label: "Project", icon: FolderKanban },
  { type: "expense", label: "Cost", icon: Receipt },
  { type: "payment", label: "Payment / discovery fee", icon: CreditCard },
  { type: "recurring", label: "Regular business cost", icon: RefreshCw },
  { type: "proposal", label: "Proposal", icon: FileText },
  { type: "idea", label: "Product idea", icon: Lightbulb },
];
function useIsMobile(bp = 820) {
  const q = typeof window !== "undefined" ? window.matchMedia(`(max-width: ${bp}px)`) : null;
  const [m, setM] = useState(q ? q.matches : false);
  useEffect(() => { if (!q) return; const h = (e) => setM(e.matches); q.addEventListener("change", h); return () => q.removeEventListener("change", h); }, []);
  return m;
}
function QuickAddMenu({ open, onClose, onPick, style }) {
  if (!open) return null;
  return (<><div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
    <div style={{ position: "absolute", zIndex: 41, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14, boxShadow: "0 24px 50px -24px rgba(6,15,31,.45)", padding: 6, minWidth: 190, ...style }}>
      {QUICK_ADD.map((q) => { const Icon = q.icon; return (<button key={q.type} onClick={() => { onPick(q.type); onClose(); }} className="flex items-center gap-3 w-full rounded-lg px-3 py-2 text-left" style={{ fontSize: 13.5, color: C.text }} onMouseEnter={(e) => e.currentTarget.style.background = C.goldSoft} onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}><Icon size={16} style={{ color: C.mut }} />{q.label}</button>); })}
      <div style={{ fontSize: 10.5, color: C.mut2, padding: "6px 12px 4px" }}>Tip: press <b>N</b> anywhere</div>
    </div></>);
}
function NavButton({ item, view, setView, compact }) {
  const active = navActive(item, view), Icon = item.icon;
  return (<button onClick={() => setView(item.key)} className="flex items-center gap-3 rounded-lg px-3 text-left w-full" style={{ paddingTop: compact ? 7 : 9, paddingBottom: compact ? 7 : 9, color: active ? C.navy : C.mut, background: active ? C.goldSoft : "transparent", boxShadow: active ? `inset 3px 0 0 ${C.goldDeep}` : "none", fontSize: 13.5, fontWeight: active ? 600 : 500 }}><Icon size={17} style={{ color: active ? "#B88A00" : C.mut2 }} />{item.label}</button>);
}
function NavGroups({ view, setView }) {
  return (<nav className="flex flex-col">{NAV_GROUPS.map((g, i) => (<div key={i} style={{ marginTop: g.label ? 12 : 0 }}>
    {g.label && <div style={{ fontSize: 10, letterSpacing: ".16em", fontWeight: 600, color: C.mut2, padding: "0 12px 4px", textTransform: "uppercase" }}>{g.label}</div>}
    <div className="flex flex-col gap-0.5">{g.items.map((n) => <NavButton key={n.key} item={n} view={view} setView={setView} compact />)}</div></div>))}</nav>);
}
function SubNav({ view, setView }) {
  const tabs = SUBNAV[view]; if (!tabs) return null;
  return (<div className="flex gap-1 mb-5 p-1 rounded-xl" style={{ background: "rgba(13,33,61,.05)", width: "fit-content" }}>{tabs.map(([k, l]) => <button key={k} onClick={() => setView(k)} className="rounded-lg px-3 py-1.5" style={{ fontSize: 12.5, fontWeight: 600, color: view === k ? C.navy : C.mut, background: view === k ? "#fff" : "transparent", boxShadow: view === k ? "0 4px 12px -6px rgba(6,15,31,.3)" : "none" }}>{l}</button>)}</div>);
}
function SyncPill({ status }) {
  const st = status?.state || "idle";
  const map = { saving: ["Saving…", C.amber], saved: ["All changes saved", C.green], idle: ["Connected", C.green], offline: ["Offline · will sync later", C.amber], error: ["Not saving to the cloud", C.red] };
  const [label, color] = map[st] || map.idle;
  return (<div title={status?.detail || label} className="flex items-center gap-2 px-3 py-1.5 mb-2 rounded-lg" style={{ fontSize: 11.5, color: st === "error" ? C.red : C.mut, background: st === "error" ? "rgba(214,69,69,.08)" : "transparent" }}>
    <span style={{ width: 7, height: 7, borderRadius: 7, background: color, flex: "none" }} />{label}</div>);
}
function Sidebar({ view, setView, user, role = "member", onLogout, onLock, syncStatus, onQuickAdd }) {
  const [qa, setQa] = useState(false);
  useEffect(() => { const h = () => setQa(true); window.addEventListener("kt-quick-add", h); return () => window.removeEventListener("kt-quick-add", h); }, []);
  return (<aside className="flex flex-col justify-between relative" style={{ width: 232, background: "rgba(255,255,255,.82)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)", borderRight: `1px solid ${C.line}`, padding: 18, flexShrink: 0, boxShadow: "18px 0 50px rgba(13,33,61,0.05)", zIndex: 2, height: "100vh", position: "sticky", top: 0, overflowY: "auto" }}>
    <div><div className="mb-5 px-1"><Wordmark /></div>
      <div className="relative mb-4"><button onClick={() => setQa((o) => !o)} className="flex items-center justify-center gap-2 w-full rounded-xl py-2.5 font-semibold" style={{ background: GOLD_GRAD, color: C.navy, fontSize: 13.5, boxShadow: "0 12px 26px -14px rgba(242,183,5,.8)" }}><Plus size={16} /> New</button>
        <QuickAddMenu open={qa} onClose={() => setQa(false)} onPick={onQuickAdd} style={{ top: 48, left: 0, right: 0 }} /></div>
      <NavGroups view={view} setView={setView} /></div>
    <div style={{ marginTop: 18 }}><div className="flex flex-col gap-0.5 mb-2">{NAV_BOTTOM.map((n) => <NavButton key={n.key} item={n} view={view} setView={setView} compact />)}</div>
      <SyncPill status={syncStatus} /><div className="flex items-center gap-3 rounded-lg px-3 py-2.5 mb-2" style={{ background: C.panel2 }}><Avatar name={user} /><div style={{ lineHeight: 1.2 }}><div style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{FULLNAME[user]}</div><div style={{ fontSize: 11, color: C.mut2 }}>{role === "owner" ? "Owner" : role === "admin" ? "Admin" : "Member"}</div></div></div>
      <div className="flex justify-between"><button onClick={onLock} title="Lock the app (unlock with Face ID, PIN or password)" className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ color: C.mut, fontSize: 13, whiteSpace: "nowrap" }}><LockKeyhole size={15} /> Lock</button><button onClick={onLogout} className="flex items-center gap-2 px-3 py-2 rounded-lg" style={{ color: C.mut, fontSize: 13, whiteSpace: "nowrap" }}><LogOut size={16} /> Sign out</button></div></div></aside>);
}
function MobileBar({ view, setView, user, role, onLogout, onLock, syncStatus, onQuickAdd }) {
  const [more, setMore] = useState(false); const [qa, setQa] = useState(false);
  useEffect(() => { const h = () => setQa(true); window.addEventListener("kt-quick-add", h); return () => window.removeEventListener("kt-quick-add", h); }, []);
  const tabs = [NAV[0], NAV.find((n) => n.key === "customers"), NAV.find((n) => n.key === "tasks"), NAV.find((n) => n.key === "meetings")];
  const go = (k) => { setView(k); setMore(false); };
  const dot = { saving: C.amber, saved: C.green, idle: C.green, offline: C.amber, error: C.red }[syncStatus?.state] || C.green;
  return (<>
    <header className="flex items-center justify-between" style={{ position: "sticky", top: 0, zIndex: 30, padding: "12px 16px", background: "rgba(255,255,255,.88)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", borderBottom: `1px solid ${C.line}` }}>
      <Wordmark size={14} />
      <div className="flex items-center gap-3"><span title={syncStatus?.detail || ""} style={{ width: 9, height: 9, borderRadius: 9, background: dot }} />
        <div className="relative"><button onClick={() => setQa((o) => !o)} aria-label="New" className="flex items-center justify-center rounded-full" style={{ width: 38, height: 38, background: GOLD_GRAD, color: C.navy }}><Plus size={20} /></button>
          <QuickAddMenu open={qa} onClose={() => setQa(false)} onPick={onQuickAdd} style={{ top: 46, right: 0 }} /></div></div>
    </header>
    <nav className="flex" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 30, background: "rgba(255,255,255,.94)", backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)", borderTop: `1px solid ${C.line}`, paddingBottom: "env(safe-area-inset-bottom)" }}>
      {tabs.map((t) => { const Icon = t.icon, active = navActive(t, view); return (<button key={t.key} onClick={() => go(t.key)} className="flex-1 flex flex-col items-center gap-1" style={{ padding: "9px 0 8px", fontSize: 10.5, fontWeight: 600, color: active ? C.navy : C.mut2 }}><Icon size={20} style={{ color: active ? "#B88A00" : C.mut2 }} />{t.label}</button>); })}
      <button onClick={() => setMore(true)} className="flex-1 flex flex-col items-center gap-1" style={{ padding: "9px 0 8px", fontSize: 10.5, fontWeight: 600, color: more ? C.navy : C.mut2 }}><LayoutDashboard size={20} />More</button>
    </nav>
    {more && <div style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(13,33,61,.35)" }} onClick={() => setMore(false)}>
      <div onClick={(e) => e.stopPropagation()} style={{ position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "85vh", overflowY: "auto", background: "#fff", borderRadius: "22px 22px 0 0", padding: "14px 16px 28px" }}>
        <div style={{ width: 40, height: 4, borderRadius: 4, background: C.line, margin: "0 auto 12px" }} />
        <NavGroups view={view} setView={go} />
        <div className="flex flex-col gap-0.5 mt-3">{NAV_BOTTOM.map((n) => <NavButton key={n.key} item={n} view={view} setView={go} compact />)}</div>
        <div className="flex items-center justify-between mt-4 px-2"><div className="flex items-center gap-3"><Avatar name={user} /><div style={{ lineHeight: 1.2 }}><div style={{ fontSize: 13, color: C.text, fontWeight: 600 }}>{FULLNAME[user]}</div><div style={{ fontSize: 11, color: C.mut2 }}>{role === "owner" ? "Owner" : role === "admin" ? "Admin" : "Member"}</div></div></div>
          <div className="flex gap-4"><button onClick={() => { setMore(false); onLock(); }} className="flex items-center gap-2" style={{ color: C.mut, fontSize: 13 }}><LockKeyhole size={15} /> Lock</button><button onClick={onLogout} className="flex items-center gap-2" style={{ color: C.mut, fontSize: 13 }}><LogOut size={16} /> Sign out</button></div></div>
      </div></div>}
  </>);
}

/* --------------------------- My Day --------------------------- */
function MyDay({ user, customers, projects, products = [], proposals, opportunities, meetings, expenses, tasks, setView, setActiveProject, onMoveTask, onQuickAdd }) {
  const [scope, setScope] = useState("me"); const { pushToast, actions } = useApp();
  const replan = (t, k) => { const next = t.myDay === k ? "" : k; actions.updateTask(t.id, planPatch(next)); pushToast?.(next ? `“${t.title}” is on ${PLAN_LABEL[next]}.` : `“${t.title}” taken off ${PLAN_LABEL[k]}.`, "good"); };
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dayMs = 86400000, t0 = today.getTime();
  const mine = (t) => scope === "everyone" || t.assignee === user;
  const open = tasks.filter((t) => t.col !== "done" && mine(t));
  const dueAt = (t) => t.due ? new Date(t.due + "T00:00:00").getTime() : null;
  const overdue = open.filter((t) => dueAt(t) !== null && dueAt(t) < t0);
  /* Today = due today, or put on My Day. This week = due in the next 7 days, or planned for this week. */
  const dueToday = open.filter((t) => !overdue.includes(t) && (dueAt(t) === t0 || t.myDay === "today"));
  const thisWeek = open.filter((t) => !overdue.includes(t) && !dueToday.includes(t) && (t.myDay === "week" || (dueAt(t) !== null && dueAt(t) > t0 && dueAt(t) <= t0 + 7 * dayMs)));
  const inProgress = open.filter((t) => t.col === "doing" && !overdue.includes(t) && !dueToday.includes(t) && !thisWeek.includes(t));
  const meetMine = (m) => scope === "everyone" || !m.lead || m.lead === user;
  const upcoming = meetings.filter((m) => m.start && new Date(m.start).getTime() >= t0 && meetMine(m)).sort((a, b) => new Date(a.start) - new Date(b.start));
  const todaysMeetings = upcoming.filter((m) => new Date(m.start).getTime() < t0 + dayMs);
  const nextMeetings = upcoming.filter((m) => new Date(m.start).getTime() >= t0 + dayMs).slice(0, 4);
  const outstanding = projects.reduce((a, p) => a + Math.max(0, (Number(p.value) || 0) - (Number(p.paid) || 0)), 0);
  const revenue = projects.reduce((a, p) => a + (Number(p.revenueRecognised) || 0), 0);
  const recurring = projects.filter((p) => p.lifecycle === "maintenance").reduce((a, p) => a + (Number(p.retainer) || 0), 0);
  const sent = proposals.filter((p) => p.status === "sent");
  const atRisk = customers.filter((c) => c.health === "risk");
  const highOpp = opportunities.filter((o) => oppPriority(o).label === "High priority" && !["declined", "delivered"].includes(o.status));
  const attention = [
    sent.length && { n: sent.length, text: `proposal${sent.length === 1 ? "" : "s"} waiting for a decision`, view: "proposals", color: C.amber },
    atRisk.length && { n: atRisk.length, text: `customer${atRisk.length === 1 ? "" : "s"} marked at risk`, view: "customers", color: C.red },
    highOpp.length && { n: highOpp.length, text: `high-priority AI opportunit${highOpp.length === 1 ? "y" : "ies"} to review`, view: "ai", color: C.purple },
    outstanding > 0 && { n: gbp(outstanding), text: "owed to KAI-TEQ", view: "finance", color: C.orange },
  ].filter(Boolean);
  const active = projects.filter((p) => (p.lifecycle || "active") === "active");
  const hour = new Date().getHours(); const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const where = (t) => t.customerId ? custName(customers, t.customerId) : t.projectId === "internal" ? "Internal" : (projects.find((p) => p.id === t.projectId)?.name || products.find((p) => p.id === t.projectId)?.name || "");
  const TaskRow = ({ t, tone }) => (<div className="flex items-center gap-3" style={{ padding: "10px 4px", borderBottom: `1px solid ${C.line}` }}>
    <button title="Mark done" aria-label={`Mark “${t.title}” done`} onClick={() => { onMoveTask(t.id, "done"); pushToast?.(`“${t.title}” marked done. It's now in Tasks → Done.`, "good"); }} className="flex items-center justify-center rounded-full" style={{ width: 20, height: 20, border: `1.5px solid ${tone || C.mut2}`, flex: "none" }} onMouseEnter={(e) => e.currentTarget.style.background = C.goldSoft} onMouseLeave={(e) => e.currentTarget.style.background = "transparent"} />
    <div className="flex-1 min-w-0"><div style={{ fontSize: 13.5, color: C.text, fontWeight: 550 }} className="truncate">{t.title}</div><div style={{ fontSize: 11.5, color: C.mut2 }}>{[where(t), scope === "everyone" ? t.assignee : null].filter(Boolean).join(" · ")}</div></div>
    {t.due && <span style={{ fontSize: 11.5, color: tone || C.mut, whiteSpace: "nowrap" }}>{new Date(t.due + "T00:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}</span>}
    <div className="flex items-center gap-2.5" style={{ flex: "none" }}>
      <button className="kt-plan-btn" title={t.myDay === "today" ? "Take off My Day" : "Add to My Day"} aria-label={t.myDay === "today" ? `Take “${t.title}” off My Day` : `Add “${t.title}” to My Day`} onClick={() => replan(t, "today")} style={{ color: t.myDay === "today" ? C.goldDeep : C.mut2 }}><Sun size={14} /></button>
      <button className="kt-plan-btn" title={t.myDay === "week" ? "Take off This week" : "Plan for this week"} aria-label={t.myDay === "week" ? `Take “${t.title}” off This week` : `Plan “${t.title}” for this week`} onClick={() => replan(t, "week")} style={{ color: t.myDay === "week" ? C.goldDeep : C.mut2 }}><CalendarDays size={14} /></button>
      <button className="kt-plan-btn" title="Edit task" aria-label={`Edit “${t.title}”`} onClick={() => actions.openModal({ type: "task", data: t })} style={{ color: C.mut2 }}><Pencil size={13} /></button></div></div>);
  const Section = ({ title, list, tone, empty }) => (<div className="mb-4"><div className="flex items-center gap-2 mb-1"><span style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", color: tone || C.mut, textTransform: "uppercase" }}>{title}</span><span style={{ fontSize: 11, color: C.mut2 }}>{list.length}</span></div>
    {list.length ? list.map((t) => <TaskRow key={t.id} t={t} tone={tone} />) : <div style={{ fontSize: 12.5, color: C.mut2, padding: "8px 4px" }}>{empty}</div>}</div>);
  const MeetingRow = ({ m }) => (<div className="flex items-start gap-3" style={{ padding: "10px 0", borderBottom: `1px solid ${C.line}` }}><Video size={16} style={{ color: C.mut, marginTop: 2 }} /><div className="min-w-0"><div style={{ fontSize: 13.5, fontWeight: 600, color: C.text }} className="truncate">{m.title}</div><div style={{ fontSize: 11.5, color: C.mut2 }}>{meetingWhen(m)}{m.customerId ? " · " + meetWho(customers, m) : ""}</div>{m.teamsJoinUrl && <div className="mt-1.5"><JoinTeamsButton meeting={m} small /></div>}</div></div>);
  return (<div>
    <div className="flex items-end justify-between flex-wrap gap-3 mb-6"><div><h1 style={{ fontSize: 28, fontWeight: 700, color: C.text, letterSpacing: "-0.03em", fontFamily: DISPLAY }}>{greet}, {user}</h1><p style={{ color: C.mut, fontSize: 13, marginTop: 4 }}>{new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} · here's what needs you today.</p></div>
      <div className="flex gap-1 p-1 rounded-xl" style={{ background: "rgba(13,33,61,.05)" }}>{[["me", "My work"], ["everyone", "Everyone"]].map(([k, l]) => <button key={k} onClick={() => setScope(k)} className="rounded-lg px-3 py-1.5" style={{ fontSize: 12.5, fontWeight: 600, color: scope === k ? C.navy : C.mut, background: scope === k ? "#fff" : "transparent", boxShadow: scope === k ? "0 4px 12px -6px rgba(6,15,31,.3)" : "none" }}>{l}</button>)}</div></div>
    <div className="grid grid-cols-4 gap-3 mb-6"><Stat label="Overdue" value={overdue.length} accent={overdue.length ? C.red : C.green} /><Stat label="Today" value={dueToday.length} accent={C.amber} /><Stat label="Meetings today" value={todaysMeetings.length} accent={C.cyan} /><Stat label="Owed to KAI-TEQ" value={gbp(outstanding)} accent={C.orange} /></div>
    <div className="grid grid-cols-3 gap-5">
      <div className="col-span-2">
        <Card style={{ padding: 18, marginBottom: 18 }}><div className="flex items-center justify-between mb-3"><h2 style={{ fontSize: 15, fontWeight: 650, color: C.text }}>{scope === "me" ? "Your tasks" : "Team tasks"}</h2><div className="flex gap-3"><button onClick={() => onQuickAdd("task")} style={{ fontSize: 12, color: C.cyan, fontWeight: 600 }}>+ Add task</button><button onClick={() => setView("tasks")} style={{ fontSize: 12, color: C.cyan }}>All tasks</button></div></div>
          <Section title="Overdue" list={overdue} tone={C.red} empty="Nothing overdue." />
          <Section title="Today" list={dueToday} tone={C.amber} empty="Nothing due today." />
          <Section title="This week" list={thisWeek} empty="Nothing planned or due this week." />
          {inProgress.length > 0 && <Section title="In progress" list={inProgress} empty="" />}
        </Card>
        <div className="flex items-center justify-between mb-3"><h2 style={{ fontSize: 15, fontWeight: 650, color: C.text }}>Active engagements</h2><button onClick={() => setView("projects")} style={{ fontSize: 12, color: C.cyan }}>View all</button></div>
        <div className="flex flex-col gap-3">{active.map((p) => (<Card key={p.id} className="cursor-pointer" style={{ padding: 16 }}><div onClick={() => { setActiveProject(p.id); setView("projects"); }}><div className="flex items-center justify-between mb-1 gap-2 flex-wrap"><span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{p.name} <span style={{ fontSize: 12, color: C.mut, fontWeight: 400 }}>· {custName(customers, p.customerId)}</span></span><HealthPill health={p.health} /></div><div style={{ fontSize: 12, color: C.mut2, marginBottom: 10 }}>{STAGES[p.stageIdx]?.name} · {p.value ? gbp(p.value) : "Pre-sales"}</div><Pipeline stageIdx={p.stageIdx} compact /></div></Card>))}{!active.length && <Card style={{ padding: 16 }}><span style={{ color: C.mut, fontSize: 13 }}>No active engagements.</span></Card>}</div>
      </div>
      <div>
        <Card style={{ padding: 18, marginBottom: 18 }}><h2 style={{ fontSize: 15, fontWeight: 650, color: C.text, marginBottom: 4 }}>Meetings</h2>
          {todaysMeetings.length > 0 && <><div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", color: C.amber, marginTop: 8 }}>TODAY</div>{todaysMeetings.map((m) => <MeetingRow key={m.id} m={m} />)}</>}
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: ".12em", color: C.mut, marginTop: 10 }}>COMING UP</div>{nextMeetings.map((m) => <MeetingRow key={m.id} m={m} />)}{!nextMeetings.length && <div style={{ fontSize: 12.5, color: C.mut2, padding: "8px 0" }}>No meetings booked.</div>}
          <button onClick={() => onQuickAdd("meeting")} style={{ fontSize: 12, color: C.cyan, fontWeight: 600, marginTop: 10 }}>+ Book meeting</button></Card>
        <Card style={{ padding: 18, marginBottom: 18 }}><h2 style={{ fontSize: 15, fontWeight: 650, color: C.text, marginBottom: 10 }}>Needs attention</h2>
          {attention.map((a, i) => <button key={i} onClick={() => setView(a.view)} className="flex items-center gap-3 w-full text-left" style={{ padding: "9px 0", borderBottom: `1px solid ${C.line}` }}><span style={{ minWidth: 30, height: 26, padding: "0 7px", borderRadius: 8, display: "inline-flex", alignItems: "center", justifyContent: "center", background: `${a.color}18`, color: a.color, fontWeight: 700, fontSize: 12 }}>{a.n}</span><span style={{ fontSize: 12.5, color: C.text }}>{a.text}</span><ChevronRight size={14} style={{ color: C.mut2, marginLeft: "auto" }} /></button>)}
          {!attention.length && <div style={{ fontSize: 12.5, color: C.green }}>All clear. Nothing is waiting on you.</div>}</Card>
        <Card style={{ padding: 18 }}><h2 style={{ fontSize: 15, fontWeight: 650, color: C.text, marginBottom: 10 }}>Money</h2>
          {[["Revenue recognised", gbp(revenue)], ["Owed to KAI-TEQ", gbp(outstanding)], ["Recurring / month", gbp(recurring)]].map(([l, v]) => <div key={l} className="flex justify-between" style={{ fontSize: 13, padding: "6px 0" }}><span style={{ color: C.mut }}>{l}</span><b style={{ color: C.text }}>{v}</b></div>)}
          <button onClick={() => setView("finance")} style={{ fontSize: 12, color: C.cyan, marginTop: 6 }}>Open Finance</button></Card>
      </div>
    </div>
  </div>);
}

/* --------------------------- Dashboard --------------------------- */
function Dashboard({ customers, projects, proposals, opportunities, meetings, expenses, setView, setActiveProject }) {
  const revenue = projects.reduce((a, p) => a + (Number(p.revenueRecognised) || 0), 0);
  const outstanding = projects.reduce((a, p) => a + Math.max(0, (Number(p.value) || 0) - (Number(p.paid) || 0)), 0);
  const recurring = projects.filter((p) => p.lifecycle === "maintenance").reduce((a, p) => a + (Number(p.retainer) || 0), 0);
  const costs = expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const profit = revenue - costs;
  const active = projects.filter((p) => (p.lifecycle || "active") !== "archived");
  const stats = [
    { label: "Revenue recognised", value: gbp(revenue), accent: C.green },
    { label: "Costs", value: gbp(costs), accent: C.amber },
    { label: "Profit", value: gbp(profit), accent: C.cyan },
    { label: "Outstanding", value: gbp(outstanding), accent: C.orange },
    { label: "Recurring / mo", value: gbp(recurring), accent: C.purple },
  ];
  return (<div><Topbar title="Dashboard" sub="KAI-TEQ at a glance — delivery, cash and customer activity." />
    <div className="grid grid-cols-5 gap-3 mb-6">{stats.map((x) => <Stat key={x.label} {...x} />)}</div>
    <div className="grid grid-cols-3 gap-5">
      <div className="col-span-2">
        <div className="flex items-center justify-between mb-3"><h2 style={{ fontSize: 15, fontWeight: 600, color: C.text }}>Active engagements</h2><button onClick={() => setView("projects")} style={{ fontSize: 12, color: C.cyan }}>View all</button></div>
        <div className="flex flex-col gap-3">{active.map((p) => { const st = projectStatus(p); const cost = projectCosts(expenses, p.id); return (<Card key={p.id} className="cursor-pointer" style={{ padding: 16 }}><div onClick={() => { setActiveProject(p.id); setView("projects"); }}>
          <div className="flex items-center justify-between mb-1"><div className="flex items-center gap-2"><span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{p.name}</span><Chip label={st.label} color={st.color} /><HealthPill health={p.health} /></div><span style={{ fontSize: 12, color: C.mut }}>{custName(customers, p.customerId)}</span></div>
          <div className="flex items-center justify-between mb-3" style={{ fontSize: 12, color: C.mut2 }}><span>{STAGES[p.stageIdx].name} · {p.value ? gbp(p.value) : "Pre-sales"}</span><span>{gbp(p.revenueRecognised)} revenue · {gbp(cost)} cost · {gbp(projectProfit(p, expenses))} profit</span></div>
          <Pipeline stageIdx={p.stageIdx} compact /></div></Card>); })}{active.length === 0 && <Card style={{padding:16}}><span style={{color:C.mut}}>No active engagements.</span></Card>}</div></div>
      <div><h2 style={{ fontSize: 15, fontWeight: 600, color: C.text, marginBottom: 12 }}>Upcoming meetings</h2>
        <div className="flex flex-col gap-2 mb-5">{meetings.slice(0, 4).map((m) => (<Card key={m.id} style={{ padding: 12 }}><div className="flex items-center gap-2 mb-1"><Video size={14} style={{ color: C.cyan }} /><span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{m.title}</span></div><div style={{ fontSize: 12, color: C.mut }}>{meetWho(customers, m)}</div><div className="flex items-center gap-1 mt-1" style={{ fontSize: 11, color: C.mut2 }}><Clock size={11} /> {meetingWhen(m)}</div></Card>))}{meetings.length === 0 && <Card style={{ padding: 14 }}><span style={{ fontSize: 12, color: C.mut2 }}>No meetings scheduled.</span></Card>}</div>
        <Card style={{padding:14, background:C.panel2}}><div style={{fontSize:12,fontWeight:600,color:C.text}}>Business pulse</div><div style={{fontSize:11.5,color:C.mut,marginTop:6,lineHeight:1.5}}>{customers.length} customers · {active.length} live engagements · {projects.filter(p=>p.lifecycle==="maintenance").length} in maintenance & support.</div></Card>
      </div></div></div>);
}

/* --------------------------- Customers --------------------------- */
function PersonFields({ title, hint, v = {}, onChange }) {
  const set = (k, x) => onChange({ ...v, [k]: x });
  return (<div className="rounded-xl p-3" style={{ border: `1px solid ${C.line}`, background: C.panel2 }}>
    <div style={{ fontSize: 12, fontWeight: 650, color: C.navy }}>{title}</div>{hint && <div style={{ fontSize: 11, color: C.mut2, marginBottom: 6 }}>{hint}</div>}
    <div className="grid grid-cols-3 gap-3">
      <Field label="Name"><input style={inputStyle} value={v.name || ""} onChange={(e) => set("name", e.target.value)} onBlur={(e) => set("name", capWords(e.target.value))} /></Field>
      <Field label="Email"><input style={inputStyle} type="email" value={v.email || ""} onChange={(e) => set("email", e.target.value)} /></Field>
      <Field label="Phone"><input style={inputStyle} value={v.phone || ""} onChange={(e) => set("phone", e.target.value)} /></Field>
    </div></div>);
}
function CustomerModal({ customer, onClose, onSave }) {
  const [f, setF] = useState(() => { const base = customer || { id: "c" + Date.now(), company: "", industry: "", website: "", status: "Discovery", health: "healthy", source: "Referral", contacts: { owner: "", manager: "", accounts: "", technical: "" }, services: [], notes: "" }; const ct = { owner: "", manager: "", accounts: "", technical: "", ...(base.contacts || {}) };
    return { contactName: ct.owner || "", email: "", phone: "", address: "", ...base, contacts: ct, businessManager: base.businessManager || { name: ct.manager || "", email: "", phone: "" }, technicalManager: base.technicalManager || { name: ct.technical || "", email: "", phone: "" } }; });
  const [busy, setBusy] = useState(false); const { actions: A } = useApp();
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const setC = (k, v) => setF((s) => ({ ...s, contacts: { ...s.contacts, [k]: v } }));
  const cap = (k) => (e) => set(k, capWords(e.target.value));
  const save = async () => { if (!f.company.trim()) return; setBusy(true);
    const bm = { ...f.businessManager, name: capWords(f.businessManager.name || "") }, tm = { ...f.technicalManager, name: capWords(f.technicalManager.name || "") };
    const locChanged = !customer || customer.city !== f.city || customer.postcode !== f.postcode;
    const manual = f.lat !== "" && f.lat != null && f.lng !== "" && f.lng != null && customer && (customer.lat !== f.lat || customer.lng !== f.lng);
    let rec = { ...f, company: capWords(f.company.trim()), industry: capWords(f.industry || ""), city: capWords(f.city || ""), postcode: String(f.postcode || "").trim().toUpperCase(), email: (f.email || "").trim().toLowerCase(), phone: (f.phone || "").trim(), contactName: capWords((f.contactName || "").trim()), businessManager: bm, technicalManager: tm,
      contacts: { ...f.contacts, owner: capWords(f.contacts.owner || f.contactName || ""), manager: bm.name, technical: tm.name, accounts: capWords(f.contacts.accounts || "") }, services: Array.isArray(f.services) ? f.services : String(f.services).split(",").map((x) => x.trim()).filter(Boolean) };
    const needsPin = !manual && (locChanged || (typeof rec.lat !== "number" && !rec.geocodeTried));
    if (needsPin && locChanged) { delete rec.lat; delete rec.lng; }
    /* save straight away; the map pin is looked up in the background and added when it arrives */
    setBusy(false); onSave(rec); onClose();
    if (needsPin && (rec.city || rec.postcode)) withCoords(rec, locChanged ? null : customer).then((r) => { if (typeof r.lat === "number") A.patchRecord("customers", rec.id, { lat: r.lat, lng: r.lng, geocodedAt: r.geocodedAt }); }).catch(() => {}); };
  const servicesStr = Array.isArray(f.services) ? f.services.join(", ") : f.services;
  return (<Modal wide title={customer ? "Edit Customer" : "New Customer"} onClose={onClose} onSave={save} saveLabel={busy ? "Saving…" : "Save Customer"}>
    <div style={{fontSize:12,color:C.cyan,fontWeight:600}}>Main Contact — used to fill in emails, WhatsApp, invoices and signing</div>
    <div className="grid grid-cols-3 gap-3">
      <Field label="Contact Name"><input style={inputStyle} value={f.contactName} onChange={(e) => set("contactName", e.target.value)} onBlur={cap("contactName")} placeholder="e.g. Samia Khan" /></Field>
      <Field label="Email"><input style={inputStyle} type="email" value={f.email} onChange={(e) => set("email", e.target.value)} placeholder="samia@company.co.uk" /></Field>
      <Field label="Mobile / WhatsApp"><input style={inputStyle} value={f.phone} onChange={(e) => set("phone", e.target.value)} placeholder="07700 900123" /></Field>
    </div>
    <Field label="Billing Address (For Invoices)"><input style={inputStyle} value={f.address} onChange={(e) => set("address", e.target.value)} placeholder="Street, town, postcode" /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Company Name"><input style={inputStyle} value={f.company} onChange={(e) => set("company", e.target.value)} onBlur={cap("company")} placeholder="e.g. The Hair Studio" /></Field>
      <Field label="Industry"><input style={inputStyle} value={f.industry} onChange={(e) => set("industry", e.target.value)} onBlur={cap("industry")} placeholder="e.g. Beauty" /></Field>
      <Field label="Website"><input style={inputStyle} value={f.website} onChange={(e) => set("website", e.target.value)} placeholder="example.co.uk" /></Field>
      <Field label="Status"><select style={inputStyle} value={f.status} onChange={(e) => set("status", e.target.value)}>{["Lead", "Discovery", "Proposal", "Active", "Retainer", "Closed"].map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Relationship Health"><select style={inputStyle} value={f.health} onChange={(e) => set("health", e.target.value)}>{Object.keys(HEALTH).map((k) => <option key={k} value={k}>{HEALTH[k].label}</option>)}</select></Field>
      <Field label="How We Won Them (Source)"><select style={inputStyle} value={f.source || "Other"} onChange={(e) => set("source", e.target.value)}>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <Field label="Services (Comma Separated)"><input style={inputStyle} value={servicesStr} onChange={(e) => set("services", e.target.value)} placeholder="Website, Branding" /></Field>
    </div>
    <div className="grid grid-cols-3 gap-3">
      <Field label="City / Town"><input style={inputStyle} value={f.city || ""} onChange={(e) => set("city", e.target.value)} onBlur={cap("city")} placeholder="e.g. Derby" /></Field>
      <Field label="Postcode"><input style={inputStyle} value={f.postcode || ""} onChange={(e) => set("postcode", e.target.value)} placeholder="e.g. DE1 2AB" /></Field>
      <Field label="Country"><input style={inputStyle} value={f.country || "United Kingdom"} onChange={(e) => set("country", e.target.value)} /></Field>
    </div>
    <div style={{ fontSize: 11, color: C.mut2, marginTop: -4 }}>The map pin is placed automatically from the postcode or city when you save.{typeof f.lat === "number" ? ` Current pin: ${f.lat.toFixed(3)}, ${f.lng.toFixed(3)}.` : ""}</div>
    <PersonFields title="Business Manager" hint="Decision maker for budgets, contracts and sign-off" v={f.businessManager} onChange={(v) => set("businessManager", v)} />
    <PersonFields title="Technical Manager" hint="Our go-to person for systems, access and IT" v={f.technicalManager} onChange={(v) => set("technicalManager", v)} />
    <div className="grid grid-cols-2 gap-3">
      <Field label="Owner / Director"><input style={inputStyle} value={f.contacts.owner} onChange={(e) => setC("owner", e.target.value)} onBlur={(e) => setC("owner", capWords(e.target.value))} /></Field>
      <Field label="Accounts Contact"><input style={inputStyle} value={f.contacts.accounts} onChange={(e) => setC("accounts", e.target.value)} onBlur={(e) => setC("accounts", capWords(e.target.value))} /></Field>
    </div>
    <Field label="Notes"><textarea rows={3} style={{ ...inputStyle, resize: "vertical" }} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
  </Modal>);
}

function Customers({ customers, projects, tasks, meetings, proposals, opportunities = [], discovery, expenses, onNew, onEdit, onDelete, setActiveProject, setView, activeCustomer, setActiveCustomer, onScheduleMeeting }) {
  const openId = activeCustomer; const setOpenId = setActiveCustomer;
  const [tab, setTab] = useState("overview");
  const { payments, actions, subscriptions = [], products = [] } = useApp(); const om = actions.openModal;
  const c = customers.find((x) => x.id === openId);
  const custProjects = (id) => projects.filter((p) => p.customerId === id);
  if (c) {
    const ps = custProjects(c.id); const pids = ps.map((p) => p.id);
    const cms = meetings.filter((m) => m.customerId === c.id);
    const qs = proposals.filter((q) => q.customerId === c.id);
    const opps = opportunities.filter((o) => o.customerId === c.id);
    const cTasks = tasks.filter((t) => t.customerId === c.id || pids.includes(t.projectId));
    const cExpenses = expenses.filter((e) => e.customerId === c.id || pids.includes(e.projectId));
    const cPays = payments.filter((x) => x.customerId === c.id || pids.includes(x.projectId));
    const revenue = ps.reduce((a,p)=>a+(Number(p.revenueRecognised)||0),0) + cPays.filter((x)=>!x.projectId&&x.status==="paid").reduce((a,x)=>a+(Number(x.amount)||0),0);
    const costs = cExpenses.reduce((a,e)=>a+(Number(e.amount)||0),0);
    const profit = revenue-costs;
    const recurring = ps.filter(p=>p.lifecycle==="maintenance").reduce((a,p)=>a+(Number(p.retainer)||0),0) + subscriptions.filter(s=>s.customerId===c.id&&s.status==="active").reduce((a,s)=>a+subMonthly(s),0);
    const tabs = [["overview","Overview"],["delivery","Projects & Tasks"],["activity","Activity"],["commercial","Commercial"],["products","Our Products"],["growth","Discovery & AI"],["docs","Documents"]];
    return (<div>
      <button onClick={() => { setOpenId(null); setTab("overview"); }} className="flex items-center gap-1 mb-4" style={{ color: C.mut, fontSize: 13 }}><ChevronRight size={14} style={{ transform: "rotate(180deg)" }} /> All customers</button>
      <div className="flex items-start justify-between mb-5"><div><div className="flex items-center gap-3"><h1 style={{ fontSize: 22, fontWeight: 600, color: C.text }}>{c.company}</h1><Chip label={c.status} color={C.cyan} /></div><div className="flex items-center gap-3 mt-1" style={{ fontSize: 13, color: C.mut }}><Briefcase size={14} /> {c.industry || "—"} · <RelHealth h={c.health} />{c.city ? <span className="flex items-center gap-1"> · <MapPin size={13} /> {c.city}</span> : null}</div></div>
        <div className="flex gap-2 flex-wrap">{(c.email||c.phone)&&<Btn onClick={()=>om({type:"send",customerId:c.id,subject:"",text:`Hi ${firstName(c)||"there"},\n\n`})}><Send size={14}/> Message</Btn>}<Btn onClick={() => onEdit(c)}><Pencil size={14} /> Edit</Btn><button onClick={() => { const message=`Delete ${c.company}? This permanently removes the customer and all linked projects, tasks, meetings, proposals, discovery, AI opportunities and project costs.`; if(window.confirm(message)){ onDelete(c.id); setOpenId(null); } }} className="flex items-center gap-2 rounded-lg px-3 py-2" style={{background:C.panel2,color:C.red,border:`1px solid ${C.line}`,fontSize:12}}><Trash2 size={14}/> Delete</button></div></div>
      <div className="grid grid-cols-5 gap-3 mb-5"><Stat label="Lifetime revenue" value={gbp(revenue)} accent={C.green}/><Stat label="Costs" value={gbp(costs)} accent={C.amber}/><Stat label="Profit" value={gbp(profit)} accent={C.cyan}/><Stat label="Projects" value={ps.length} accent={C.blue}/><Stat label="Recurring / mo" value={gbp(recurring)} accent={C.purple}/></div>
      <div className="flex gap-2 mb-5 flex-wrap">{tabs.map(([k,l])=><button key={k} onClick={()=>setTab(k)} className="rounded-lg px-3 py-2" style={{fontSize:12,fontWeight:600,color:tab===k?C.navy:C.mut,background:tab===k?"rgba(33,64,106,.18)":C.panel2,border:`1px solid ${tab===k?C.blue:C.line}`}}>{l}</button>)}</div>
      {tab==="overview" && <div className="grid grid-cols-3 gap-5"><Card style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:12}}>Customer profile</h3>{[["Contact",c.contactName],["Email",c.email],["Mobile",c.phone],["Website",c.website],["Location",[c.city,c.postcode,c.country].filter(Boolean).join(", ")],["Source",c.source],["Owner",c.contacts?.owner],["Business manager",[c.businessManager?.name||c.contacts?.manager,c.businessManager?.email,c.businessManager?.phone].filter(Boolean).join(" · ")],["Technical manager",[c.technicalManager?.name||c.contacts?.technical,c.technicalManager?.email,c.technicalManager?.phone].filter(Boolean).join(" · ")],["Accounts",c.contacts?.accounts]].map(([k,v])=><div key={k} className="flex justify-between mb-2.5" style={{fontSize:12.5}}><span style={{color:C.mut2}}>{k}</span><span style={{color:C.text,textAlign:"right"}}>{v||"—"}</span></div>)}<div className="mt-3 pt-3" style={{borderTop:`1px solid ${C.line}`}}><div style={{fontSize:12,color:C.mut2,marginBottom:6}}>Services</div><div className="flex flex-wrap gap-1.5">{(c.services||[]).map(x=><Chip key={x} label={x} color={C.cyan}/>)}</div></div></Card>
        <Card className="col-span-2" style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:8}}>Account summary</h3><p style={{fontSize:13,color:C.mut,lineHeight:1.6}}>{c.notes||"No account notes yet."}</p>{c.discoverySummary&&<><h3 style={{fontSize:13,fontWeight:600,color:C.text,margin:"18px 0 8px"}}>Discovery summary</h3><div className="rounded-lg p-3" style={{background:C.panel2,border:`1px solid ${C.line}`,fontSize:12.5,color:C.mut,lineHeight:1.6,whiteSpace:"pre-wrap"}}>{c.discoverySummary}</div></>}</Card></div>}
      {tab==="delivery" && <div><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:10}}>Projects</h3><div className="flex flex-col gap-2 mb-5">{ps.map(p=>{const st=projectStatus(p); return <Card key={p.id} className="cursor-pointer" style={{padding:14}}><div onClick={()=>{setActiveProject(p.id);setView("projects")}} className="flex items-center justify-between"><div><div className="flex items-center gap-2"><span style={{fontSize:13.5,fontWeight:600,color:C.text}}>{p.name}</span><Chip label={st.label} color={st.color}/></div><div style={{fontSize:11.5,color:C.mut,marginTop:4}}>{STAGES[p.stageIdx].name} · {cTasks.filter(t=>t.projectId===p.id&&t.col!=="done").length} open tasks</div></div><span style={{fontSize:12,color:C.cyan}}>{gbp(p.revenueRecognised)} recognised →</span></div></Card>})}{!ps.length&&<Card style={{padding:14}}><span style={{color:C.mut}}>No projects yet.</span></Card>}</div></div>}
      {tab==="activity" && (()=>{const timeline=[
        ...cms.map(m=>({id:"m"+m.id,when:m.start||"",title:m.title,kind:"Meeting",detail:`${m.type} · ${m.lead}`})),
        ...qs.map(q=>({id:"q"+q.id,when:q.date||"",title:q.title,kind:"Proposal",detail:`${(PROPOSAL_STATUS.find(x=>x.key===q.status)||{}).label||q.status} · ${gbp(q.value)}`})),
        ...cExpenses.map(e=>({id:"e"+e.id,when:e.date||"",title:e.label,kind:"Cost",detail:`${gbp(e.amount)} · ${e.category||"Other"}`})),
        ...cTasks.map(t=>({id:"t"+t.id,when:t.due||"",title:t.title,kind:"Task",detail:`${t.assignee} · ${(COLS.find(x=>x.key===t.col)||{}).label||t.col}`})),
      ].sort((a,b)=>String(b.when||"").localeCompare(String(a.when||""))); return <div><div className="flex gap-2 mb-3"><button onClick={()=>onScheduleMeeting(c.id)} className="rounded-lg px-3 py-2" style={{background:C.panel2,border:`1px solid ${C.line}`,color:C.cyan,fontSize:11.5}}><Plus size={12} style={{display:"inline"}}/> Schedule meeting</button><button onClick={()=>setView("tasks")} className="rounded-lg px-3 py-2" style={{background:C.panel2,border:`1px solid ${C.line}`,color:C.cyan,fontSize:11.5}}>Open customer tasks</button><button onClick={()=>setView("documents")} className="rounded-lg px-3 py-2" style={{background:C.panel2,border:`1px solid ${C.line}`,color:C.cyan,fontSize:11.5}}>Open documents</button></div><Card style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:14}}>Customer activity timeline</h3><div className="flex flex-col">{timeline.map((x,i)=><div key={x.id} className="flex gap-3" style={{padding:"0 0 14px"}}><div className="flex flex-col items-center"><div style={{width:9,height:9,borderRadius:9,background:x.kind==="Meeting"?C.cyan:x.kind==="Proposal"?C.purple:x.kind==="Cost"?C.amber:C.blue,marginTop:5}}/>{i<timeline.length-1&&<div style={{width:1,flex:1,background:C.line,marginTop:4}}/>}</div><div className="flex-1"><div className="flex items-center justify-between gap-3"><span style={{fontSize:12.5,color:C.text,fontWeight:600}}>{x.title}</span><span style={{fontSize:10.5,color:C.mut2}}>{x.when?new Date(x.when).toLocaleDateString("en-GB"):"No date"}</span></div><div style={{fontSize:11,color:C.mut,marginTop:3}}>{x.kind} · {x.detail}</div></div></div>)}{!timeline.length&&<span style={{fontSize:12,color:C.mut2}}>No customer activity yet.</span>}</div></Card></div>})()}
      {tab==="commercial" && <div className="mb-4"><PaymentPlanCard title={`Payments from ${c.company}`} list={cPays} customer={c} onAdd={()=>om({type:"payment",presetCustomerId:c.id})} onEdit={(pay)=>om({type:"payment",data:pay})} onDelete={actions.deletePayment} onMarkPaid={(pay)=>om({type:"markPaid",payment:pay})} onInvoice={(pay)=>om({type:"doc",templateId:"invoice",ctx:{paymentId:pay.id}})} onReceipt={(pay)=>om({type:"doc",templateId:"receipt",ctx:{paymentId:pay.id}})} onSchedulePdf={()=>om({type:"doc",templateId:"schedule",ctx:{customerId:c.id}})} onSendReminder={(pay)=>om({type:"chase",payment:pay})}/></div>}
      {tab==="commercial" && <div className="grid grid-cols-2 gap-4"><Card style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:12}}>Project profitability</h3>{ps.map(p=><div key={p.id} className="rounded-lg p-3 mb-2" style={{background:C.panel2,border:`1px solid ${C.line}`}}><div className="flex justify-between"><span style={{fontSize:12.5,color:C.text,fontWeight:600}}>{p.name}</span><span style={{fontSize:12,color:projectProfit(p,expenses)>=0?C.green:C.red}}>{gbp(projectProfit(p,expenses))} profit</span></div><div style={{fontSize:11,color:C.mut2,marginTop:4}}>{gbp(p.revenueRecognised)} revenue · {gbp(projectCosts(expenses,p.id))} costs · {projectMargin(p,expenses).toFixed(1)}% margin</div></div>)}</Card><Card style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:12}}>Proposals / quotations</h3>{qs.map(q=><div key={q.id} className="flex justify-between rounded-lg p-3 mb-2" style={{background:C.panel2,border:`1px solid ${C.line}`}}><div><div style={{fontSize:12.5,color:C.text}}>{q.title}</div><div style={{fontSize:11,color:C.mut2,marginTop:3}}>{(PROPOSAL_STATUS.find(s=>s.key===q.status)||{}).label}</div></div><span style={{fontSize:12.5,color:C.green}}>{gbp(q.value)}</span></div>)}{!qs.length&&<span style={{fontSize:12,color:C.mut2}}>No proposals yet.</span>}</Card></div>}
      {tab==="products" && <SubscriptionsCard title={`KAI-TEQ products ${c.company} uses`} subs={subscriptions.filter(s=>s.customerId===c.id)} customers={customers} products={products} onAdd={()=>om({type:"subscription",presetCustomerId:c.id})} onEdit={(s)=>om({type:"subscription",data:s})} onDelete={actions.deleteSubscription} />}
      {tab==="growth" && <div className="grid grid-cols-2 gap-4"><Card style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:12}}>AI & automation opportunities</h3>{opps.map(o=><div key={o.id} className="rounded-lg p-3 mb-2" style={{background:C.panel2,border:`1px solid ${C.line}`}}><div className="flex justify-between gap-3"><span style={{fontSize:12.5,color:C.text}}>{o.idea}</span><PriorityPill o={o}/></div>{o.estValue&&<div style={{fontSize:11,color:C.green,marginTop:5}}>{o.estValue}</div>}</div>)}{!opps.length&&<span style={{fontSize:12,color:C.mut2}}>No AI opportunities yet.</span>}</Card><Card style={{padding:18}}><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:12}}>Discovery by project</h3>{ps.map(p=>{const d=discovery[p.id];const answered=d?Object.values(d.a||{}).filter(v=>v&&String(v).trim()).length:0;return <div key={p.id} className="rounded-lg p-3 mb-2" style={{background:C.panel2,border:`1px solid ${C.line}`}}><div style={{fontSize:12.5,color:C.text,fontWeight:600}}>{p.name}</div><div style={{fontSize:11,color:C.mut2,marginTop:4}}>{answered}/{getQuestions(d).length} questions captured{d?.pain?` · pain ${d.pain}/10`:""}</div></div>})}</Card></div>}
      {tab==="docs" && <div className="grid grid-cols-2 gap-4"><Card style={{padding:18}}><SectionTitle action={<Btn small onClick={()=>setView("documents")}><Paperclip size={13}/> All documents</Btn>}>Files for {c.company}</SectionTitle><div className="flex flex-wrap gap-2 mb-3"><TemplateButtons ids={["letter","invoice","schedule","tasks"]} ctx={{customerId:c.id}}/></div><LinkedDocs customerId={c.id} empty="No files linked to this customer yet."/></Card><Card style={{padding:18}}><SectionTitle action={<Btn small onClick={()=>om({type:"sign",customerId:c.id})}><PenLine size={13}/> Send for signature</Btn>}>Signatures</SectionTitle><SignaturesPanel customerId={c.id} compact/></Card></div>}
    </div>);
  }
  return (<div><Topbar title="Customers" sub="One 360° record per customer — delivery, activity, commercial history and growth opportunities." action={<Btn primary onClick={onNew}><Plus size={15}/> Add customer</Btn>}/><div className="grid grid-cols-3 gap-4">{customers.map(c=>{const ps=custProjects(c.id);const rev=ps.reduce((a,p)=>a+(Number(p.revenueRecognised)||0),0);const cost=expenses.filter(e=>e.customerId===c.id||ps.some(p=>p.id===e.projectId)).reduce((a,e)=>a+(Number(e.amount)||0),0);return <Card key={c.id} className="cursor-pointer" style={{padding:18}}><div onClick={()=>setOpenId(c.id)}><div className="flex items-center gap-3 mb-3"><div className="flex items-center justify-center rounded-lg" style={{width:40,height:40,background:GRAD,color:"#fff",fontWeight:700}}>{c.company.slice(0,1)}</div><div><div style={{fontSize:14,fontWeight:600,color:C.text}}>{c.company}</div><div style={{fontSize:12,color:C.mut}}>{c.industry}</div></div></div><div className="flex items-center justify-between mb-2"><Chip label={c.status} color={C.cyan}/><RelHealth h={c.health}/></div><div className="flex items-center justify-between" style={{fontSize:12,color:C.mut2}}><span>{ps.length} projects · {gbp(rev-cost)} profit</span><span className="flex items-center gap-1" style={{color:C.cyan}}>Open 360° <ChevronRight size={13}/></span></div></div></Card>})}</div></div>);
}

/* --------------------------- Projects --------------------------- */
function ProjectModal({ customers, project, onClose, onSave }) {
  const [f, setF] = useState(project || { id: "p" + Date.now(), customerId: customers[0]?.id || "", name: "", lead: "Tatenda", health: "on", stageIdx: 0, lifecycle: "planned", tags: [], value: 0, paid: 0, retainer: 0, revenueRecognised: 0, invoiceStatus: "none", revenueType: "Project delivery", payType: "deposit", timeline: { start: "", phases: [] } });
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const save = () => { if (!f.name.trim() || !f.customerId) return; onSave({ ...f, name:f.name.trim(), value:Number(f.value)||0, paid:Number(f.paid)||0, retainer:Number(f.retainer)||0, revenueRecognised:Number(f.revenueRecognised)||0, stageIdx:Number(f.stageIdx), lifecycle:f.lifecycle||"active", ...(calcTimeline(f.timeline).end?{dueDate:calcTimeline(f.timeline).end}:{}), tags:Array.isArray(f.tags)?f.tags:String(f.tags).split(",").map(t=>t.trim()).filter(Boolean) }); onClose(); };
  const tagsStr=Array.isArray(f.tags)?f.tags.join(", "):f.tags;
  return (<Modal wide title={project?"Edit project":"New project"} onClose={onClose} onSave={save} saveLabel={project?"Save project":"Create project"}>
    <div className="grid grid-cols-2 gap-3"><Field label="Project name"><input style={inputStyle} value={f.name} onChange={e=>set("name",e.target.value)}/></Field><Field label="Customer"><select style={inputStyle} value={f.customerId} onChange={e=>set("customerId",e.target.value)}>{customers.map(c=><option key={c.id} value={c.id}>{c.company}</option>)}</select></Field><Field label="Lead"><select style={inputStyle} value={f.lead} onChange={e=>set("lead",e.target.value)}>{TEAM.map(t=><option key={t}>{t}</option>)}</select></Field><Field label="Delivery stage"><select style={inputStyle} value={f.stageIdx} onChange={e=>set("stageIdx",e.target.value)}>{STAGES.map((x,i)=><option key={x.key} value={i}>{i+1}. {x.name}</option>)}</select></Field><Field label="Project status"><select style={inputStyle} value={f.lifecycle||"active"} onChange={e=>set("lifecycle",e.target.value)}>{PROJECT_STATUS.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}</select></Field><Field label="Tags"><input style={inputStyle} value={tagsStr} onChange={e=>set("tags",e.target.value)}/></Field></div>
    <div style={{fontSize:12,color:C.cyan,fontWeight:600,marginTop:4}}>Commercials</div><div className="grid grid-cols-3 gap-3"><Field label="Project value (£)"><input style={inputStyle} type="number" value={f.value} onChange={e=>set("value",e.target.value)}/></Field><Field label="Paid so far (£)"><input style={inputStyle} type="number" value={f.paid} onChange={e=>set("paid",e.target.value)}/></Field><Field label="Revenue recognised (£)"><input style={inputStyle} type="number" value={f.revenueRecognised} onChange={e=>set("revenueRecognised",e.target.value)}/></Field><Field label="Monthly support (£)"><input style={inputStyle} type="number" value={f.retainer} onChange={e=>set("retainer",e.target.value)}/></Field><Field label="Revenue type"><select style={inputStyle} value={f.revenueType || "Project delivery"} onChange={e=>set("revenueType",e.target.value)}>{REVENUE_TYPES.map(x=><option key={x}>{x}</option>)}</select></Field><Field label="Invoice status"><select style={inputStyle} value={f.invoiceStatus} onChange={e=>set("invoiceStatus",e.target.value)}>{INVOICE_STATUS.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}</select></Field></div>
    <div style={{fontSize:12,color:C.cyan,fontWeight:600,marginTop:4}}>Payment Type</div>
    <div className="flex gap-2 flex-wrap">{PAY_TYPES.map(t=><button key={t.key} type="button" title={t.hint} onClick={()=>set("payType",t.key)} className="rounded-lg px-3 py-2" style={{fontSize:12,fontWeight:600,background:(f.payType||"")===t.key?C.goldSoft:C.panel2,border:`1px solid ${(f.payType||"")===t.key?C.goldDeep:C.line}`,color:C.text}}>{t.label}</button>)}</div>
    {payTypeOf(f.payType)&&<div style={{fontSize:11.5,color:C.mut2}}>{payTypeOf(f.payType).hint}. Set the exact amounts and dates on the project's Payments tab.</div>}
    <div style={{fontSize:12,color:C.cyan,fontWeight:600,marginTop:4}}>Project Length</div>
    <TimelineEditor value={f.timeline} onChange={(t)=>set("timeline",t)} compact />
  </Modal>);
}
function MiniMeter() { return null; }
function TaskMini({ t, onMove }) {
  const type = TASK_TYPES.find((x) => x.key === t.type) || TASK_TYPES[0]; const di = dueInfo(t.due); const { actions } = useApp();
  return (<div className="rounded-lg p-2.5" style={{ background: C.panel2, border: `1px solid ${C.line}` }}>
    <button className="kt-task-title" title="Edit task" onClick={() => actions.openModal({ type: "task", data: t })} style={{ display: "block", textAlign: "left", fontSize: 12.5, color: C.text, marginBottom: 6 }}>{t.title}{t.myDay && <PlanTag k={t.myDay} />}</button>
    <div className="flex items-center justify-between mb-2"><div className="flex items-center gap-1.5"><Avatar name={t.assignee} size={16} /><Chip label={type.label} color={type.color} /></div>{di && <span style={{ fontSize: 10, color: di.color }}>{di.label}</span>}</div>
    <div className="flex gap-1">{COLS.map((c) => (<button key={c.key} onClick={() => onMove(t.id, c.key)} title={"Move to " + c.label} style={{ width: 11, height: 4, borderRadius: 3, border: "none", cursor: "pointer", background: c.key === t.col ? GRAD : C.line }} />))}</div></div>);
}
/* files saved in Documents for one customer / project / proposal */
function LinkedDocs({ customerId, projectId, proposalId, meetingId, empty = "No files yet." }) {
  const [docs, setDocs] = useState(null); const [err, setErr] = useState("");
  useEffect(() => {
    if (!supabase) return; let q = supabase.from("documents").select("*").order("created_at", { ascending: false }).limit(60);
    if (projectId) q = q.eq("project_id", projectId); if (customerId) q = q.eq("customer_id", customerId); if (proposalId) q = q.eq("proposal_id", proposalId); if (meetingId) q = q.eq("meeting_id", meetingId);
    q.then(({ data, error }) => { if (error) setErr(error.message); else setDocs(data || []); });
  }, [customerId, projectId, proposalId, meetingId]);
  if (err) return <div style={{ fontSize: 12, color: C.amber }}>{/proposal_id|meeting_id/.test(err) ? "Run supabase-v11-features.sql to link files to proposals and meetings." : err}</div>;
  if (!docs) return <div style={{ fontSize: 12, color: C.mut2 }}>Loading…</div>;
  if (!docs.length) return <div style={{ fontSize: 12.5, color: C.mut2 }}>{empty}</div>;
  return (<div className="flex flex-col gap-1.5">{docs.map((d) => <div key={d.id} className="flex items-center justify-between gap-3 rounded-lg px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.line}` }}><div className="flex items-center gap-2 min-w-0"><FileCheck2 size={15} style={{ color: C.cyan, flex: "none" }} /><div className="min-w-0"><div style={{ fontSize: 12.5, color: C.text, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</div><div style={{ fontSize: 10.8, color: C.mut2 }}>{d.document_type} · {fmtDate(d.created_at)}</div></div></div><LinkBtn onClick={() => openStoredFile(d.storage_path)}><ExternalLink size={13} /> Open</LinkBtn></div>)}</div>);
}

function ProjectDetail({ project, customers, tasks, discovery, expenses, onBack, onSetStage, onMoveTask, onDelete, onEdit, onAddTask, onAddCost, onSetLifecycle }) {
  const D = useApp(); const { payments, meetings, actions } = D; const receipts = useReceipts();
  const p=project; const customer=customers.find(c=>c.id===p.customerId); const ptasks=tasks.filter(t=>t.projectId===p.id); const pexp=expenses.filter(e=>e.projectId===p.id); const disc=discovery[p.id]; const answered=disc?Object.values(disc.a||{}).filter(v=>v&&String(v).trim()).length:0; const st=projectStatus(p); const costs=projectCosts(expenses,p.id);
  const [tab,setTab]=useState("overview");
  const ppay=payments.filter(x=>x.projectId===p.id);
  const pmeet=meetings.filter(m=>m.projectId===p.id||(!m.projectId&&m.customerId===p.customerId)).sort((a,b)=>String(b.start||"").localeCompare(String(a.start||"")));
  const [meetId,setMeetId]=useState(null); const openMeet=pmeet.find(m=>m.id===meetId);
  const om = actions.openModal;
  const s=paySummary(ppay);
  const chase=(pay)=>om({type:"chase",payment:pay});
  return (<div><button onClick={onBack} className="flex items-center gap-1 mb-4" style={{color:C.mut,fontSize:13}}><ChevronRight size={14} style={{transform:"rotate(180deg)"}}/> All projects</button>
    <div className="flex items-start justify-between mb-4 gap-3 flex-wrap"><div><div className="flex items-center gap-3 flex-wrap"><h1 style={{fontSize:22,fontWeight:600,color:C.text}}>{p.name}</h1><Chip label={st.label} color={st.color}/><HealthPill health={p.health}/>{s.overdue>0&&<Chip label={`${gbp(s.overdue)} overdue`} color={C.red}/>}</div><div className="flex items-center gap-2 mt-1" style={{fontSize:13,color:C.mut}}><Building2 size={14}/> {custName(customers,p.customerId)} · Lead <Avatar name={p.lead} size={18}/> {p.lead}{payTypeOf(p.payType)?<span> · <CreditCard size={13} style={{display:"inline",marginTop:-2}}/> {payTypeOf(p.payType).label}</span>:null}</div></div><div className="flex items-center gap-2 flex-wrap"><Btn onClick={()=>om({type:"taskSend",presetProjectId:p.id})}><Send size={14}/> Send tasks</Btn><Btn onClick={()=>om({type:"sign",customerId:p.customerId,projectId:p.id})}><PenLine size={14}/> Send for signature</Btn><Btn onClick={()=>onEdit(p)}><Pencil size={14}/> Edit</Btn><button onClick={()=>{if(window.confirm(`Delete ${p.name}? This permanently deletes linked tasks, meetings, discovery records, proposals, AI opportunities and project costs.`)){onDelete(p.id);onBack();}}} className="flex items-center justify-center rounded-lg" style={{width:38,height:38,background:C.panel2,color:C.red,border:`1px solid ${C.line}`}}><Trash2 size={15}/></button></div></div>
    <Tabs value={tab} onChange={setTab} tabs={[["overview","Overview"],["payments",`Payments${ppay.length?` (${ppay.length})`:""}`],["meetings",`Meetings & notes${pmeet.length?` (${pmeet.length})`:""}`],["docs","Documents & signatures"]]}/>
    {tab==="overview"&&<>
    <ProjectTracker project={p} payments={payments} expenses={expenses} live={D.live}/>
    <ProjectTimelineCard project={p} progress={progressOf(p)} onSave={(patch)=>actions.updateProject(p.id,{...patch,...(calcTimeline(patch.timeline).end?{dueDate:calcTimeline(patch.timeline).end}:{})})}/>
    <Card style={{padding:18,marginBottom:18}}><div className="flex items-center justify-between gap-4 flex-wrap"><div><div style={{fontSize:12,color:C.mut}}>Project lifecycle</div><div style={{fontSize:15,fontWeight:600,color:st.color,marginTop:4}}>{st.label}</div><div style={{fontSize:11.5,color:C.mut2,marginTop:4}}>{p.lifecycle==="maintenance"?`${gbp(p.retainer)}/mo support revenue`:p.lifecycle==="archived"?"Historic record retained for reporting":"Delivery and commercial history remain attached to this project."}</div></div><div className="flex gap-2 flex-wrap justify-end">{["active","maintenance","archived"].map(k=>{const x=PROJECT_STATUS.find(s=>s.key===k);return <button key={k} onClick={()=>onSetLifecycle(p.id,k)} className="rounded-lg px-3 py-2" style={{fontSize:11.5,fontWeight:600,background:p.lifecycle===k?`${x.color}22`:C.panel2,color:x.color,border:`1px solid ${p.lifecycle===k?x.color:C.line}`}}>{x.label}</button>})}</div></div></Card>
    <Card style={{padding:20,marginBottom:20}}><div className="flex items-center justify-between mb-4"><h2 style={{fontSize:14,fontWeight:600,color:C.text}}>Delivery pipeline</h2><span style={{fontSize:12,color:C.mut}}>{progressOf(p)}% complete</span></div><div className="grid grid-cols-8 gap-1">{STAGES.map((x,i)=>{const done=i<p.stageIdx,active=i===p.stageIdx;return <div key={x.key} className="text-center cursor-pointer" onClick={()=>onSetStage(p.id,i)}><div className="mx-auto flex items-center justify-center rounded-full mb-2" style={{width:32,height:32,background:done||active?GRAD:C.panel2,border:done||active?"none":`1px solid ${C.line}`,boxShadow:active?"0 0 0 4px rgba(33,64,106,.16)":"none"}}>{done?<CircleCheck size={16} color="#fff"/>:active?<CircleDot size={16} color="#fff"/>:<Circle size={14} color={C.mut2}/>}</div><div style={{fontSize:9.5,lineHeight:1.2,color:done||active?C.text:C.mut2}}>{x.name}</div></div>})}</div><div className="mt-4 rounded-lg p-3" style={{background:C.panel2}}><div style={{fontSize:12,color:C.cyan,fontWeight:600}}>Current: {STAGES[p.stageIdx].name}</div><div style={{fontSize:12.5,color:C.mut,marginTop:3}}>{STAGES[p.stageIdx].desc}</div></div>{answered>0&&<div className="flex items-center gap-1.5 mt-3" style={{fontSize:12,color:C.mut}}><ClipboardList size={13}/> Discovery captured: {answered}/{getQuestions(disc).length}{disc?.pain?` · pain ${disc.pain}/10`:""}</div>}</Card>
    <div className="grid grid-cols-3 gap-5 mb-20"><div className="col-span-2"><div className="flex items-center justify-between mb-3"><h2 style={{fontSize:14,fontWeight:600,color:C.text}}>Build board</h2><div className="flex gap-2"><button onClick={()=>om({type:"taskSend",presetProjectId:p.id})} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5" style={{background:C.panel2,color:C.cyan,fontSize:12,border:`1px solid ${C.line}`}}><Send size={13}/> Send to customer</button><button onClick={()=>onAddTask(p.id)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5" style={{background:C.panel2,color:C.text,fontSize:12,border:`1px solid ${C.line}`}}><Plus size={13}/> Add task</button></div></div><div className="grid grid-cols-5 gap-2.5 kt-stack">{COLS.map(col=>{const items=ptasks.filter(t=>t.col===col.key);return <div key={col.key} className="rounded-xl p-2.5" style={{background:C.panel,border:`1px solid ${C.line}`}}><div className="flex justify-between mb-3"><span style={{fontSize:11,fontWeight:600,color:col.color}}>{col.label}</span><span style={{fontSize:11,color:C.mut2}}>{items.length}</span></div><div className="flex flex-col gap-2">{items.map(t=><TaskMini key={t.id} t={t} onMove={onMoveTask}/>)}{!items.length&&<div style={{fontSize:11,color:C.mut2}}>—</div>}</div></div>})}</div></div>
      <div><div className="flex items-center justify-between mb-3"><h2 style={{fontSize:14,fontWeight:600,color:C.text}}>Project costs</h2><button onClick={()=>onAddCost(p.id)} style={{fontSize:12,color:C.cyan}}><Plus size={13} style={{display:"inline"}}/> Add cost</button></div><Card style={{padding:14}}>{pexp.map(e=><div key={e.id} className="flex justify-between gap-3 py-2" style={{borderBottom:`1px solid ${C.line}`}}><div><div style={{fontSize:12,color:C.text}}>{e.label}</div><div style={{fontSize:10.5,color:C.mut2}}>{e.category||"Other"} · {e.date}</div></div><span className="flex items-center gap-2"><ReceiptButton expense={e} docs={receipts.map[e.id]||[]}/><span style={{fontSize:12,color:C.amber}}>{gbp(e.amount)}</span></span></div>)}{!pexp.length&&<span style={{fontSize:12,color:C.mut2}}>No project costs recorded.</span>}<div className="flex justify-between mt-3 pt-3" style={{borderTop:`1px solid ${C.line}`,fontSize:12.5,fontWeight:600}}><span>Total costs</span><span>{gbp(costs)}</span></div></Card>
        <Card style={{padding:14,marginTop:12}}><div style={{fontSize:12,color:C.mut,marginBottom:8}}>Documents for this project</div><div className="flex flex-wrap gap-2"><TemplateButtons ids={["status","invoice","schedule","sow","handover"]} ctx={{projectId:p.id}}/></div></Card></div></div>
    </>}
    {tab==="payments"&&<div className="flex flex-col gap-4"><PaymentPlanCard list={ppay} project={p} customer={customer}
      onSetupPlan={()=>om({type:"plan",project:p})} onAdd={()=>om({type:"payment",presetProjectId:p.id})} onEdit={(pay)=>om({type:"payment",data:pay})} onDelete={actions.deletePayment} onMarkPaid={(pay)=>om({type:"markPaid",payment:pay})}
      onInvoice={(pay)=>om({type:"doc",templateId:"invoice",ctx:{paymentId:pay.id}})} onReceipt={(pay)=>om({type:"doc",templateId:"receipt",ctx:{paymentId:pay.id}})} onSchedulePdf={()=>om({type:"doc",templateId:"schedule",ctx:{projectId:p.id}})} onSendReminder={chase}/>
      <div style={{fontSize:11.5,color:C.mut2}}>Received payments update this project's revenue, profit and invoice status automatically. Customer-level payments (such as a discovery fee taken before the project) are on the customer's Commercial tab.</div></div>}
    {tab==="meetings"&&(openMeet?<div><button onClick={()=>setMeetId(null)} className="flex items-center gap-1 mb-3" style={{color:C.mut,fontSize:12.5}}><ChevronRight size={13} style={{transform:"rotate(180deg)"}}/> All meetings</button>
        <div className="flex items-start justify-between mb-4 gap-3 flex-wrap"><div><div style={{fontSize:17,fontWeight:650,color:C.text}}>{openMeet.title}</div><div style={{fontSize:12.5,color:C.mut,marginTop:3}}>{meetingWhen(openMeet)} · {openMeet.location||"Location not set"}{!openMeet.projectId?" · customer-level meeting":""}</div></div><div className="flex gap-2 flex-wrap"><JoinTeamsButton meeting={openMeet} always/><Btn small onClick={()=>om({type:"doc",templateId:"agenda",ctx:{meetingId:openMeet.id}})}><ListChecks size={13}/> {openMeet.agendaSentAt?"Agenda sent ✓":"Prepare agenda"}</Btn>{!openMeet.projectId&&<Btn small onClick={()=>actions.updateMeeting(openMeet.id,{projectId:p.id})}><Link2 size={13}/> Link to this project</Btn>}</div></div>
        <MeetingNotesPanel meeting={openMeet} customer={customer} project={p} onUpdate={actions.updateMeeting} onCreateTasks={actions.addTasks}/></div>
      :<div><div className="flex items-center justify-between mb-3"><div style={{fontSize:12.5,color:C.mut}}>Meetings for this project, plus {customer?.company||"the customer"}'s general meetings.</div><Btn small primary onClick={()=>om({type:"meeting",presetCustomerId:p.customerId,presetProjectId:p.id})}><Plus size={13}/> Schedule meeting</Btn></div>
        <div className="flex flex-col gap-2">{pmeet.map(m=>{const oc=MEET_OUTCOME[m.outcome]||MEET_OUTCOME.scheduled;const has=Object.values(m.notes||{}).some(v=>String(v||"").trim());return <Card key={m.id} className="cursor-pointer" style={{padding:14}} onClick={()=>setMeetId(m.id)}><div className="flex items-center justify-between gap-3 flex-wrap"><div className="flex items-center gap-3"><Video size={18} style={{color:C.cyan}}/><div><div style={{fontSize:13.5,fontWeight:600,color:C.text}}>{m.title}</div><div style={{fontSize:11.5,color:C.mut2}}>{meetingWhen(m)}{!m.projectId?" · customer-level":""}</div></div></div><div className="flex items-center gap-2"><JoinTeamsButton meeting={m} small/><Chip label={has?"Notes taken":"No notes yet"} color={has?C.green:C.mut2}/>{(m.sentLog||[]).length>0&&<Chip label="Sent to customer" color={C.cyan}/>}<Chip label={oc.label} color={oc.color}/></div></div></Card>})}{!pmeet.length&&<Card style={{padding:16}}><span style={{fontSize:12.5,color:C.mut2}}>No meetings yet for this project.</span></Card>}</div></div>)}
    {tab==="docs"&&<div className="grid grid-cols-2 gap-4"><Card style={{padding:18}}><SectionTitle action={<Btn small onClick={()=>om({type:"sign",customerId:p.customerId,projectId:p.id})}><PenLine size={13}/> Send for signature</Btn>}>Signatures</SectionTitle><SignaturesPanel projectId={p.id} compact/></Card>
      <Card style={{padding:18}}><SectionTitle>Files</SectionTitle><div className="flex flex-wrap gap-2 mb-3"><TemplateButtons ids={["status","sow","handover","tasks"]} ctx={{projectId:p.id}}/></div><LinkedDocs projectId={p.id} empty="No files saved to this project yet. Generated documents can be saved here with “Save to Documents”."/></Card></div>}
  </div>);
}
function Projects({ customers, projects, tasks, discovery, expenses, activeProject, setActiveProject, onSetStage, onMoveTask, onDelete, onNew, onEdit, onAddTask, onAddCost, onSetLifecycle }) {
  const p=projects.find(x=>x.id===activeProject); const [filter,setFilter]=useState("live");
  if(p) return <ProjectDetail project={p} customers={customers} tasks={tasks} discovery={discovery} expenses={expenses} onBack={()=>setActiveProject(null)} onSetStage={onSetStage} onMoveTask={onMoveTask} onDelete={onDelete} onEdit={onEdit} onAddTask={onAddTask} onAddCost={onAddCost} onSetLifecycle={onSetLifecycle}/>;
  const shown=projects.filter(p=>filter==="all"?true:filter==="live"?(p.lifecycle||"active")!=="archived":(p.lifecycle||"active")===filter);
  return (<div><Topbar title="Projects" sub="Delivery, lifecycle and profitability in one place." action={<Btn primary onClick={onNew}><Plus size={15}/> New project</Btn>}/><div className="flex gap-2 mb-4">{[["live","Live"],["maintenance","Maintenance & Support"],["archived","Archived"],["all","All"]].map(([k,l])=><button key={k} onClick={()=>setFilter(k)} className="rounded-lg px-3 py-2" style={{fontSize:12,background:filter===k?"rgba(33,64,106,.18)":C.panel2,color:filter===k?C.text:C.mut,border:`1px solid ${filter===k?C.blue:C.line}`}}>{l}</button>)}</div><div className="flex flex-col gap-3">{shown.map(p=>{const out=Math.max(0,(p.value||0)-(p.paid||0));const st=projectStatus(p);return <Card key={p.id} className="cursor-pointer" style={{padding:18}}><div onClick={()=>setActiveProject(p.id)}><div className="flex items-center justify-between mb-2"><div className="flex items-center gap-3"><span style={{fontSize:15,fontWeight:600,color:C.text}}>{p.name}</span><Chip label={st.label} color={st.color}/><HealthPill health={p.health}/>{(p.tags||[]).map(t=><Chip key={t} label={t} color={C.mut}/>)}</div><div className="flex items-center gap-2"><Avatar name={p.lead} size={20}/><span style={{fontSize:12,color:C.mut}}>{custName(customers,p.customerId)}</span></div></div><div className="flex items-center justify-between mb-3"><span style={{fontSize:12,color:C.cyan}}>{STAGES[p.stageIdx].name}</span><span style={{fontSize:12,color:C.mut2}}>{gbp(p.revenueRecognised)} revenue · {gbp(projectCosts(expenses,p.id))} costs · <span style={{color:projectProfit(p,expenses)>=0?C.green:C.red}}>{gbp(projectProfit(p,expenses))} profit</span>{out>0?` · ${gbp(out)} outstanding`:""}</span></div><Pipeline stageIdx={p.stageIdx}/></div></Card>})}{!shown.length&&<Card style={{padding:16}}><span style={{color:C.mut}}>No projects in this view.</span></Card>}</div></div>);
}

/* --------------------------- Finance --------------------------- */
function ExpenseModal({ customers = [], projects, products = [], presetProjectId="", presetProductId="", presetCustomerId="", onClose, onCreate }) {
  const { actions, pushToast } = useApp(); const [receipt, setReceipt] = useState(null);
  const sendReceipt = (exp) => { if (!receipt) return; uploadReceipt(receipt, exp).then(() => pushToast?.("Receipt saved with the cost.", "good")).catch((e) => window.alert(`The cost was saved, but the receipt didn't upload: ${e.message || e}. Add it again from the cost in Finance.`)); };
  const presetProject=projects.find(p=>p.id===presetProjectId);
  const initialType=presetProjectId?"project":presetProductId?"product":presetCustomerId?"customer":"overhead";
  const [f,setF]=useState({label:"",amount:"",date:new Date().toISOString().slice(0,10),category:"Other",costType:initialType,projectId:presetProjectId,productId:presetProductId,customerId:presetCustomerId||presetProject?.customerId||"",vendor:"",vat:"",paymentMethod:"Card",reference:"",notes:"",often:"once",endDate:""});
  const set=(k,v)=>setF(x=>({...x,[k]:v}));
  const save=()=>{if(!f.label.trim())return;const p=projects.find(x=>x.id===f.projectId);
    const links={costType:f.costType,projectId:f.costType==="project"?(f.projectId||""):"",productId:f.costType==="product"?(f.productId||""):"",customerId:f.costType==="project"?(p?.customerId||f.customerId||""):f.costType==="customer"?(f.customerId||""):""};
    /* monthly / quarterly / yearly: set up as a regular cost; each payment (from this date) is then recorded automatically */
    if(f.often!=="once"){ if(!(Number(f.amount)>0)) return; const rcId=uid("rc"); sendReceipt({id:`rc-${rcId}-${f.date}`,label:f.label.trim(),date:f.date,...links}); actions.saveRecurring({id:rcId,name:f.label.trim(),supplier:f.vendor.trim(),amount:Number(f.amount)||0,vat:Number(f.vat)||0,frequency:f.often,start:f.date,endDate:f.endDate||"",category:f.category,method:f.paymentMethod,reference:f.reference.trim(),notes:f.notes.trim(),active:true,createdFrom:"",...links}); onClose(); return; }
    const rec={id:"e"+Date.now(),label:f.label.trim(),amount:Number(f.amount)||0,date:f.date,category:f.category,costType:f.costType,projectId:f.costType==="project"?(f.projectId||""):"",productId:f.costType==="product"?(f.productId||""):"",customerId:f.costType==="project"?(p?.customerId||f.customerId||""):f.costType==="customer"?(f.customerId||""):"",vendor:f.vendor.trim(),vat:Number(f.vat)||0,paymentMethod:f.paymentMethod,reference:f.reference.trim(),notes:f.notes.trim()}; onCreate(rec); sendReceipt(rec);onClose();};
  return <Modal wide title="Add cost / expense" onClose={onClose} onSave={save} saveLabel={f.often==="once"?"Add cost":"Add regular cost"}>
    <Field label="Description"><input style={inputStyle} value={f.label} onChange={e=>set("label",e.target.value)} placeholder="e.g. Google Workspace licences, domain renewal, discovery travel"/></Field>
    <Field label="How often is it paid?"><div className="flex gap-2 flex-wrap">{[["once","One-off"],["monthly","Monthly"],["quarterly","Every 3 months"],["yearly","Yearly"]].map(([k,l])=><button key={k} type="button" onClick={()=>set("often",k)} className="rounded-lg px-3 py-2" style={{fontSize:12.5,fontWeight:600,background:f.often===k?C.goldSoft:C.panel2,border:`1px solid ${f.often===k?C.goldDeep:C.line}`,color:C.text}}>{l}</button>)}</div></Field>
    <div className="grid grid-cols-3 gap-3">
      <Field label="Amount (£)"><input style={inputStyle} type="number" value={f.amount} onChange={e=>set("amount",e.target.value)}/></Field>
      <Field label="VAT (£)"><input style={inputStyle} type="number" value={f.vat} onChange={e=>set("vat",e.target.value)}/></Field>
      <Field label={f.often==="once"?"Date":"First payment date"}><input style={inputStyle} type="date" value={f.date} onChange={e=>set("date",e.target.value)}/></Field>
      <Field label="Cost type"><select style={inputStyle} value={f.costType} onChange={e=>{const t=e.target.value;setF(x=>({...x,costType:t,projectId:t==="project"?x.projectId:"",productId:t==="product"?x.productId:"",customerId:["project","customer"].includes(t)?x.customerId:""}))}}>{EXPENSE_TYPES.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}</select></Field>
      <Field label="Category"><select style={inputStyle} value={f.category} onChange={e=>set("category",e.target.value)}>{EXPENSE_CATEGORIES.map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="Vendor / supplier"><input style={inputStyle} value={f.vendor} onChange={e=>set("vendor",e.target.value)} placeholder="Google, GoDaddy…"/></Field>
      {f.costType==="customer"&&<Field label="Customer"><select style={inputStyle} value={f.customerId} onChange={e=>set("customerId",e.target.value)}><option value="">Select customer</option>{customers.map(c=><option key={c.id} value={c.id}>{c.company}</option>)}</select></Field>}
      {f.costType==="project"&&<Field label="Project"><select style={inputStyle} value={f.projectId} onChange={e=>{const pid=e.target.value;const p=projects.find(x=>x.id===pid);setF(x=>({...x,projectId:pid,customerId:p?.customerId||""}))}}><option value="">Select project</option>{projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
      {f.costType==="product"&&<Field label="Internal product"><select style={inputStyle} value={f.productId} onChange={e=>set("productId",e.target.value)}><option value="">Select product</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
      <Field label="Payment method"><select style={inputStyle} value={f.paymentMethod} onChange={e=>set("paymentMethod",e.target.value)}>{["Card","Bank transfer","Direct debit","Cash","Other"].map(x=><option key={x}>{x}</option>)}</select></Field>
      <Field label="Reference / invoice no."><input style={inputStyle} value={f.reference} onChange={e=>set("reference",e.target.value)}/></Field>
      {f.often!=="once"&&<Field label="Ends (optional)" hint="Leave blank if it keeps going"><input style={inputStyle} type="date" value={f.endDate} onChange={e=>set("endDate",e.target.value)}/></Field>}
    </div>
    {f.often!=="once"&&<div className="rounded-lg p-3" style={{background:C.goldSoft,border:`1px solid ${C.goldDeep}55`,fontSize:12,color:C.text,lineHeight:1.5}}>This becomes a <b>regular cost</b>: {gbp2(Number(f.amount)||0)} {f.often==="monthly"?"every month":f.often==="yearly"?"every year":"every 3 months"} from {fmtDate(f.date)}{f.endDate?` until ${fmtDate(f.endDate)}`:""}. Each payment is added to Finance automatically (including any since {fmtDate(f.date)}). You can pause, change or stop it under Finance → Regular business costs.</div>}
    <Field label="Notes"><textarea rows={2} style={{...inputStyle,resize:"vertical"}} value={f.notes} onChange={e=>set("notes",e.target.value)} /></Field>
    <ReceiptPicker file={receipt} onChange={setReceipt} />
    {receipt&&f.often!=="once"&&<div style={{fontSize:11.5,color:C.mut2,marginTop:-8}}>The receipt is attached to the first payment ({fmtDate(f.date)}). Later receipts can be added to each payment in Finance.</div>}
    <div className="rounded-lg p-3" style={{background:C.panel2,border:`1px solid ${C.line}`,fontSize:11.5,color:C.mut,lineHeight:1.5}}>{(EXPENSE_TYPES.find(x=>x.key===f.costType)||EXPENSE_TYPES[0]).desc}. You can also add or change the receipt later from the cost in Finance.</div>
  </Modal>;
}
function Finance({ customers, projects, products = [], proposals, expenses, onInvoiceStatus, onAddExpense, onDeleteExpense, onOpenProject }) {
  const { payments, recurring: regularCosts, subscriptions = [], actions } = useApp(); const om = actions.openModal; const receipts = useReceipts();
  const customerLevelPaid=payments.filter(x=>!x.projectId&&x.status==="paid").reduce((a,x)=>a+(Number(x.amount)||0),0);
  const revenue=projects.reduce((a,p)=>a+(Number(p.revenueRecognised)||0),0)+customerLevelPaid;
  const projectExp=expenses.filter(e=>expenseTypeOf(e)==="project").reduce((a,e)=>a+(Number(e.amount)||0),0);
  const customerExp=expenses.filter(e=>expenseTypeOf(e)==="customer").reduce((a,e)=>a+(Number(e.amount)||0),0);
  const overheadExp=expenses.filter(e=>expenseTypeOf(e)==="overhead").reduce((a,e)=>a+(Number(e.amount)||0),0);
  const productExp=expenses.filter(e=>expenseTypeOf(e)==="product").reduce((a,e)=>a+(Number(e.amount)||0),0);
  const exp=projectExp+customerExp+overheadExp+productExp;
  const outstanding=projects.reduce((a,p)=>a+Math.max(0,(p.value||0)-(p.paid||0)),0);
  const subMrr=subscriptions.filter(x=>x.status==="active").reduce((a,x)=>a+subMonthly(x),0);
  const recurring=projects.filter(p=>p.lifecycle==="maintenance").reduce((a,p)=>a+(p.retainer||0),0)+subMrr;
  const profit=revenue-exp, margin=revenue?profit/revenue*100:0;
  const [showExp,setShowExp]=useState(false);
  const stats=[
    {label:"Revenue",value:gbp(revenue),accent:C.green},
    {label:"Project costs",value:gbp(projectExp),accent:C.amber},
    {label:"Pre-sales costs",value:gbp(customerExp),accent:C.blue},
    {label:"Business overheads",value:gbp(overheadExp),accent:C.orange},
    {label:"Product costs",value:gbp(productExp),accent:C.purple},
    {label:"Total costs",value:gbp(exp),accent:C.amber},
    {label:"Operating profit",value:gbp(profit),accent:profit>=0?C.cyan:C.red},
    {label:"Margin",value:`${margin.toFixed(1)}%`,accent:C.purple},
    {label:"Outstanding",value:gbp(outstanding),accent:C.orange},
  ];
  const [tab,setTab]=useState("overview");
  const sumA=(l)=>l.reduce((a,x)=>a+(Number(x.amount)||0),0);
  const isoIn=(n)=>{const d=new Date(todayISO()+"T00:00:00");d.setDate(d.getDate()+n);return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}; const in30=isoIn(30);
  const openIn=payments.filter(x=>x.status!=="paid"&&x.due).sort((a,b)=>a.due.localeCompare(b.due));
  const overdueIn=openIn.filter(x=>x.due<todayISO()); const next30In=openIn.filter(x=>x.due>=todayISO()&&x.due<=in30); const nextIn=openIn.find(x=>x.due>=todayISO());
  const recordedIds=new Set(expenses.map(e=>e.id));
  const upcomingOut=regularCosts.filter(r=>r.active!==false).flatMap(r=>chargeDates(r,isoIn(62)).filter(d=>d>=todayISO()&&!recordedIds.has(`rc-${r.id}-${d}`)).map(d=>({name:r.name,amount:Number(r.amount)||0,date:d,category:r.category}))).sort((a,b)=>a.date.localeCompare(b.date));
  const next30Out=upcomingOut.filter(x=>x.date<=in30);
  const yr=String(new Date().getFullYear()); const ytdIn=sumA(payments.filter(x=>x.status==="paid"&&String(x.paidOn||x.due||"").startsWith(yr))); const ytdOut=sumA(expenses.filter(e=>String(e.date||"").startsWith(yr)));
  const exportCustomer=(c)=>{const cps=projects.filter(p=>p.customerId===c.id);const rows=[["KAI-TEQ finance breakdown",c.company],[],["Projects"],["Name","Lifecycle","Stage","Revenue","Costs","Profit","Margin %","Outstanding","Support/mo"]];cps.forEach(p=>rows.push([p.name,projectStatus(p).label,STAGES[p.stageIdx].name,p.revenueRecognised,projectCosts(expenses,p.id),projectProfit(p,expenses),projectMargin(p,expenses).toFixed(1),Math.max(0,(p.value||0)-(p.paid||0)),p.retainer||0]));downloadCSV("KAI-TEQ-"+c.company.replace(/ /g,"_")+"-finance.csv",rows)};
  const costList=(type,title,subtitle)=>{const rows=expenses.filter(e=>expenseTypeOf(e)===type);const total=rows.reduce((a,e)=>a+(Number(e.amount)||0),0);const missing=receipts.ready?rows.filter(e=>!(receipts.map[e.id]||[]).length).length:0;return <div><div className="flex items-end justify-between mb-2"><div><h3 style={{fontSize:13,fontWeight:600,color:C.text}}>{title}</h3><div style={{fontSize:10.5,color:C.mut2,marginTop:2}}>{subtitle}{missing>0&&<span style={{color:C.amber}}> · {missing} without a receipt</span>}</div></div><span style={{fontSize:13,fontWeight:600,color:C.amber}}>{gbp(total)}</span></div><Card style={{padding:0,overflow:"hidden"}}>{rows.map(e=>{const link=type==="project"?projName(projects,e.projectId):type==="customer"?custName(customers,e.customerId):type==="product"?(products.find(p=>p.id===e.productId)?.name||"Internal product"):"KAI-TEQ";return <div key={e.id} className="flex items-center justify-between" style={{padding:"11px 14px",borderBottom:`1px solid ${C.line}`}}><div><div style={{fontSize:12.5,color:C.text}}>{e.label}{e.recurringId&&<span style={{marginLeft:6}}><Chip label="Regular" color={C.cyan}/></span>}</div><div style={{fontSize:10.5,color:C.mut2}}>{e.category||"Other"} · {link} · {e.date}</div></div><div className="flex items-center gap-3"><ReceiptButton expense={e} docs={receipts.map[e.id]||[]}/><span style={{fontSize:12.5,color:C.amber}}>{gbp(e.amount)}</span><button onClick={()=>onDeleteExpense(e.id)} style={{color:C.mut2}}><X size={14}/></button></div></div>})}{!rows.length&&<div style={{padding:14,fontSize:12,color:C.mut2}}>No costs recorded.</div>}</Card></div>};
  return <div><Topbar title="Finance" sub="Money coming in, money going out, and how the business is doing." action={<div className="flex gap-2 flex-wrap"><Btn onClick={()=>om({type:"payment"})}><CreditCard size={15}/> Add payment</Btn><Btn onClick={()=>setShowExp(true)}><Plus size={15}/> Add cost</Btn></div>}/>
    <Tabs value={tab} onChange={setTab} tabs={[["overview","Overview"],["in","Money in"],["out","Money out"],["profit","Profit & projects"]]}/>
    {tab==="overview"&&<>
      <div className="grid grid-cols-4 gap-3 mb-4">
        <Stat label="Coming in · next 30 days" value={gbp(sumA(next30In))} accent={C.green} sub={nextIn?`Next: ${gbp2(nextIn.amount)} on ${fmtDate(nextIn.due)} · ${custName(customers,nextIn.customerId)}`:"Nothing scheduled"}/>
        <Stat label="Owed to us · overdue" value={gbp(sumA(overdueIn))} accent={overdueIn.length?C.red:C.mut2} sub={overdueIn.length?`${overdueIn.length} payment${overdueIn.length===1?"":"s"} to chase`:"Nothing overdue"}/>
        <Stat label="Going out · next 30 days" value={gbp(sumA(next30Out))} accent={C.orange} sub={next30Out[0]?`Next: ${next30Out[0].name} ${gbp2(next30Out[0].amount)} on ${fmtDate(next30Out[0].date)}`:"No regular costs due"}/>
        <Stat label={`Profit so far in ${new Date().getFullYear()}`} value={gbp(ytdIn-ytdOut)} accent={ytdIn-ytdOut>=0?C.cyan:C.red} sub={`In ${gbp(ytdIn)} · Out ${gbp(ytdOut)}`}/>
      </div>
      <CashflowChart payments={payments} expenses={expenses} recurring={regularCosts}/>
      <div className="grid grid-cols-2 gap-4">
        <ReceivablesOverview listOnly maxHeight={330} limit={12} title="Coming in from customers" payments={payments} customers={customers} projects={projects} onOpenProject={onOpenProject} onMarkPaid={(pay)=>om({type:"markPaid",payment:pay})} onInvoice={(pay)=>om({type:"doc",templateId:"invoice",ctx:{paymentId:pay.id}})} onSendReminder={(pay)=>om({type:"chase",payment:pay})}/>
        <Card style={{padding:0,overflow:"hidden"}}><div style={{padding:"12px 14px",borderBottom:`1px solid ${C.line}`,fontSize:13,fontWeight:600}}>Going out: regular costs coming up</div><div style={{maxHeight:330,overflowY:"auto"}}>{upcomingOut.slice(0,12).map((x,i)=><div key={i} className="flex items-center justify-between" style={{padding:"10px 14px",borderBottom:`1px solid ${C.line}`}}><div><div style={{fontSize:12.8,fontWeight:600}}>{x.name}</div><div style={{fontSize:11,color:C.mut2}}>{x.category||"Other"} · due {fmtDate(x.date)}</div></div><b style={{fontSize:13}}>{gbp2(x.amount)}</b></div>)}{!upcomingOut.length&&<div style={{padding:14,fontSize:12,color:C.mut2}}>No regular costs set up. Add them under Money out.</div>}</div></Card>
      </div>
    </>}
    {tab==="in"&&<>
      <div className="flex items-center gap-2 flex-wrap mb-5"><TemplateButtons label="Make a document:" ids={["invoice","receipt","schedule"]} ctx={{}}/></div>
      <div className="grid grid-cols-3 gap-3 mb-4"><Stat label="Received this month" value={gbp(sumA(payments.filter(x=>x.status==="paid"&&String(x.paidOn||"").slice(0,7)===todayISO().slice(0,7))))} accent={C.green}/><Stat label="Still to come (all plans)" value={gbp(sumA(payments.filter(x=>x.status!=="paid")))} accent={C.amber}/><Stat label="Recurring income" value={`${gbp(recurring)}/mo`} accent={C.blue} sub={subMrr>0?`incl. ${gbp(subMrr)} from product subscriptions`:"Retainers and subscriptions"}/></div>
      <div className="mb-6"><ReceivablesOverview listOnly maxHeight={520} limit={200} title="Payments due to us (upcoming and overdue)" payments={payments} customers={customers} projects={projects} onOpenProject={onOpenProject} onMarkPaid={(pay)=>om({type:"markPaid",payment:pay})} onInvoice={(pay)=>om({type:"doc",templateId:"invoice",ctx:{paymentId:pay.id}})} onSendReminder={(pay)=>om({type:"chase",payment:pay})}/></div>
      <h2 style={{fontSize:14,fontWeight:600,color:C.text,marginBottom:12}}>Invoices & receivables</h2><Card className="kt-hscroll" style={{padding:0,marginBottom:24,overflow:"hidden"}}>{projects.map(p=>{const out=Math.max(0,(p.value||0)-(p.paid||0));const st=INVOICE_STATUS.find(s=>s.key===p.invoiceStatus)||INVOICE_STATUS[0];const planned=payments.some(x=>x.projectId===p.id);return <div key={p.id} className="grid items-center kt-row" style={{gridTemplateColumns:"2fr 1.3fr 1fr 1fr 1.2fr",padding:"12px 16px",fontSize:12.5,color:C.text,borderBottom:`1px solid ${C.line}`}}><span>{p.name}</span><span style={{color:C.mut}}>{custName(customers,p.customerId)}</span><span>{gbp(p.paid)} paid</span><span style={{color:out?C.orange:C.mut2}}>{gbp(out)} due</span>{planned?<button onClick={()=>onOpenProject&&onOpenProject(p.id)} title="Driven by the payment plan" style={{textAlign:"left"}}><Chip label={`${st.label} · plan`} color={st.color}/></button>:<select value={p.invoiceStatus} onChange={e=>onInvoiceStatus(p.id,e.target.value)} style={{background:C.panel2,color:st.color,border:`1px solid ${st.color}44`,borderRadius:6,fontSize:12,padding:"4px 6px",outline:"none"}}>{INVOICE_STATUS.map(x=><option key={x.key} value={x.key} style={{background:C.panel2,color:C.text}}>{x.label}</option>)}</select>}</div>})}{!projects.length&&<div style={{padding:14,fontSize:12,color:C.mut2}}>No invoices yet.</div>}</Card>
      <h2 style={{fontSize:14,fontWeight:600,color:C.text,marginBottom:12}}>By customer</h2><Card style={{padding:0,overflow:"hidden"}}>{customers.map(c=>{const ps=projects.filter(p=>p.customerId===c.id);const rev=ps.reduce((a,p)=>a+(p.revenueRecognised||0),0);const cost=expenses.filter(e=>expenseTypeOf(e)==="project"&&(e.customerId===c.id||ps.some(p=>p.id===e.projectId))).reduce((a,e)=>a+(Number(e.amount)||0),0);return <div key={c.id} className="flex items-center justify-between" style={{padding:"12px 16px",borderBottom:`1px solid ${C.line}`}}><div><div style={{fontSize:12.5,color:C.text,fontWeight:600}}>{c.company}</div><div style={{fontSize:10.5,color:C.mut2}}>{gbp(rev)} revenue · {gbp(cost)} direct costs · {gbp(rev-cost)} project contribution</div></div><button onClick={()=>exportCustomer(c)} style={{fontSize:11.5,color:C.cyan}}><Download size={13} style={{display:"inline"}}/> Export</button></div>})}{!customers.length&&<div style={{padding:14,fontSize:12,color:C.mut2}}>No customers yet.</div>}</Card>
    </>}
    {tab==="out"&&<>
      <MonthlyOutgoings expenses={expenses} recurring={regularCosts}/>
      <RecurringCostsCard recurring={regularCosts} expenses={expenses} categories={EXPENSE_CATEGORIES} onSave={actions.saveRecurring} onDelete={actions.deleteRecurring}/>
      <h2 style={{fontSize:14,fontWeight:600,color:C.text,marginBottom:12}}>All costs</h2>
      <div className="grid grid-cols-2 gap-4 mb-7">{costList("overhead","Business overheads","Company-wide running costs")}{costList("customer","Customer / pre-sales costs","Discovery, sales and account costs")}{costList("project","Project costs","Direct client delivery costs")}{costList("product","Internal product costs","KAI-TEQ-owned product investment")}</div>
    </>}
    {tab==="profit"&&<>
      <div className="grid grid-cols-4 gap-3 mb-4">{stats.map(x=><Stat key={x.label} {...x}/>)}</div>
      <div className="flex items-center gap-2 mb-6" style={{fontSize:11.5,color:C.mut2}}><span>Recurring income:</span><span style={{color:C.blue,fontWeight:600}}>{gbp(recurring)}/mo</span>{subMrr>0&&<span>(incl. {gbp(subMrr)} from product subscriptions)</span>}<span>·</span><span>Operating profit = payments received (and recognised project revenue) − all KAI-TEQ costs.</span></div>
      <h2 style={{fontSize:14,fontWeight:600,color:C.text,marginBottom:12}}>Project profitability</h2><Card className="kt-hscroll" style={{padding:0,marginBottom:24,overflow:"hidden"}}><div className="grid kt-row" style={{gridTemplateColumns:"1.7fr 1.2fr .8fr .8fr .8fr .7fr .9fr",padding:"12px 16px",fontSize:11,color:C.mut2,borderBottom:`1px solid ${C.line}`}}><span>PROJECT</span><span>CUSTOMER</span><span>REVENUE</span><span>COSTS</span><span>PROFIT</span><span>MARGIN</span><span>STATUS</span></div>{projects.map(p=>{const st=projectStatus(p),pr=projectProfit(p,expenses);return <div key={p.id} className="grid items-center kt-row" style={{gridTemplateColumns:"1.7fr 1.2fr .8fr .8fr .8fr .7fr .9fr",padding:"12px 16px",fontSize:12.5,color:C.text,borderBottom:`1px solid ${C.line}`}}><span>{p.name}</span><span style={{color:C.mut}}>{custName(customers,p.customerId)}</span><span>{gbp(p.revenueRecognised)}</span><span style={{color:C.amber}}>{gbp(projectCosts(expenses,p.id))}</span><span style={{color:pr>=0?C.green:C.red}}>{gbp(pr)}</span><span>{projectMargin(p,expenses).toFixed(1)}%</span><Chip label={st.label} color={st.color}/></div>})}{!projects.length&&<div style={{padding:14,fontSize:12,color:C.mut2}}>No projects yet.</div>}</Card>
    </>}
    {showExp&&<ExpenseModal customers={customers} projects={projects} products={products} onClose={()=>setShowExp(false)} onCreate={onAddExpense}/>}</div>;
}

/* --------------------------- Tasks --------------------------- */
/* Planning: put a task on "My Day" or "This week" so it shows on My Day, whatever its due date.
   Stored on the task as myDay ("today" | "week" | "") with myDayAt, the date it was planned. */
const PLAN_OPTS = [{ key: "", label: "Not planned" }, { key: "today", label: "My Day" }, { key: "week", label: "This week" }];
const PLAN_LABEL = { today: "My Day", week: "This week" };
const planPatch = (k) => ({ myDay: k || "", myDayAt: k ? todayISO() : "" });
function PlanTag({ k }) { if (!PLAN_LABEL[k]) return null; return <span style={{ display: "inline-flex", alignItems: "center", gap: 3, marginLeft: 6, padding: "1px 6px", borderRadius: 6, background: C.goldSoft, color: "#8A6500", fontSize: 10, fontWeight: 600, verticalAlign: "1px", whiteSpace: "nowrap" }}>{k === "today" ? <Sun size={10} /> : <CalendarDays size={10} />}{PLAN_LABEL[k]}</span>; }
function PlanPicker({ value, onChange }) {
  return (<div className="flex gap-1 p-1 rounded-xl" style={{ background: "rgba(13,33,61,.05)" }}>{PLAN_OPTS.map((o) => { const on = (value || "") === o.key; return <button key={o.key || "none"} type="button" onClick={() => onChange(o.key)} className="kt-plan-seg flex-1 flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5" style={{ fontSize: 12.5, fontWeight: 600, color: on ? C.navy : C.mut, background: on ? "#fff" : "transparent", boxShadow: on ? "0 4px 12px -6px rgba(6,15,31,.3)" : "none" }}>{o.key === "today" && <Sun size={13} style={{ color: on ? C.goldDeep : "currentColor" }} />}{o.key === "week" && <CalendarDays size={13} style={{ color: on ? C.goldDeep : "currentColor" }} />}{o.label}</button>; })}</div>);
}
function TaskModal({ customers = [], projects, products = [], preset, presetCustomerId = "", task, onClose, onCreate, onSave }) {
  const { company, user, pushToast } = useApp(); const editing = !!task;
  const [f, setF] = useState(() => editing ? { notes: "", due: "", myDay: "", customerId: "", projectId: "", ...task } : { title: "", projectId: preset || (projects[0]?.id || "internal"), customerId: presetCustomerId, type: "feature", col: "todo", assignee: user || "Tatenda", due: "", notes: "", assignedBy: user || "", myDay: "" });
  const [notify, setNotify] = useState(true);
  /* when editing, only offer the email if the task is being handed to someone new */
  const person = assigneeList(company).find((x) => x.key === f.assignee); const canNotify = person && person.key !== user && !!person.email && (!editing || f.assignee !== task.assignee);
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const target = f.customerId ? `customer:${f.customerId}` : f.projectId;
  const setTarget=(v)=>{if(v.startsWith("customer:")) setF(x=>({...x,customerId:v.slice(9),projectId:""})); else setF(x=>({...x,projectId:v,customerId:""}));};
  const save = () => { if (!f.title.trim()) return;
    const planUnchanged = editing && (f.myDay || "") === (task.myDay || ""); const plan = planUnchanged ? {} : planPatch(f.myDay);
    const t = editing ? { ...f, title: f.title.trim(), ...plan, ...(f.assignee !== task.assignee ? { assignedBy: user || "" } : {}) } : { id: "t" + Date.now(), ...f, title: f.title.trim(), ...plan };
    if (editing) onSave(task.id, t); else onCreate(t); onClose();
    if (canNotify && notify) { const where = t.customerId ? custName(customers, t.customerId) : t.projectId === "internal" ? "Internal / KAI-TEQ" : (projects.find((p) => p.id === t.projectId)?.name || products.find((p) => p.id === t.projectId)?.name || "");
      notifyAssignee(t, { company, user, where }).then((r) => { if (r.ok && r.via === "gmail") pushToast?.(`${person.name} has been emailed the task.`, "good"); }); } };
  return (<Modal title={editing ? "Edit task" : "Add task"} onClose={onClose} onSave={save} saveLabel={editing ? (canNotify && notify ? "Save & email them" : "Save changes") : (canNotify && notify ? "Add task & email them" : "Add task")}>
    <Field label="Task"><input style={inputStyle} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Follow up after discovery" /></Field>
    <Field label="Link task to"><select style={inputStyle} value={target} onChange={(e) => setTarget(e.target.value)}>{customers.map(c=><option key={c.id} value={`customer:${c.id}`}>{c.company} (customer / pre-sales)</option>)}{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}{products.map((p) => <option key={p.id} value={p.id}>{p.name} (product)</option>)}<option value="internal">Internal / KAI-TEQ</option></select></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Assigned to"><AssigneeSelect value={f.assignee} onChange={(v) => set("assignee", v)} company={company} /></Field>
      <Field label="Due date"><input style={inputStyle} type="date" value={f.due} onChange={(e) => set("due", e.target.value)} /></Field>
      <Field label="Type"><select style={inputStyle} value={f.type} onChange={(e) => set("type", e.target.value)}>{TASK_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></Field>
      <Field label="Status"><select style={inputStyle} value={f.col} onChange={(e) => set("col", e.target.value)}>{COLS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select></Field></div>
    <Field label="Show on My Day"><PlanPicker value={f.myDay} onChange={(v) => set("myDay", v)} /></Field>
    <Field label="Details (optional)"><textarea rows={2} style={{ ...inputStyle, resize: "vertical" }} value={f.notes} onChange={(e) => set("notes", e.target.value)} placeholder="Anything they need to know" /></Field>
    {canNotify && <label className="flex items-center gap-2" style={{ fontSize: 12.5 }}><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Email {person.name.split(" ")[0]} the task ({person.email})</label>}
    {f.assignee !== user && f.assignee !== "Client" && person && !person.email && <div style={{ fontSize: 11.5, color: C.mut2 }}>Add {person.name}'s email under Team &amp; Security → People to email them their tasks.</div>}</Modal>);
}
function Tasks({ customers = [], projects, products = [], tasks, onMoveTask, onDeleteTask, onNew }) {
  const [filter, setFilter] = useState("all"); const [showOldDone, setShowOldDone] = useState(false);
  const [who, setWho] = useState("all");
  const nameFor = (id, customerId) => customerId ? `${custName(customers, customerId)} · customer` : id === "internal" ? "Internal / KAI-TEQ" : ((projects.find((p) => p.id === id) || {}).name || (products.find((p) => p.id === id) || {}).name || "—");
  let shown = filter === "all" ? tasks : filter.startsWith("customer:") ? tasks.filter(t=>t.customerId===filter.slice(9)) : tasks.filter((t) => t.projectId === filter);
  if (who !== "all") shown = shown.filter((t) => t.assignee === who);
  const { actions, company, user } = useApp();
  const reassign = (t, v) => { actions.updateTask(t.id, { assignee: v, assignedBy: user }); const p = assigneeList(company).find((x) => x.key === v); if (p?.email && v !== user && window.confirm(`Email ${p.name} about “${t.title}”?`)) notifyAssignee({ ...t, assignee: v }, { company, user, where: nameFor(t.projectId, t.customerId) }); };
  const filterCustomer = filter.startsWith("customer:") ? filter.slice(9) : (projects.find((p) => p.id === filter)?.customerId || "");
  const filterProject = projects.some((p) => p.id === filter) ? filter : "";
  return (<div><Topbar title="Tasks" sub="Sprint work, bugs, client and meeting actions — across everything." action={<div className="flex gap-2"><Btn onClick={() => actions.openModal({ type: "taskSend", presetCustomerId: filterCustomer, presetProjectId: filterProject })}><Send size={15} /> Send tasks to customer</Btn><Btn primary onClick={() => onNew(null)}><Plus size={15} /> Add task</Btn></div>} />
    <div className="flex items-center gap-2 mb-4">
      <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ ...inputStyle, width: "auto", padding: "7px 11px" }}><option value="all">All work</option>{customers.map(c=><option key={`c-${c.id}`} value={`customer:${c.id}`}>{c.company} (customer)</option>)}{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}{products.map((p) => <option key={p.id} value={p.id}>{p.name} (product)</option>)}<option value="internal">Internal / KAI-TEQ</option></select>
      <select value={who} onChange={(e) => setWho(e.target.value)} style={{ ...inputStyle, width: "auto", padding: "7px 11px" }}><option value="all">Everyone</option>{assigneeList(company).map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}<option>Client</option></select>{who !== "all" && <span style={{ fontSize: 12, color: C.mut }}>{shown.filter((t) => t.col !== "done").length} open task{shown.filter((t) => t.col !== "done").length === 1 ? "" : "s"} for {who === "Client" ? "clients" : who}</span>}</div>
    <div className="grid grid-cols-5 gap-2.5 kt-stack">{COLS.map((col) => { const all = shown.filter((t) => t.col === col.key);
      /* Done keeps the last two weeks on the board; older finished work is tucked away */
      const recent = (t) => !t.completedAt || Date.now() - new Date(t.completedAt).getTime() < 14 * 86400000;
      const items = col.key === "done" && !showOldDone ? all.filter(recent) : all; const hiddenDone = all.length - items.length;
      return (<div key={col.key} className="rounded-xl p-2.5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between mb-3"><span style={{ fontSize: 11, fontWeight: 600, color: col.color }}>{col.label}</span><span style={{ fontSize: 11, color: C.mut2 }}>{all.length}</span></div>
        <div className="flex flex-col gap-2">{items.map((t) => { const type = TASK_TYPES.find((x) => x.key === t.type) || TASK_TYPES[0]; const di = t.col === "done" ? null : dueInfo(t.due); const isDone = t.col === "done";
          return (<div key={t.id} className="rounded-lg p-2.5" style={{ background: C.panel2, border: `1px solid ${C.line}`, opacity: isDone ? 0.72 : 1 }}>
            <div className="flex items-start justify-between gap-1"><button className="kt-task-title" title="Edit task" onClick={() => actions.openModal({ type: "task", data: t })} style={{ textAlign: "left", fontSize: 12.5, color: isDone ? C.mut : C.text, marginBottom: 4, textDecoration: isDone ? "line-through" : "none" }}>{isDone && <CheckCircle2 size={12} style={{ display: "inline", color: C.green, marginRight: 5, verticalAlign: "-2px" }} />}{t.title}{!isDone && t.myDay && <PlanTag k={t.myDay} />}</button><div className="flex gap-1.5" style={{ flex: "none" }}><button title="Edit task" aria-label={`Edit “${t.title}”`} onClick={() => actions.openModal({ type: "task", data: t })} style={{ color: C.mut2 }}><Pencil size={12} /></button>{(t.customerId || (t.projectId && projects.some((p) => p.id === t.projectId))) && <button title="Send this task to the customer" onClick={() => actions.openModal({ type: "taskSend", presetCustomerId: t.customerId || projects.find((p) => p.id === t.projectId)?.customerId, onlyTaskId: t.id })} style={{ color: C.mut2 }}><Send size={12} /></button>}<button onClick={() => onDeleteTask(t.id)} style={{ color: C.mut2 }}><X size={13} /></button></div></div>
            <div style={{ fontSize: 10.5, color: C.mut2, marginBottom: 6 }}>{nameFor(t.projectId, t.customerId)}{t.sentAt ? <span style={{ color: C.green }}> · sent {fmtDate(t.sentAt, { day: "numeric", month: "short" })}</span> : null}</div>
            <div className="flex items-center justify-between mb-2"><div className="flex items-center gap-1.5 min-w-0"><Avatar name={t.assignee} size={15} /><select title="Assigned to" value={t.assignee || ""} onChange={(e) => reassign(t, e.target.value)} style={{ fontSize: 10.5, border: "none", background: "transparent", color: C.mut, maxWidth: 86, padding: 0, cursor: "pointer" }}>{assigneeList(company).map((p) => <option key={p.key} value={p.key}>{p.name.split(" ")[0]}</option>)}<option value="Client">Client</option>{t.assignee && !assigneeList(company).some((p) => p.key === t.assignee) && t.assignee !== "Client" && <option value={t.assignee}>{t.assignee}</option>}</select><Chip label={type.label} color={type.color} /></div>{di && <span style={{ fontSize: 10, color: di.color }}>{di.label}</span>}</div>
            <div className="flex items-center justify-between gap-2"><div className="flex gap-1">{COLS.map((c) => (<button key={c.key} onClick={() => onMoveTask(t.id, c.key)} title={"Move to " + c.label} style={{ width: 11, height: 4, borderRadius: 3, border: "none", cursor: "pointer", background: c.key === t.col ? GRAD : C.line }} />))}</div>
              {!isDone && <select title="Show on My Day" aria-label={`Plan “${t.title}”`} value={t.myDay || ""} onChange={(e) => actions.updateTask(t.id, planPatch(e.target.value))} style={{ fontSize: 10.5, border: "none", background: "transparent", color: t.myDay ? "#8A6500" : C.mut2, fontWeight: t.myDay ? 600 : 400, padding: 0, cursor: "pointer" }}>{PLAN_OPTS.map((o) => <option key={o.key || "none"} value={o.key}>{o.key ? o.label : "Plan…"}</option>)}</select>}</div></div>); })}
          {items.length === 0 && <div style={{ fontSize: 11, color: C.mut2, padding: "4px 0" }}>—</div>}
          {col.key === "done" && (hiddenDone > 0 || showOldDone) && <button onClick={() => setShowOldDone((x) => !x)} style={{ fontSize: 11, color: C.cyan, textAlign: "left", padding: "2px 0" }}>{showOldDone ? "Hide older finished tasks" : `Show ${hiddenDone} finished more than 2 weeks ago`}</button>}</div></div>); })}</div></div>);
}

/* --------------------------- Calendar / Meetings --------------------------- */
const MEET_OUTCOME = { scheduled: { label: "Scheduled", color: C.cyan }, completed: { label: "Completed", color: C.green }, cancelled: { label: "Cancelled", color: C.red }, rescheduled: { label: "Rescheduled", color: C.amber } };
function MeetingModal({ customers, projects = [], presetCustomerId = "", presetProjectId = "", company, onClose, onCreate }) {
  const liveFor = (cid) => projects.filter((p) => p.customerId === cid && (p.lifecycle || "active") !== "archived");
  const autoFor = (cid) => { const c = customers.find((x) => x.id === cid); const live = liveFor(cid); return { attendees: c?.email || "", projectId: presetProjectId || (live.length === 1 ? live[0].id : "") }; };
  const firstCid = presetCustomerId || projects.find((p) => p.id === presetProjectId)?.customerId || customers[0]?.id || "";
  const [kind, setKind] = useState(() => presetCustomerId || presetProjectId || customers.length ? "customer" : "internal");
  const [f, setF] = useState(() => ({ customerId: firstCid, title: "", type: "Discovery", start: "", end: "", location: "Google Meet", lead: "Tatenda", reminders: (company?.reminderDefaults || []).map((r) => ({ ...r, id: uid("r") })), ...autoFor(firstCid) }));
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const { user, pushToast } = useApp(); const ms = useGoogle();
  const [teams, setTeams] = useState(() => googleConfigured); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const [repeat, setRepeat] = useState(() => ({ ...NO_REPEAT })); const [sendMode, setSendMode] = useState("now"); const [sendAt, setSendAt] = useState("");
  const customer = customers.find((c) => c.id === f.customerId);
  const customerProjects = projects.filter((p) => p.customerId === f.customerId);
  const internal = kind === "internal";
  const INTERNAL_TYPES = ["Team meeting", "Partner", "Supplier", "Interview", "Planning", "Other"];
  const switchKind = (k) => { setKind(k); if (k === "internal") setF((x) => ({ ...x, customerId: "", projectId: "", attendees: "", type: INTERNAL_TYPES.includes(x.type) ? x.type : "Team meeting" })); else setF((x) => ({ ...x, customerId: firstCid, type: "Discovery", ...autoFor(firstCid) })); };
  const autoTitle = internal ? `${f.type}${f.type === "Team meeting" ? "" : " meeting"} — KAI-TEQ` : `${f.type} — ${customer?.company || "customer"}`;
  const save = async () => { if ((!internal && !f.customerId) || busy) return; setErr(""); const title = f.title.trim() || autoTitle; const start = f.start ? new Date(f.start).toISOString() : ""; const end = f.end ? new Date(f.end).toISOString() : (f.start ? new Date(new Date(f.start).getTime() + 3600000).toISOString() : "");
    const rec = { id: "m" + Date.now(), ...f, ...(internal ? { customerId: "", projectId: "", internal: true } : {}), title, start, end, when: "", source: "kai-teq", outlookEventId: "", syncStatus: "local", outcome: "scheduled", notes: { agenda: "", present: "", discussion: "", actions: "", decisions: "", followups: "" } };
    if (repeat.freq !== "none" && !start) return setErr("Add the start date and time to make a repeating meeting.");
    /* one meeting, or one per date for a repeating meeting (linked as a series) */
    let rows = buildMeetingRows(rec, repeat, f.start);
    if (teams && ms.configured) {
      if (!start) return setErr("Add the start date and time so the invites can go out.");
      if (!ms.account) return setErr("Google isn't connected (see the message above), or untick “Create a Google Meet”.");
      const proj = projects.find((p) => p.id === f.projectId); const agendaHtml = defaultAgendaHtml(rows[0], proj?.name);
      if (sendMode === "later") {
        const bad = checkSendAt(sendAt, rows[0].start); if (bad) return setErr(bad);
        rows = rows.map((r) => ({ ...r, calProvider: "google", location: "Google Meet", inviteStatus: "scheduled", inviteSendAt: new Date(sendAt).toISOString(), inviteOrganiser: ms.account.username, inviteAgendaHtml: agendaHtml }));
        pushToast?.(`Meeting saved. The invites will go out ${whenShort(sendAt)}.`, "good");
      } else {
        setBusy(true);
        try { const patches = await sendInvitesNow(rows, { account: ms.account, agendaHtml }); rows = rows.map((r) => ({ ...r, ...(patches[r.id] || {}) }));
          pushToast?.(!rows[0].teamsJoinUrl ? "Invites sent. The Meet link will appear shortly." : rows.length > 1 ? `Google Meet created and one invite sent for all ${rows.length} meetings.` : "Google Meet created and invites sent.", "good");
        } catch (e) { setBusy(false); return setErr(`Couldn't create the Google Meet: ${e.message || e}`); }
        setBusy(false);
      }
    }
    onCreate(rows); onClose(); };
  return (<Modal wide title={internal ? "Schedule a meeting" : "Schedule customer meeting"} onClose={onClose} onSave={save} saveLabel={busy ? "Sending invites…" : teams && ms.configured ? (sendMode === "later" ? "Save & schedule invites" : "Schedule & send invites") : repeat.freq !== "none" ? "Create repeating meeting" : "Schedule meeting"}>
    <div className="flex gap-2 flex-wrap">{[["customer", "With a customer"], ["internal", "Internal / other (no customer)"]].map(([k, l]) => <button key={k} type="button" onClick={() => switchKind(k)} className="rounded-lg px-3 py-2" style={{ fontSize: 12.5, fontWeight: 600, background: kind === k ? "rgba(33,64,106,.14)" : C.panel2, color: kind === k ? C.text : C.mut, border: `1px solid ${kind === k ? C.blue : C.line}` }}>{l}</button>)}</div>
    {internal ? <div className="grid grid-cols-2 gap-3"><Field label="Type"><select style={inputStyle} value={f.type} onChange={(e) => set("type", e.target.value)}>{INTERNAL_TYPES.map((t) => <option key={t}>{t}</option>)}</select></Field><Field label="Lead"><select style={inputStyle} value={f.lead} onChange={(e) => set("lead", e.target.value)}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select></Field></div> : <>
    <div className="grid grid-cols-2 gap-3"><Field label="Customer"><select style={inputStyle} value={f.customerId} onChange={(e) => { const cid = e.target.value; setF((x) => ({ ...x, customerId: cid, ...autoFor(cid) })); }}><option value="">Select customer</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}</select></Field>
      <Field label="Project (optional)"><select style={inputStyle} value={f.projectId} onChange={(e) => set("projectId", e.target.value)}><option value="">Customer-level meeting</option>{customerProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div>
    <div className="grid grid-cols-2 gap-3"><Field label="Type"><select style={inputStyle} value={f.type} onChange={(e) => set("type", e.target.value)}>{["Discovery", "Review", "Demo", "Kick-off", "Project update", "Support", "Commercial", "Other"].map((t) => <option key={t}>{t}</option>)}</select></Field><Field label="Lead"><select style={inputStyle} value={f.lead} onChange={(e) => set("lead", e.target.value)}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select></Field></div></>}
    <Field label="Meeting title"><input style={inputStyle} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder={autoTitle} /></Field>
    <div className="grid grid-cols-2 gap-3"><Field label="Start"><input style={inputStyle} type="datetime-local" value={f.start} onChange={(e) => set("start", e.target.value)} /></Field><Field label="End (optional)"><input style={inputStyle} type="datetime-local" value={f.end} onChange={(e) => set("end", e.target.value)} /></Field></div>
    <Card style={{ padding: 12, background: C.panel2 }}><RepeatPicker value={repeat} onChange={setRepeat} start={f.start} /></Card>
    <Field label="Attendees" hint="Everyone here gets the invite and the automatic reminders"><AttendeePicker value={f.attendees} onChange={(v) => set("attendees", v)} customer={customer} company={company} user={user} /></Field>
    <TeamsSwitch on={teams} onChange={setTeams} ms={ms} />
    {teams && ms.configured && <InviteTimingPicker mode={sendMode} sendAt={sendAt} onMode={setSendMode} onSendAt={setSendAt} firstStart={f.start ? new Date(f.start).toISOString() : ""} />}
    {!(teams && ms.configured) && <Field label="Location / Link"><input style={inputStyle} value={f.location} onChange={(e) => set("location", e.target.value)} placeholder="Address, or paste a Meet / Teams / Zoom link" /></Field>}
    {err && <div style={{ fontSize: 12.5, color: C.red }}>{err}</div>}
    <Card style={{ padding: 12, background: C.panel2 }}><RemindersEditor value={f.reminders} onChange={(v) => set("reminders", v)} customerHasEmail={Boolean((!internal && customer?.email) || /@/.test(f.attendees))} /></Card>
  </Modal>);
}
function Meetings({ customers, projects = [], meetings, onUpdate, onDelete, onNew, onCreateTasks, onImport }) {
  const [openId, setOpenId] = useState(null); const [filter, setFilter] = useState("upcoming"); const [delAsk, setDelAsk] = useState(false);
  const m = meetings.find((x) => x.id === openId);
  const typeColor = { Discovery: C.cyan, Review: C.purple, Demo: C.amber, "Kick-off": C.blue, Support: C.green, Commercial: C.orange, Other: C.mut };
  const { company, user, actions: A } = useApp();
  if (m) {
    const customer = customers.find((c) => c.id === m.customerId); const project = projects.find((p) => p.id === m.projectId);
    return (<div><button onClick={() => setOpenId(null)} className="flex items-center gap-1 mb-4" style={{ color: C.mut, fontSize: 13 }}><ChevronRight size={14} style={{ transform: "rotate(180deg)" }} /> Calendar</button>
      <div className="flex items-start justify-between mb-5 gap-3 flex-wrap"><div><div className="flex items-center gap-3"><h1 style={{ fontSize: 22, fontWeight: 600, color: C.text }}>{m.title}</h1><Chip label={m.type} color={typeColor[m.type] || C.cyan} />{m.seriesId && <Chip label={m.recurrence?.label || "Repeats"} color={C.goldDeep} />}</div><div className="flex items-center gap-2 mt-1 flex-wrap" style={{ fontSize: 13, color: C.mut }}><Building2 size={14} /> {meetWho(customers, m)}{project ? ` · ${project.name}` : ""} · <Clock size={13} /> {meetingWhen(m)} · <Avatar name={m.lead} size={18} /> {m.lead}</div>{m.location && <div className="flex items-center gap-1 mt-1" style={{fontSize:12,color:C.mut2}}><MapPin size={12}/>{m.location}</div>}</div>
        <div className="flex items-center gap-2 flex-wrap"><JoinTeamsButton meeting={m} always /><Btn small onClick={() => A.openModal({ type: "doc", templateId: "agenda", ctx: { meetingId: m.id } })}><ListChecks size={13} /> {m.agendaSentAt ? "Agenda sent ✓" : "Prepare agenda"}</Btn>{m.outlookWebLink && <a href={m.outlookWebLink} target="_blank" rel="noopener noreferrer" className="rounded-lg px-3 py-2" style={{ background: C.panel2, color: C.cyan, border: `1px solid ${C.line}`, fontSize: 12 }}>Open in {m.calProvider === "google" ? "Google Calendar" : "Outlook"}</a>}{!m.outlookEventId && <button onClick={() => downloadMeetingICS(m, meetWho(customers,m))} disabled={!m.start} className="rounded-lg px-3 py-2" style={{background:C.panel2,color:m.start?C.cyan:C.mut2,border:`1px solid ${C.line}`,fontSize:12}}><CalendarDays size={13} style={{display:"inline",marginRight:6}}/>Add to Outlook</button>}<select value={m.outcome} onChange={(e) => onUpdate(m.id, { outcome: e.target.value })} style={{ ...inputStyle, width: "auto", padding: "7px 10px", color: (MEET_OUTCOME[m.outcome] || {}).color }}>{Object.keys(MEET_OUTCOME).map((k) => <option key={k} value={k} style={{ color: C.text }}>{MEET_OUTCOME[k].label}</option>)}</select><button onClick={() => { if (m.seriesId) return setDelAsk(true); if (window.confirm("Delete meeting?")) { onDelete(m.id); setOpenId(null); } }} className="flex items-center justify-center rounded-lg" style={{ width: 38, height: 38, background: C.panel2, color: C.mut, border: `1px solid ${C.line}` }}><Trash2 size={15} /></button></div></div>
      <PhoneJoinHint meeting={m} />
      <div className="mt-3"><InviteScheduleCard meeting={m} meetings={meetings} onUpdate={onUpdate} projectName={project?.name} /><SeriesPanel meeting={m} meetings={meetings} onUpdate={onUpdate} onOpen={setOpenId} /></div>
      {delAsk && <DeleteSeriesModal meeting={m} meetings={meetings} onClose={() => setDelAsk(false)} onDelete={(id, scope) => { onDelete(id, scope); setOpenId(null); }} />}
      <div className="grid grid-cols-3 gap-4 mb-5 mt-3">
        <Card style={{ padding: 14 }}><div style={{ fontSize: 12, color: C.mut, marginBottom: 8 }}>Details</div>
          <div className="grid grid-cols-2 gap-2"><Field label="Start"><input style={{ ...inputStyle, fontSize: 13 }} type="datetime-local" value={m.start ? new Date(new Date(m.start).getTime() - new Date(m.start).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ""} onChange={(e) => onUpdate(m.id, { start: e.target.value ? new Date(e.target.value).toISOString() : "", ...(m.seriesId && !m.outlookEventId ? { seriesMoved: true } : {}) })} /></Field>
          <Field label="Project"><select style={{ ...inputStyle, fontSize: 13 }} value={m.projectId || ""} onChange={(e) => onUpdate(m.id, { projectId: e.target.value })}><option value="">Customer-level</option>{projects.filter((p) => p.customerId === m.customerId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div>
          <div className="mt-2"><Field label="Attendees" hint={m.outlookEventId ? "Changes here update the calendar invite for everyone" : ""}><AttendeePicker value={m.attendees || ""} onChange={(v) => onUpdate(m.id, { attendees: v })} customer={customer} company={company} user={user} /></Field></div></Card>
        <Card className="col-span-2" style={{ padding: 14 }}><RemindersEditor value={m.reminders || []} onChange={(v) => onUpdate(m.id, { reminders: v })} customerHasEmail={Boolean(customer?.email || /@/.test(m.attendees || ""))} /><div className="mt-3 pt-3" style={{ borderTop: `1px solid ${C.line}` }}><ReminderStatus meeting={m} /></div><div className="mt-2"><AutomationStatus compact /></div></Card>
      </div>
      <MeetingNotesPanel meeting={m} customer={customer} project={project} onUpdate={onUpdate} onCreateTasks={onCreateTasks} />
    </div>);
  }
  const now = Date.now(); const sorted=[...meetings].sort((a,b)=>new Date(a.start||0)-new Date(b.start||0));
  const seenSeries=new Set(); /* Upcoming: a repeating meeting shows once, at its next date */
  const shown=sorted.filter(m=>filter==="all"?true:filter==="past"?(m.start&&new Date(m.start).getTime()<now):( !m.start || new Date(m.start).getTime()>=now)).filter(m=>filter!=="upcoming"||!m.seriesId||(seenSeries.has(m.seriesId)?false:(seenSeries.add(m.seriesId),true)));
  return (<div><Topbar title="Calendar" sub="KAI-TEQ meetings and your Google Calendar in one place." action={<Btn primary onClick={onNew}><Plus size={15} /> Schedule meeting</Btn>} />
    <OutlookConnectPanel meetings={meetings} onImport={onImport} onUpdate={onUpdate}/>
    <div className="mb-4"><AutomationStatus /></div>
    <div className="flex gap-2 mb-4">{[["upcoming","Upcoming"],["past","Past"],["all","All"]].map(([k,l])=><button key={k} onClick={()=>setFilter(k)} className="rounded-lg px-3 py-2" style={{fontSize:12,background:filter===k?"rgba(33,64,106,.18)":C.panel2,color:filter===k?C.text:C.mut,border:`1px solid ${filter===k?C.blue:C.line}`}}>{l}</button>)}</div>
    <div className="flex flex-col gap-3">{shown.map((m) => { const oc = MEET_OUTCOME[m.outcome] || MEET_OUTCOME.scheduled; return (<Card key={m.id} className="cursor-pointer" style={{ padding: 16 }}><div className="flex items-center justify-between" onClick={() => setOpenId(m.id)}><div className="flex items-center gap-4"><div className="flex items-center justify-center rounded-lg" style={{ width: 42, height: 42, background: C.panel2 }}><Video size={20} style={{ color: typeColor[m.type] || C.cyan }} /></div><div><div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{m.title}</div><div style={{ fontSize: 12, color: C.mut }}>{meetWho(customers, m)}{m.projectId ? ` · ${projName(projects,m.projectId)}` : ""}</div><div style={{fontSize:11,color:C.mut2,marginTop:3}}>{m.location || "Location not set"}</div></div></div><div className="flex items-center gap-5"><JoinTeamsButton meeting={m} small /><MeetingScheduleChips meeting={m} meetings={meetings} />{(m.reminders || []).length > 0 && <span title={`${m.reminders.length} automatic reminder${m.reminders.length === 1 ? "" : "s"}`} className="flex items-center gap-1" style={{ fontSize: 11.5, color: C.mut }}><Bell size={13} /> {m.reminders.length}</span>}<Chip label={oc.label} color={oc.color} /><div className="flex items-center gap-1" style={{ fontSize: 12.5, color: C.text }}><Clock size={13} style={{ color: C.mut }} /> {meetingWhen(m)}</div><div className="flex items-center gap-1.5" style={{ fontSize: 12, color: C.mut }}><Avatar name={m.lead} size={18} /> {m.lead}</div></div></div></Card>); })}{!shown.length&&<Card style={{padding:16}}><span style={{fontSize:12.5,color:C.mut2}}>No meetings in this view.</span></Card>}</div><MeetingBackgrounds /></div>);
}

/* --------------------------- Discovery --------------------------- */
function DiscoveryActions({ pid, projects }) {
  const { actions } = useApp(); const p = projects.find((x) => x.id === pid); if (!p) return null;
  return (<><TemplateButtons ids={["discovery"]} ctx={{ projectId: pid }} /><Btn small primary onClick={() => actions.openModal({ type: "proposal", presetCustomerId: p.customerId, presetProjectId: pid })}><FileText size={13} /> Create proposal</Btn></>);
}
function QuickClientModal({ onClose, onCreate }) {
  const [f, setF] = useState({ company: "", industry: "", projectName: "", contactName: "", email: "", phone: "" });
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const save = () => { if (!f.company.trim()) return; onCreate({ company: f.company.trim(), industry: f.industry.trim(), projectName: f.projectName.trim(), contactName: f.contactName.trim(), email: f.email.trim(), phone: f.phone.trim() }); };
  return (<Modal wide title="New client" onClose={onClose} onSave={save} saveLabel="Create & start discovery">
    <Field label="Company name"><input style={inputStyle} value={f.company} onChange={(e) => set("company", e.target.value)} placeholder="e.g. Bright Dental" /></Field>
    <Field label="Industry"><input style={inputStyle} value={f.industry} onChange={(e) => set("industry", e.target.value)} placeholder="e.g. Healthcare" /></Field>
    <div className="grid grid-cols-3 gap-3"><Field label="Contact name"><input style={inputStyle} value={f.contactName} onChange={(e) => set("contactName", e.target.value)} /></Field><Field label="Email"><input style={inputStyle} value={f.email} onChange={(e) => set("email", e.target.value)} /></Field><Field label="Mobile"><input style={inputStyle} value={f.phone} onChange={(e) => set("phone", e.target.value)} /></Field></div>
    <Field label="First project / engagement name"><input style={inputStyle} value={f.projectName} onChange={(e) => set("projectName", e.target.value)} placeholder="Defaults to ‘Company — Discovery’" /></Field>
    <div style={{ fontSize: 12, color: C.mut2 }}>Creates the client and a project at the Discovery stage, then opens its discovery notes. Contact details are saved once and reused for emails, WhatsApp, invoices and signing.</div>
  </Modal>);
}
function Discovery({ customers, projects, discovery, onAnswer, onMeta, onAddQuestion, onEditQuestion, onDeleteQuestion, onMoveQuestion, onApply, onAddClient }) {
  const [pid, setPid] = useState(projects[0]?.id || "");
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const createClient = (payload) => { const np = onAddClient(payload); if (np) { setPid(np); setResult(""); } setShowAdd(false); };
  if (projects.length === 0) return (<div><Topbar title="Discovery Notes" sub="Editable questions per client, plus signals that flow into the rest of the app." />
    <Card style={{ padding: 22 }}><div className="flex items-center justify-between"><span style={{ color: C.mut, fontSize: 13 }}>No clients yet — add your first to start a discovery.</span>
      <button onClick={() => setShowAdd(true)} className="flex items-center gap-1.5 rounded-lg px-4 py-2 font-semibold" style={{ background: GRAD, color: "#fff", fontSize: 13 }}><Plus size={15} /> New client</button></div></Card>
    {showAdd && <QuickClientModal onClose={() => setShowAdd(false)} onCreate={createClient} />}</div>);
  const disc = discovery[pid] || { a: {}, pain: 0, cost: "" };
  const questions = getQuestions(disc);
  const answered = Object.values(disc.a || {}).filter((v) => v && v.trim()).length;
  const apply = () => { const r = onApply(pid); const bits = []; if (r.opp) bits.push("1 AI opportunity"); if (r.tasks) bits.push(r.tasks + (r.tasks === 1 ? " task" : " tasks")); if (r.advanced) bits.push("advanced to Proposal"); bits.push("customer summary updated"); setResult("Populated: " + bits.join(" · ")); };
  return (<div><Topbar title="Discovery Notes" sub="Editable questions per client, plus signals that flow into the rest of the app." />
    <div className="flex items-center justify-between mb-4">
      <div className="flex items-center gap-2">
        <select value={pid} onChange={(e) => { setPid(e.target.value); setResult(""); }} style={{ ...inputStyle, width: "auto", padding: "8px 12px" }}>{projects.map((p) => <option key={p.id} value={p.id}>{custName(customers, p.customerId)} — {p.name}</option>)}</select>
        <button onClick={() => setShowAdd(true)} className="flex items-center gap-1.5 rounded-lg px-3 py-2" style={{ background: C.panel2, color: C.text, fontSize: 12.5, border: `1px solid ${C.line}` }}><Plus size={14} /> New client</button></div>
      <div className="flex items-center gap-3 flex-wrap"><span style={{ fontSize: 12, color: answered === questions.length ? C.green : C.mut }}>{answered}/{questions.length} answered</span>
        <DiscoveryActions pid={pid} projects={projects} />
        <button onClick={() => setEditing((v) => !v)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5" style={{ background: editing ? GRAD : C.panel2, color: editing ? "#fff" : C.text, fontSize: 12, border: editing ? "none" : `1px solid ${C.line}` }}><Pencil size={13} /> {editing ? "Done editing" : "Edit questions"}</button></div></div>

    <div className="grid grid-cols-2 gap-4 mb-4">
      <Card style={{ padding: 16 }}><div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>Pain score</div>
        <div className="flex items-center gap-1.5">{Array.from({ length: 10 }).map((_, i) => (<button key={i} onClick={() => onMeta(pid, "pain", i + 1)} style={{ width: 22, height: 22, borderRadius: 5, border: "none", cursor: "pointer", color: "#fff", fontSize: 11, background: i < (disc.pain || 0) ? (disc.pain >= 7 ? C.red : disc.pain >= 4 ? C.amber : C.green) : C.line }}>{i + 1}</button>))}</div>
        <div style={{ fontSize: 11, color: C.mut2, marginTop: 8 }}>How painful is this problem? Higher = prioritise the proposal.</div></Card>
      <Card style={{ padding: 16 }}><div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>Current cost of the problem</div>
        <textarea rows={2} value={disc.cost || ""} onChange={(e) => onMeta(pid, "cost", e.target.value)} placeholder="How much time or money is this costing today?" style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }} /></Card></div>

    <Card style={{ padding: 18, marginBottom: 20 }}>
      <div className="flex items-center justify-between mb-3"><div><div style={{ fontSize: 13.5, fontWeight: 600, color: C.text }}>Turn this discovery into the rest of the app</div>
        <div style={{ fontSize: 11.5, color: C.mut2, marginTop: 2 }}>Fill these in, then populate — it creates an AI opportunity, tasks and a customer summary, and moves the project to Proposal.</div></div>
        <button onClick={apply} className="flex items-center gap-2 rounded-lg px-4 py-2 font-semibold" style={{ background: GRAD, color: "#fff", fontSize: 13 }}><Sparkles size={15} /> Populate app</button></div>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <Field label="Budget / project value (£)"><input style={inputStyle} type="number" value={disc.budget || ""} onChange={(e) => onMeta(pid, "budget", e.target.value)} placeholder="e.g. 2000" /></Field>
        <Field label="Monthly potential (£)"><input style={inputStyle} type="number" value={disc.monthly || ""} onChange={(e) => onMeta(pid, "monthly", e.target.value)} placeholder="e.g. 250" /></Field></div>
      <Field label="Automation / AI opportunity spotted"><input style={inputStyle} value={disc.opp || ""} onChange={(e) => onMeta(pid, "opp", e.target.value)} placeholder="e.g. AI social content engine with scheduling" /></Field>
      <div className="mt-3"><Field label="Agreed next actions (one per line → becomes tasks)"><textarea rows={3} value={disc.actions || ""} onChange={(e) => onMeta(pid, "actions", e.target.value)} placeholder={"Send proposal by Friday\nCollect brand assets from client\nDraft content calendar"} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }} /></Field></div>
      {result && <div style={{ fontSize: 12.5, color: C.green, marginTop: 12 }}>{result}</div>}
    </Card>

    {editing && <button onClick={() => onAddQuestion(pid)} className="flex items-center gap-1.5 rounded-lg px-3 py-2 mb-3" style={{ background: C.panel2, color: C.text, fontSize: 12.5, border: `1px dashed ${C.line}` }}><Plus size={14} /> Add question</button>}
    <div className="flex flex-col gap-3">{questions.map((q, i) => (<Card key={q.id} style={{ padding: 16 }}>
      <div className="flex items-start gap-2 mb-2"><span style={{ fontSize: 12, color: C.cyan, fontWeight: 700, marginTop: 9 }}>{i + 1}</span>
        {editing ? (<div className="flex items-center gap-1.5 flex-1">
          <input value={q.q} onChange={(e) => onEditQuestion(pid, q.id, e.target.value)} placeholder="Question text…" style={{ ...inputStyle, fontWeight: 500 }} />
          <button onClick={() => onMoveQuestion(pid, q.id, -1)} disabled={i === 0} className="flex items-center justify-center rounded-lg" style={{ width: 32, height: 32, background: C.panel2, color: i === 0 ? C.mut2 : C.mut, border: `1px solid ${C.line}` }} title="Move up"><ArrowLeft size={14} style={{ transform: "rotate(90deg)" }} /></button>
          <button onClick={() => onMoveQuestion(pid, q.id, 1)} disabled={i === questions.length - 1} className="flex items-center justify-center rounded-lg" style={{ width: 32, height: 32, background: C.panel2, color: i === questions.length - 1 ? C.mut2 : C.mut, border: `1px solid ${C.line}` }} title="Move down"><ArrowLeft size={14} style={{ transform: "rotate(-90deg)" }} /></button>
          <button onClick={() => onDeleteQuestion(pid, q.id)} className="flex items-center justify-center rounded-lg" style={{ width: 32, height: 32, background: C.panel2, color: C.mut, border: `1px solid ${C.line}` }} title="Delete question"><Trash2 size={14} /></button>
        </div>) : (<span style={{ fontSize: 13.5, color: C.text, fontWeight: 500 }}>{q.q || "Untitled question"}</span>)}</div>
      <textarea value={(disc.a || {})[q.id] || ""} onChange={(e) => onAnswer(pid, q.id, e.target.value)} placeholder="Type the client's answer…" rows={2} style={{ ...inputStyle, resize: "vertical", lineHeight: 1.5 }} /></Card>))}
      {questions.length === 0 && <Card style={{ padding: 20 }}><span style={{ color: C.mut, fontSize: 13 }}>No questions — add one above.</span></Card>}</div>
    <div style={{ fontSize: 12, color: C.mut2, marginTop: 12 }}>Questions and answers are saved per client, automatically. Editing questions here only changes them for this project.</div>
    {showAdd && <QuickClientModal onClose={() => setShowAdd(false)} onCreate={createClient} />}</div>);
}

/* --------------------------- Proposals --------------------------- */
const PLAN_TYPES = [["", "Not set"], ["full", "Pay in full"], ["deposit", "Deposit + balance"], ["deposit_instalments", "Deposit + instalments"], ["instalments", "Instalments only"]];
function ProposalModal({ customers, projects, discovery, opportunities = [], proposal, presetCustomerId = "", presetProjectId = "", onClose, onSave }) {
  const firstCid = proposal?.customerId || presetCustomerId || projects.find((p) => p.id === presetProjectId)?.customerId || customers[0]?.id || "";
  const pickProject = (cid) => presetProjectId && projects.find((p) => p.id === presetProjectId)?.customerId === cid ? presetProjectId : (projects.filter((p) => p.customerId === cid && (p.lifecycle || "active") !== "archived").sort((a, b) => (discovery[b.id] ? 1 : 0) - (discovery[a.id] ? 1 : 0))[0]?.id || "");
  const suggest = (cid, pid) => { const p = projects.find((x) => x.id === pid); const d = (pid && discovery[pid]) || {}; const o = opportunities.find((x) => x.customerId === cid && !["declined", "delivered"].includes(x.status));
    return { title: p ? p.name.replace(/ — Discovery$/, "") : (o?.idea || ""), value: d.budget || o?.projectValue || p?.value || "", scope: d.opp || o?.idea || "", timeline: timelineText(p?.timeline), fromDiscovery: Boolean(d.budget || d.opp) }; };
  const [touched, setTouched] = useState(() => new Set(proposal ? ["title", "value", "scope", "timeline"] : []));
  const [f, setF] = useState(() => { const pid = proposal?.projectId ?? pickProject(firstCid); const sug = suggest(firstCid, pid);
    return { id: "q" + Date.now(), status: "draft", date: todayISO(), validUntil: "", deliverables: "", plan: { type: "", deposit: 50, depositMode: "pct", count: 3, frequency: "monthly", discoveryFee: "" }, ...sug, ...proposal, customerId: firstCid, projectId: pid, plan: { type: "", deposit: 50, depositMode: "pct", count: 3, frequency: "monthly", discoveryFee: "", ...(proposal?.plan || {}) } }; });
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setTouched((t) => new Set(t).add(k)); };
  const setPlan = (k, v) => setF((x) => ({ ...x, plan: { ...x.plan, [k]: v } }));
  const relink = (cid, pid) => setF((x) => { const sug = suggest(cid, pid); const n = { ...x, customerId: cid, projectId: pid, fromDiscovery: sug.fromDiscovery }; for (const k of ["title", "value", "scope", "timeline"]) if (!touched.has(k) && (k !== "timeline" || sug.timeline)) n[k] = sug[k]; return n; });
  const cps = projects.filter((p) => p.customerId === f.customerId);
  const save = () => { if (!f.title.trim() || !f.customerId) return; const { fromDiscovery, ...rest } = f; onSave({ ...rest, title: f.title.trim(), value: Number(f.value) || 0, plan: { ...f.plan, deposit: Number(f.plan.deposit) || 0, count: Number(f.plan.count) || 1, discoveryFee: Number(f.plan.discoveryFee) || 0 } }); onClose(); };
  const [aiBusy, setAiBusy] = useState(false); const [aiMsg, setAiMsg] = useState("");
  const aiDraft = async () => { setAiBusy(true); setAiMsg(""); try { const p = projects.find((x) => x.id === f.projectId); const d = p ? discovery[p.id] : null; const r = await draftProposal({ customer: customers.find((c) => c.id === f.customerId), project: p, disc: d, questions: getQuestions(d) }); const total = (r.items || []).reduce((a, i) => a + (Number(i.qty) || 1) * (Number(i.unit) || 0), 0);
    setF((x) => ({ ...x, title: x.title || r.title || "", scope: [r.problem, r.solution].filter(Boolean).join("\n\n") || x.scope, deliverables: (r.deliverables || []).join("\n") || x.deliverables, timeline: (r.timeline || []).join("\n") || x.timeline, value: x.value || (total ? Math.round(total) : x.value) })); setAiMsg("Drafted by AI — check the wording and value."); } catch (e) { setAiMsg(e.message); } finally { setAiBusy(false); } };
  const showDep = ["deposit", "deposit_instalments"].includes(f.plan.type), showInst = ["instalments", "deposit_instalments"].includes(f.plan.type);
  return (<Modal full title={proposal ? "Edit proposal" : "New proposal"} onClose={onClose} onSave={save} saveLabel={proposal ? "Save proposal" : "Create proposal"}>
    <div className="grid grid-cols-3 gap-3">
      <Field label="Customer"><select style={inputStyle} value={f.customerId} onChange={(e) => relink(e.target.value, pickProject(e.target.value))}>{customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}</select></Field>
      <Field label="Linked project / discovery" hint="When accepted, this project becomes the delivery project (no duplicate)."><select style={inputStyle} value={f.projectId} onChange={(e) => relink(f.customerId, e.target.value)}><option value="">None — create a project when accepted</option>{cps.map((p) => <option key={p.id} value={p.id}>{p.name}{discovery[p.id] ? " (has discovery)" : ""}</option>)}</select></Field>
      <Field label="Status"><select style={inputStyle} value={f.status} onChange={(e) => set("status", e.target.value)}>{PROPOSAL_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
      <div className="col-span-2"><Field label="Title"><input style={inputStyle} value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Social media growth — Phase 1" /></Field></div>
      <Field label="Value (£)"><input style={inputStyle} type="number" value={f.value} onChange={(e) => set("value", e.target.value)} /></Field>
      <Field label="Date"><input style={inputStyle} type="date" value={f.date} onChange={(e) => set("date", e.target.value)} /></Field>
      <Field label="Valid until (optional)"><input style={inputStyle} type="date" value={f.validUntil} onChange={(e) => set("validUntil", e.target.value)} /></Field>
    </div>
    <div className="flex items-center gap-3 flex-wrap" style={{ marginTop: -4 }}><AIButton busy={aiBusy} onClick={aiDraft}>Draft scope, deliverables & timeline with AI</AIButton>{f.fromDiscovery && !proposal && !aiMsg && <span style={{ fontSize: 11.5, color: C.green }}>Title, value and solution filled in from discovery — change anything you like.</span>}{aiMsg && <span style={{ fontSize: 11.5, color: /drafted/i.test(aiMsg) ? C.green : C.red }}>{aiMsg}</span>}</div>
    <div className="grid grid-cols-3 gap-3">
      <Field label="Our solution / scope"><textarea rows={4} style={{ ...inputStyle, resize: "vertical" }} value={f.scope} onChange={(e) => set("scope", e.target.value)} /></Field>
      <Field label="Deliverables (one per line)"><textarea rows={4} style={{ ...inputStyle, resize: "vertical" }} value={f.deliverables} onChange={(e) => set("deliverables", e.target.value)} /></Field>
      <Field label="Timeline (one per line)"><textarea rows={4} style={{ ...inputStyle, resize: "vertical" }} value={f.timeline} onChange={(e) => set("timeline", e.target.value)} placeholder={"Week 1: Discovery workshop\nWeeks 2–4: Build\nWeek 5: Launch"} /></Field>
    </div>
    <Card style={{ padding: 14, background: C.panel2 }}><div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 8 }}>Payment terms <span style={{ fontWeight: 400, color: C.mut2 }}>— becomes the project's payment plan when accepted</span></div>
      <div className="grid grid-cols-5 gap-3 kt-stack">
        <Field label="Plan"><select style={inputStyle} value={f.plan.type} onChange={(e) => setPlan("type", e.target.value)}>{PLAN_TYPES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {showDep && <Field label="Deposit %"><input style={inputStyle} type="number" value={f.plan.deposit} onChange={(e) => { setPlan("deposit", e.target.value); setPlan("depositMode", "pct"); }} /></Field>}
        {showInst && <Field label="Instalments"><input style={inputStyle} type="number" min={1} value={f.plan.count} onChange={(e) => setPlan("count", e.target.value)} /></Field>}
        {showInst && <Field label="How often"><select style={inputStyle} value={f.plan.frequency} onChange={(e) => setPlan("frequency", e.target.value)}>{FREQUENCIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
        {f.plan.type && <Field label="Discovery fee (£)"><input style={inputStyle} type="number" value={f.plan.discoveryFee} onChange={(e) => setPlan("discoveryFee", e.target.value)} /></Field>}
      </div></Card>
  </Modal>);
}

function ProposalDetail({ q, customers, projects, onStatus, onEdit }) {
  const { actions, pushToast } = useApp(); const om = actions.openModal;
  const customer = customers.find((c) => c.id === q.customerId);
  const [refresh, setRefresh] = useState(0); const [busy, setBusy] = useState(false); const [docs, setDocs] = useState([]); const [signed, setSigned] = useState(null);
  useEffect(() => { if (!supabase) return; supabase.from("documents").select("*").eq("proposal_id", q.id).order("created_at", { ascending: false }).then(({ data }) => setDocs(data || [])); supabase.from("sign_requests").select("signed_name,signed_at").eq("proposal_id", q.id).eq("status", "signed").not("signed_path", "is", null).limit(1).then(({ data }) => setSigned(data?.[0] || null)); }, [q.id, refresh]);
  const upload = async (e) => { const file = e.target.files?.[0]; e.target.value = ""; if (!file) return; setBusy(true); try { await uploadDocument({ blob: file, filename: file.name, type: "Proposal", customerId: q.customerId, projectId: q.projectId, proposalId: q.id }); pushToast(`${file.name} uploaded.`, "good"); setRefresh((r) => r + 1); } catch (x) { pushToast(x.message, "warn"); } finally { setBusy(false); } };
  const fileFor = (d) => async () => ({ blob: await fetchStoredFile(d.storage_path), filename: d.name });
  const sendDoc = (d) => om({ type: "send", customerId: q.customerId, subject: `Proposal: ${q.title}`, text: `${firstName(customer) ? `Hi ${firstName(customer)},` : "Hello,"}\n\nThank you for your time. Please find our proposal for ${q.title} attached.\n\nHappy to talk it through whenever suits you.\n\nKind regards,\nThe KAI-TEQ team`, getAttachment: fileFor(d), attachLabel: `Attach ${d.name}`, onSent: () => { if (q.status === "draft") onStatus(q.id, "sent"); } });
  const signDoc = (d) => { if (!/pdf$/i.test(d.mime_type || "") && !/\.pdf$/i.test(d.name)) { pushToast("Only PDFs can be signed. In Word: File → Save as → PDF, then upload the PDF.", "warn"); return; } om({ type: "sign", customerId: q.customerId, projectId: q.projectId, proposalId: q.id, title: q.title, getPdf: fileFor(d), onCreated: () => { if (q.status === "draft") onStatus(q.id, "sent"); } }); };
  return (<div className="mt-4 pt-4" style={{ borderTop: `1px solid ${C.line}` }}>
    {signed && q.status !== "accepted" && <div className="flex items-center justify-between gap-3 rounded-lg p-3 mb-3" style={{ background: "rgba(19,162,107,.08)" }}><span style={{ fontSize: 12.5, color: C.green }}><CheckCircle2 size={14} style={{ display: "inline", marginRight: 6 }} />Signed by {signed.signed_name} on {fmtDate(signed.signed_at)}.</span><Btn small primary onClick={() => onStatus(q.id, "accepted")}>Mark as accepted</Btn></div>}
    <div className="flex flex-wrap gap-2 mb-4">
      <label className="flex items-center gap-2 rounded-lg font-semibold cursor-pointer" style={{ padding: "6px 11px", background: GRAD, color: "#fff", fontSize: 12 }}><Upload size={13} /> {busy ? "Uploading…" : "Upload proposal document"}<input type="file" onChange={upload} style={{ display: "none" }} accept=".pdf,.doc,.docx,.ppt,.pptx,.key,.pages" /></label>
      <TemplateButtons ids={["proposal", "sow"]} ctx={{ proposalId: q.id, customerId: q.customerId, projectId: q.projectId }} />
      <Btn small onClick={onEdit}><Pencil size={13} /> Edit details</Btn>
      {q.projectId && <span style={{ fontSize: 11.5, color: C.mut2, alignSelf: "center" }}>Linked to {projName(projects, q.projectId)}</span>}
    </div>
    <div className="grid grid-cols-2 gap-4">
      <div><div style={{ fontSize: 12, fontWeight: 600, color: C.mut, marginBottom: 8 }}>PROPOSAL DOCUMENTS</div>
        <div className="flex flex-col gap-1.5">{docs.map((d) => <div key={d.id} className="flex items-center justify-between gap-2 rounded-lg px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.line}` }}><div className="flex items-center gap-2 min-w-0"><FileCheck2 size={15} style={{ color: C.cyan, flex: "none" }} /><div className="min-w-0"><div style={{ fontSize: 12.5, fontWeight: 600, color: C.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{d.name}</div><div style={{ fontSize: 10.8, color: C.mut2 }}>{d.document_type} · {fmtDate(d.created_at)}</div></div></div>
          <div className="flex items-center gap-2.5"><LinkBtn onClick={() => openStoredFile(d.storage_path)}><ExternalLink size={12} /> Open</LinkBtn><LinkBtn onClick={() => sendDoc(d)}><Send size={12} /> Send</LinkBtn>{d.document_type !== "Signed contract" && <LinkBtn onClick={() => signDoc(d)}><PenLine size={12} /> Sign</LinkBtn>}</div></div>)}
          {!docs.length && <div style={{ fontSize: 12.5, color: C.mut2 }}>Upload the proposal you sent (PDF or Word), or generate one on the letterhead with the Proposal button.</div>}</div></div>
      <div><div style={{ fontSize: 12, fontWeight: 600, color: C.mut, marginBottom: 8 }}>SIGNATURES</div><SignaturesPanel proposalId={q.id} compact onSigned={() => setRefresh((r) => r + 1)} /></div>
    </div>
  </div>);
}

function Proposals({ customers, projects, proposals, onSave, onStatus, onDelete, onNew }) {
  const [openId, setOpenId] = useState(null); const [edit, setEdit] = useState(null);
  const D = useApp();
  const sumBy = (keys) => proposals.filter((q) => keys.includes(q.status)).reduce((a, q) => a + (q.value || 0), 0);
  const decided = proposals.filter((q) => ["accepted", "rejected"].includes(q.status)); const winRate = decided.length ? Math.round(decided.filter((q) => q.status === "accepted").length / decided.length * 100) : 0;
  const stats = [
    { label: "Out for decision", value: gbp(sumBy(["draft", "sent"])), accent: C.cyan },
    { label: "Won", value: gbp(sumBy(["accepted"])), accent: C.green },
    { label: "Win rate", value: decided.length ? `${winRate}%` : "—", accent: C.amber },
    { label: "Total proposals", value: proposals.length, accent: C.purple },
  ];
  return (<div><Topbar title="Proposals" sub="Track every quote from draft to signed, with the documents you sent." action={<Btn primary onClick={onNew}><Plus size={15} /> New proposal</Btn>} />
    <div className="grid grid-cols-4 gap-4 mb-5">{stats.map((s) => <Stat key={s.label} {...s} />)}</div>
    <div className="flex flex-col gap-2">{proposals.map((q) => { const st = PROPOSAL_STATUS.find((s) => s.key === q.status) || PROPOSAL_STATUS[0]; const open = openId === q.id;
      return (<Card key={q.id} style={{ padding: 16 }}><div className="flex items-center justify-between gap-3 flex-wrap">
        <button onClick={() => setOpenId(open ? null : q.id)} className="text-left flex items-center gap-2"><ChevronRight size={15} style={{ color: C.mut2, transform: open ? "rotate(90deg)" : "none", transition: "transform .15s" }} /><div><div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{q.title}</div><div style={{ fontSize: 12, color: C.mut, marginTop: 2 }}>{custName(customers, q.customerId)} · {fmtDate(q.date)}{q.validUntil ? ` · valid until ${fmtDate(q.validUntil)}` : ""}{q.plan?.type ? ` · ${PLAN_TYPES.find((p) => p[0] === q.plan.type)?.[1]}` : ""}</div></div></button>
        <div className="flex items-center gap-4"><span style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{gbp(q.value)}</span>
          <select value={q.status} onChange={(e) => onStatus(q.id, e.target.value)} style={{ background: C.panel2, color: st.color, border: `1px solid ${st.color}44`, borderRadius: 6, fontSize: 12, padding: "5px 8px", outline: "none" }}>{PROPOSAL_STATUS.map((s) => <option key={s.key} value={s.key} style={{ color: C.text, background: C.panel2 }}>{s.label}</option>)}</select>
          <button onClick={() => onDelete(q.id)} style={{ color: C.mut2 }}><Trash2 size={15} /></button></div></div>
        {open && <ProposalDetail q={q} customers={customers} projects={projects} onStatus={onStatus} onEdit={() => setEdit(q)} />}</Card>); })}
      {proposals.length === 0 && <Card style={{ padding: 20 }}><span style={{ color: C.mut, fontSize: 13 }}>No proposals yet. Tip: from a discovery, use “Create proposal” and it fills itself in.</span></Card>}</div>
    {edit && <ProposalModal customers={customers} projects={projects} discovery={D.discovery} opportunities={D.opportunities} proposal={edit} onClose={() => setEdit(null)} onSave={onSave} />}</div>);
}

/* --------------------------- AI Opportunities --------------------------- */
function oppScore(o) { return (o.value || 0) * 2 - (o.effort || 0) - (o.risk || 0); }
function oppPriority(o) { const s = oppScore(o); return s >= 4 ? { label: "High priority", color: C.green } : s >= 0 ? { label: "Medium", color: C.amber } : { label: "Low", color: C.mut }; }
function PriorityPill({ o }) { const p = oppPriority(o); return (<span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5" style={{ fontSize: 11, color: p.color, background: `${p.color}1f` }}><TrendingUp size={12} /> {p.label}</span>); }
function Meter({ label, n, color }) { return (<div className="flex items-center gap-2"><span style={{ fontSize: 11, color: C.mut, width: 46 }}>{label}</span><div className="flex gap-1">{[1, 2, 3, 4, 5].map((i) => (<div key={i} style={{ width: 13, height: 5, borderRadius: 2, background: i <= n ? color : C.line }} />))}</div></div>); }
function OppModal({ customers, onClose, onCreate }) {
  const [f, setF] = useState({ customerId: customers[0]?.id || "", idea: "", value: 3, effort: 3, risk: 3, status: "idea", estValue: "", projectValue: "", monthly: "" });
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const save = () => { if (!f.idea.trim()) return; onCreate({ id: "o" + Date.now(), ...f, idea: f.idea.trim(), value: Number(f.value), effort: Number(f.effort), risk: Number(f.risk), projectValue: Number(f.projectValue) || 0, monthly: Number(f.monthly) || 0 }); onClose(); };
  const sel = (k) => (<select style={inputStyle} value={f[k]} onChange={(e) => set(k, e.target.value)}>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}</select>);
  return (<Modal wide title="New AI opportunity" onClose={onClose} onSave={save} saveLabel="Add opportunity">
    <div className="grid grid-cols-2 gap-3">
      <Field label="Customer"><select style={inputStyle} value={f.customerId} onChange={(e) => set("customerId", e.target.value)}>{customers.map((c) => <option key={c.id} value={c.id}>{c.company}</option>)}</select></Field>
      <Field label="Status"><select style={inputStyle} value={f.status} onChange={(e) => set("status", e.target.value)}>{OPP_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field></div>
    <Field label="Automation / AI idea"><input style={inputStyle} value={f.idea} onChange={(e) => set("idea", e.target.value)} placeholder="e.g. AI social content engine" /></Field>
    <Field label="Estimated impact"><input style={inputStyle} value={f.estValue} onChange={(e) => set("estValue", e.target.value)} placeholder="e.g. ~10 hrs/week saved" /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Project value (£)"><input style={inputStyle} type="number" value={f.projectValue} onChange={(e) => set("projectValue", e.target.value)} /></Field>
      <Field label="Monthly value (£)"><input style={inputStyle} type="number" value={f.monthly} onChange={(e) => set("monthly", e.target.value)} /></Field></div>
    <div style={{ fontSize: 12, color: C.cyan, fontWeight: 600 }}>AI score</div>
    <div className="grid grid-cols-3 gap-3"><Field label="Business impact (1–5)">{sel("value")}</Field><Field label="Effort (1–5)">{sel("effort")}</Field><Field label="Risk (1–5)">{sel("risk")}</Field></div>
  </Modal>);
}
function AIOpportunities({ customers, opportunities, onNew, onStatus, onDelete }) {
  const [show, setShow] = useState(false);
  const sorted = [...opportunities].sort((a, b) => oppScore(b) - oppScore(a));
  return (<div><Topbar title="AI Opportunities" sub="Automation ideas per client, scored by impact, effort and risk." action={<Btn primary onClick={() => setShow(true)}><Plus size={15} /> New opportunity</Btn>} />
    <div className="grid grid-cols-2 gap-4">{sorted.map((o) => { const st = OPP_STATUS.find((s) => s.key === o.status) || OPP_STATUS[0];
      return (<Card key={o.id} style={{ padding: 18 }}>
        <div className="flex items-start justify-between mb-2"><div className="flex items-center gap-2"><Lightbulb size={16} style={{ color: C.amber }} /><span style={{ fontSize: 12, color: C.mut }}>{custName(customers, o.customerId)}</span></div>
          <div className="flex items-center gap-2"><PriorityPill o={o} /><button onClick={() => onDelete(o.id)} style={{ color: C.mut2 }}><Trash2 size={14} /></button></div></div>
        <div style={{ fontSize: 14, color: C.text, fontWeight: 500, marginBottom: 6 }}>{o.idea}</div>
        {o.estValue && <div style={{ fontSize: 12, color: C.green, marginBottom: 8 }}>{o.estValue}</div>}
        {(o.projectValue || o.monthly) ? <div className="flex items-center gap-2 mb-3" style={{ fontSize: 12, color: C.mut2 }}>{o.projectValue ? <span>{gbp(o.projectValue)} project</span> : null}{o.monthly ? <span>· {gbp(o.monthly)}/mo</span> : null}</div> : <div style={{ marginBottom: 10 }} />}
        <div className="flex flex-col gap-1.5 mb-3"><Meter label="Impact" n={o.value} color={C.green} /><Meter label="Effort" n={o.effort} color={C.cyan} /><Meter label="Risk" n={o.risk} color={C.orange} /></div>
        <select value={o.status} onChange={(e) => onStatus(o.id, e.target.value)} style={{ background: C.panel2, color: st.color, border: `1px solid ${st.color}44`, borderRadius: 6, fontSize: 12, padding: "5px 8px", outline: "none" }}>{OPP_STATUS.map((s) => <option key={s.key} value={s.key} style={{ color: C.text, background: C.panel2 }}>{s.label}</option>)}</select></Card>); })}
      {opportunities.length === 0 && <Card style={{ padding: 20 }}><span style={{ color: C.mut, fontSize: 13 }}>No opportunities yet.</span></Card>}</div>
    {show && <OppModal customers={customers} onClose={() => setShow(false)} onCreate={onNew} />}</div>);
}


/* --------------------------- V9 Business Pipeline --------------------------- */
function BusinessPipeline({ customers, projects, proposals, opportunities, tasks, setView }) {
  const { leads = [], subscriptions = [] } = useApp();
  const openLeads = leads.filter(l=>!["converted","lost"].includes(l.status)).length;
  const liveSubs = subscriptions.filter(x=>x.status==="active").length;
  /* prospects live on the Leads page; the pipeline follows customers from discovery to support */
  const stages=[
    {k:"discovery",label:"Discovery",count:customers.filter(c=>["Lead","Discovery"].includes(c.status)).length,desc:"New customers: problem, value and success criteria",color:C.cyan},
    {k:"proposals",label:"Proposal",count:proposals.filter(q=>["draft","sent"].includes(q.status)).length,desc:"Scope, price and decision",color:C.blue},
    {k:"projects",label:"Project",count:projects.filter(p=>!["maintenance","archived"].includes(p.lifecycle)).length,desc:"Won work becomes delivery",color:C.green},
    {k:"tasks",label:"Delivery",count:tasks.filter(t=>t.projectId&&t.projectId!=="internal"&&t.col!=="done").length,desc:"Open tasks, milestones and meetings",color:C.amber},
    {k:"projects",label:"Support",count:projects.filter(p=>p.lifecycle==="maintenance").length+liveSubs,desc:"Retainers, maintenance and customers on our products",color:C.orange},
  ];
  return <div><Topbar title="Customer Pipeline" sub="Discovery → Proposal → Project → Delivery → Support. Prospects are worked on the Leads page and join here when they become customers."/>
    <Card className="cursor-pointer" style={{padding:14,marginBottom:14,background:C.goldSoft,border:`1px solid ${C.goldDeep}55`}}><div onClick={()=>setView("leads")} className="flex items-center justify-between gap-3 flex-wrap"><div className="flex items-center gap-3"><Target size={18} style={{color:"#B88A00"}}/><div><div style={{fontSize:13.5,fontWeight:650,color:C.text}}>{openLeads} open lead{openLeads===1?"":"s"} in Leads</div><div style={{fontSize:11.5,color:C.mut}}>When a lead says yes, use “Convert” and they appear here under Discovery (or Support for product customers).</div></div></div><span style={{fontSize:12.5,fontWeight:600,color:C.navy}}>Open Leads →</span></div></Card>
    <div className="grid grid-cols-5 gap-3 mb-6">{stages.map((x,i)=><Card key={i} className="cursor-pointer" style={{padding:16,minHeight:170}}><div onClick={()=>setView(x.k)}><div style={{fontSize:10,color:x.color,fontWeight:700,letterSpacing:".08em"}}>0{i+1}</div><div style={{fontSize:15,color:C.text,fontWeight:650,marginTop:12}}>{x.label}</div><div style={{fontSize:30,color:C.text,fontWeight:700,marginTop:8}}>{x.count}</div><div style={{fontSize:11,color:C.mut,lineHeight:1.45,marginTop:8}}>{x.desc}</div><div style={{height:3,borderRadius:3,background:x.color,marginTop:14}}/></div></Card>)}</div>
    <Card style={{padding:18}}><div className="flex items-start justify-between"><div><div style={{fontSize:13.5,fontWeight:650,color:C.text}}>How customers move along</div><div style={{fontSize:12,color:C.mut,marginTop:6,lineHeight:1.65,maxWidth:850}}>Converting a lead creates the customer and a discovery project. Applying discovery moves them towards Proposal; AI / automation ideas found in discovery are kept on the Discovery page (AI opportunities tab) to feed the proposal. Sending and accepting a proposal updates the customer; accepted work becomes a delivery project with its payment plan. Maintenance projects and product subscriptions count as Support.</div></div><Chip label="Connected" color={C.green}/></div></Card>
  </div>;
}

/* --------------------------- V9 Shared Documents --------------------------- */
const DOC_TYPES = ["Proposal","Contract","Signed contract","Invoice","Receipt","Payment schedule","Meeting notes","Meeting agenda","Discovery","Delivery evidence","Template","Other"];
function DocumentsV9(props) {
  const [tab,setTab]=useState("files");
  return <div><Topbar title="Documents" sub="Files sorted into folders: internal, by customer and project, and by product. Plus letterhead templates and e-signatures."/>
    <Tabs value={tab} onChange={setTab} tabs={[["files","Files"],["templates","Templates"],["signatures","Signatures"]]}/>
    {tab==="files"&&<DocumentFiles {...props}/>}
    {tab==="templates"&&<><div style={{fontSize:12.5,color:C.mut,marginBottom:12}}>Every template fills itself in from the app (customer, project, payments, meetings…) and prints on the KAI-TEQ letterhead. The same templates also appear on the relevant pages.</div><TemplatesGallery/><div style={{fontSize:11.5,color:C.mut2,marginTop:12}}>Have your own Word templates? Upload them under Files with the type “Template” so the team can find them.</div></>}
    {tab==="signatures"&&<Card style={{padding:18}}><SectionTitle action={<Btn small primary onClick={()=>props.onSign&&props.onSign()}><PenLine size={13}/> Send a PDF for signature</Btn>}>Documents sent for signature</SectionTitle><SignaturesPanel customers={props.customers}/></Card>}
  </div>;
}
/* --------------------------- Google Calendar connection --------------------------- */
function OutlookConnectPanel({ meetings, onImport, onUpdate }) {
  const [account,setAccount]=useState(googleAccount());
  const [busy,setBusy]=useState(false); const [msg,setMsg]=useState("");
  const [calendars,setCalendars]=useState([]); const [calendarId,setCalendarId]=useState("");
  const loadCalendars=async()=>{try{const rows=await listCalendars();setCalendars(rows);if(!calendarId){const d=rows.find(c=>c.isDefaultCalendar)||rows[0];if(d)setCalendarId(d.id)}}catch(e){setMsg(e.message||String(e))}};
  useEffect(()=>{if(!googleConfigured)return;restoreGoogleSession().then(a=>{if(a){setAccount(a);loadCalendars()}else setMsg(googleError())}).catch(()=>{})},[]);
  const connect=async()=>{setBusy(true);setMsg("");try{const a=await googleConnect();setAccount(a);await loadCalendars();setMsg("Google connected.")}catch(e){setMsg(e.message||String(e))}finally{setBusy(false)}};
  const imp=async()=>{setBusy(true);setMsg("");try{const rows=await importCalendarEvents({calendarId});let n=0;for(const x of rows){if(!meetings.some(m=>m.outlookEventId===x.outlookEventId)){onImport({...x,calProvider:"google"});n++}}setMsg(`${n} Google Calendar event${n===1?"":"s"} imported.`)}catch(e){setMsg(e.message||String(e))}finally{setBusy(false)}};
  const push=async()=>{const pending=meetings.filter(m=>m.start&&!m.outlookEventId&&new Date(m.start).getTime()>Date.now());if(!pending.length)return setMsg("No upcoming meetings that aren't in Google Calendar yet.");if(!window.confirm(`Add ${pending.length} upcoming meeting${pending.length===1?"":"s"} to your Google Calendar? Attendees will get invites.`))return;setBusy(true);setMsg("");let n=0;try{for(const m of pending){const ev=await createCalendarEvent(m);onUpdate(m.id,{calProvider:"google",outlookEventId:ev.id,outlookWebLink:ev.webLink||"",outlookSource:"me",teamsOrganiser:account?.username||"",teamsJoinUrl:ev.onlineMeeting?.joinUrl||m.teamsJoinUrl||""});n++}setMsg(`${n} meeting${n===1?"":"s"} added to Google Calendar.`)}catch(e){setMsg(e.message||String(e))}finally{setBusy(false)}};
  if(!googleConfigured) return null;
  return <Card style={{padding:14,marginBottom:16,background:C.panel2}}><div className="flex items-start justify-between gap-4 flex-wrap"><div style={{minWidth:0,flex:1}}>
    <div className="flex items-center gap-2"><GoogleMark/><div style={{fontSize:12.5,fontWeight:600,color:C.text}}>Google Calendar</div>{account?<span style={{fontSize:10.5,fontWeight:700,color:C.green,border:`1px solid ${C.green}`,borderRadius:999,padding:"2px 8px"}}>Connected</span>:<Chip label="Not connected" color={C.amber}/>}</div>
    <div style={{fontSize:11.5,color:C.mut,marginTop:4,marginLeft:24}}>{account?`Connected as ${account.username}. New meetings get a Google Meet link and invites automatically.`:"Google Workspace isn't connected yet."}</div>
    {account&&calendars.length>1&&<div className="mt-3" style={{maxWidth:360}}><Field label="Import from calendar"><select style={inputStyle} value={calendarId} onChange={e=>setCalendarId(e.target.value)}>{calendars.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>}
    {msg&&<div style={{fontSize:11,color:/error|fail|refused|isn't|not|google \d/i.test(msg)?C.red:C.cyan,marginTop:6}}>{msg}</div>}</div>
    <div className="flex gap-2 flex-wrap justify-end">{!account?<Btn onClick={connect}><Cloud size={14}/> {busy?"Checking…":"Check connection"}</Btn>:<><Btn onClick={imp}><RefreshCw size={14}/> {busy?"Working…":"Import from Google Calendar"}</Btn><Btn onClick={push}><Upload size={14}/> Add upcoming to Google Calendar</Btn></>}</div></div></Card>;
}
function GoogleMark({ size = 16 }) { return (<svg width={size} height={size} viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>); }

/* --------------------------- V9 Manager Agent --------------------------- */
function ManagerAgent({ customers, projects, tasks, meetings, proposals, opportunities, expenses, setView }) {
  const today=new Date();today.setHours(0,0,0,0); const overdue=tasks.filter(t=>t.col!=="done"&&t.due&&new Date(t.due)<today); const atRisk=customers.filter(c=>c.health==="risk"); const outstanding=projects.reduce((a,p)=>a+Math.max(0,(Number(p.value)||0)-(Number(p.paid)||0)),0); const sent=proposals.filter(p=>p.status==="sent"); const highOpp=opportunities.filter(o=>oppPriority(o).label==="High priority"&&!["declined","delivered"].includes(o.status)); const profit=projects.reduce((a,p)=>a+(Number(p.revenueRecognised)||0),0)-expenses.reduce((a,e)=>a+(Number(e.amount)||0),0); const soon=meetings.filter(m=>m.start&&new Date(m.start).getTime()>=Date.now()&&new Date(m.start).getTime()<=Date.now()+7*86400000);
  const alerts=[
    {n:overdue.length,title:"Overdue tasks",body:overdue.length?`${overdue.length} task${overdue.length===1?" is":"s are"} overdue and should be reviewed.`:"No overdue work detected.",view:"tasks",color:overdue.length?C.red:C.green},
    {n:sent.length,title:"Proposal follow-ups",body:sent.length?`${sent.length} sent proposal${sent.length===1?" is":"s are"} awaiting a decision.`:"No proposals currently waiting for a decision.",view:"proposals",color:sent.length?C.amber:C.green},
    {n:atRisk.length,title:"Customer health",body:atRisk.length?`${atRisk.length} customer${atRisk.length===1?" needs":"s need"} attention.`:"No customers marked at risk.",view:"customers",color:atRisk.length?C.red:C.green},
    {n:highOpp.length,title:"High-value opportunities",body:highOpp.length?`${highOpp.length} high-priority opportunity${highOpp.length===1?" is":"ies are"} ready for review.`:"No unworked high-priority opportunities.",view:"ai",color:highOpp.length?C.purple:C.green},
  ];
  const D = useApp();
  return <div><Topbar title="KAI-TEQ Manager Agent" sub="A live management layer monitoring customers, work, finances, follow-ups and opportunities."/>
    <AIBriefing D={D}/>
    <div className="grid grid-cols-4 gap-3 mb-5"><Stat label="Operating profit" value={gbp(profit)} accent={profit>=0?C.green:C.red}/><Stat label="Outstanding" value={gbp(outstanding)} accent={C.orange}/><Stat label="Meetings next 7 days" value={soon.length} accent={C.cyan}/><Stat label="Actions needing attention" value={overdue.length+sent.length+atRisk.length} accent={C.purple}/></div>
    <div className="grid grid-cols-2 gap-4 mb-5">{alerts.map(a=><Card key={a.title} className="cursor-pointer" style={{padding:16}}><div onClick={()=>setView(a.view)} className="flex items-start justify-between"><div><div style={{fontSize:13.5,fontWeight:650,color:C.text}}>{a.title}</div><div style={{fontSize:12,color:C.mut,lineHeight:1.55,marginTop:5}}>{a.body}</div></div><div style={{width:32,height:32,borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",background:`${a.color}18`,color:a.color,fontWeight:700}}>{a.n}</div></div></Card>)}</div>
    <Card style={{padding:18}}><div className="flex items-start gap-3"><Bot size={22} style={{color:C.cyan}}/><div><div style={{fontSize:13.5,fontWeight:650,color:C.text}}>Manager Agent architecture</div><div style={{fontSize:12,color:C.mut,lineHeight:1.65,marginTop:6}}>The alerts above are worked out directly from your data, so they are always exact. The AI briefing uses Claude through a secure server function (the API key never reaches the browser) to turn the same facts into a short plan for the day. It only drafts; nothing is changed or sent without you.</div></div></div></Card>
  </div>;
}

/* --------------------------- V9 Roles & Security --------------------------- */
function BackupsPanel({ role, getWorkspace, onRestored }) {
  const canManage = role === "owner" || role === "admin";
  const [list, setList] = useState([]); const [busy, setBusy] = useState(""); const [msg, setMsg] = useState("");
  const fileRef = useRef(null);
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const refresh = () => { if (!supabase || !canManage) return; supabase.from("workspace_backups").select("id,workspace_id,backed_up_at").order("backed_up_at", { ascending: false }).limit(25).then(({ data, error }) => { if (error) setMsg(error.message); else setList(data || []); }); };
  useEffect(refresh, [role]);
  const exportNow = () => downloadJSON(`kai-teq-workspace-${stamp()}.json`, { app: "KAI-TEQ Operating System", version: 10, exportedAt: new Date().toISOString(), ...getWorkspace() });
  const backupNow = async () => { setBusy("backup"); setMsg(""); const { error } = await supabase.rpc("kt_take_snapshot", { p_reason: "manual" }); setBusy(""); if (error) setMsg(error.message); else { setMsg("Backup saved."); refresh(); } };
  const restore = async (data, label) => {
    if (!window.confirm(`Restore the whole workspace from ${label}?\n\nEverything will be replaced with that version. A safety backup of the current state is taken first, so this can be undone.`)) return;
    setBusy("restore"); setMsg("");
    const { error } = await supabase.rpc("kt_restore", { p_data: data });
    setBusy(""); if (error) { setMsg(error.message); return; }
    setMsg("Restored."); refresh(); onRestored && onRestored();
  };
  const restoreSnapshot = async (b) => { const { data, error } = await supabase.from("workspace_backups").select("data").eq("id", b.id).single(); if (error) return setMsg(error.message); restore(data.data, `the backup from ${new Date(b.backed_up_at).toLocaleString("en-GB")}`); };
  const downloadSnapshot = async (b) => { const { data, error } = await supabase.from("workspace_backups").select("data").eq("id", b.id).single(); if (error) return setMsg(error.message); downloadJSON(`kai-teq-backup-${b.id}.json`, data.data); };
  const restoreFile = (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const r = new FileReader(); r.onload = () => { try { const d = JSON.parse(r.result); restore(d, `the file "${f.name}"`); } catch { setMsg("That file is not a KAI-TEQ export."); } }; r.readAsText(f); };
  const kind = (w) => w.startsWith("records:nightly") ? "Nightly" : w.startsWith("records:weekly-offsite") ? "Weekly (emailed off-site)" : w.startsWith("records:before-restore") ? "Before restore" : w.startsWith("records:") ? "Manual" : w.startsWith("pre-v10") ? "Before V10 upgrade" : "Old format";
  return (<Card style={{ padding: 16, marginBottom: 18 }}>
    <div className="flex items-center justify-between flex-wrap gap-3"><div><div style={{ fontSize: 13, fontWeight: 650, color: C.text }}>Backups</div><div style={{ fontSize: 12, color: C.mut, marginTop: 4 }}>Automatic: a backup every night at 02:15, plus a weekly copy emailed to you on Sundays (kept off-site). You can also download a copy any time.</div><WeeklyBackupStatus /></div>
      <div className="flex gap-2 flex-wrap"><Btn onClick={exportNow}><Download size={15} /> Download workspace</Btn>{canManage && <Btn primary onClick={backupNow}>{busy === "backup" ? "Backing up…" : <><ShieldCheck size={15} /> Back up now</>}</Btn>}{canManage && <><Btn onClick={() => fileRef.current?.click()}><Upload size={15} /> Restore from file</Btn><input ref={fileRef} type="file" accept="application/json,.json" onChange={restoreFile} style={{ display: "none" }} /></>}</div></div>
    {msg && <div style={{ fontSize: 12, color: C.mut, marginTop: 10 }}>{busy === "restore" ? "Restoring…" : msg}</div>}
    {canManage && <div style={{ marginTop: 12, borderTop: `1px solid ${C.line}` }}>{list.map((b) => <div key={b.id} className="flex items-center justify-between" style={{ padding: "9px 2px", borderBottom: `1px solid ${C.line}`, fontSize: 12.5 }}><span style={{ color: C.text }}>{new Date(b.backed_up_at).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} <span style={{ color: C.mut2, marginLeft: 8 }}>{kind(b.workspace_id)}</span></span><span className="flex gap-3"><button onClick={() => downloadSnapshot(b)} style={{ color: C.cyan, fontSize: 12 }}>Download</button>{(b.workspace_id.startsWith("records:") || b.workspace_id.startsWith("pre-v10") || b.workspace_id === "main") && <button onClick={() => restoreSnapshot(b)} style={{ color: C.orange, fontSize: 12 }}>Restore</button>}</span></div>)}{!list.length && <div style={{ fontSize: 12, color: C.mut2, padding: "10px 2px" }}>No backups yet. Click "Back up now" to take the first one.</div>}</div>}
  </Card>);
}
function WeeklyBackupStatus() {
  const [r, setR] = useState(undefined);
  useEffect(() => { if (!supabase) return; supabase.from("automation_runs").select("*").eq("job", "weekly-backup").maybeSingle().then(({ data, error }) => setR(error ? null : data)); }, []);
  if (r === undefined) return null;
  return <div style={{ fontSize: 11.5, marginTop: 4, color: r?.last_ok ? C.green : C.amber }}>{r ? (r.last_ok ? `Last weekly email: ${new Date(r.last_run).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : `Weekly email failed: ${r.detail}`) : "Weekly emailed backup: not run yet (needs the kt-notify function — see SETUP-V11.md)."}</div>;
}
function TeamSecurity({ role, email, getWorkspace, onRestored, company, onSaveCompany, security }) {
  const [members,setMembers]=useState([]);const [err,setErr]=useState("");
  useEffect(()=>{if(!supabase)return;supabase.from("workspace_members").select("user_id,email,display_name,role,active,created_at").order("created_at").then(({data,error})=>{if(error)setErr(error.message);else setMembers(data||[])})},[]);
  return <div><Topbar title="Team & Security" sub="Production access, roles and workspace security."/><div className="grid grid-cols-4 gap-3 mb-5"><Stat label="Your role" value={role.toUpperCase()} accent={C.cyan}/><Stat label="Active members" value={members.filter(m=>m.active).length} accent={C.green}/><Stat label="Authentication" value="Supabase" accent={C.purple}/><Stat label="Production domain" value={typeof window!=="undefined"&&window.location.hostname==="app.kai-teq.com"?"LIVE":"VERIFY"} accent={typeof window!=="undefined"&&window.location.hostname==="app.kai-teq.com"?C.green:C.amber}/></div>
    <Card className="kt-hscroll" style={{padding:0,overflow:"hidden",marginBottom:18}}>{members.map(m=><div key={m.user_id} className="grid items-center kt-row" style={{gridTemplateColumns:"1.3fr 1.7fr .7fr .6fr",padding:"13px 16px",borderBottom:`1px solid ${C.line}`,fontSize:12.5}}><span style={{color:C.text}}>{m.display_name||"KAI-TEQ member"}</span><span style={{color:C.mut}}>{m.email}</span><Chip label={m.role} color={m.role==="owner"?C.purple:m.role==="admin"?C.cyan:C.green}/><span style={{color:m.active?C.green:C.red}}>{m.active?"Active":"Disabled"}</span></div>)}{!members.length&&<div style={{padding:16,color:C.mut,fontSize:12}}>{err||"Run the V9 Supabase migration to activate role records."}</div>}</Card>
    {security && <SecurityCard {...security} canEdit={role==="owner"||role==="admin"} />}
    <AIUsageCard />
    {security && <PersonalSignatureCard company={company} user={security.user} onSave={onSaveCompany} />}
    <PeopleCard company={company} onSave={onSaveCompany} canEdit={role==="owner"||role==="admin"} />
    <CompanySettingsCard company={company} onSave={onSaveCompany} canEdit={role==="owner"||role==="admin"} />
    <BackupsPanel role={role} getWorkspace={getWorkspace} onRestored={onRestored} />
    <Card style={{padding:16}}><div style={{fontSize:13,fontWeight:650,color:C.text}}>Security model</div><div style={{fontSize:12,color:C.mut,lineHeight:1.65,marginTop:6}}>Owner and Admin can manage shared documents and administration. Members can use the operational workspace. Supabase Row Level Security restricts every record, document and file to active KAI-TEQ members. Each record is saved on its own with a version number, so simultaneous edits are caught instead of overwritten. Google service-account keys, AI keys and other secrets must never be placed in frontend environment variables.</div><div style={{fontSize:11,color:C.mut2,marginTop:8}}>Signed in: {email||"—"}</div></Card>
  </div>;
}

/* --------------------------- Documents --------------------------- */
function Documents({ customers }) {
  const kb = ["Best practices", "Prompt library", "Lessons learned", "Case studies"];
  return (<div><Topbar title="Documents" sub="Client files, internal templates, and a future AI knowledge base." action={<Btn primary><Upload size={15} /> Upload</Btn>} />
    <h2 style={{ fontSize: 13, fontWeight: 600, color: C.mut, marginBottom: 10, letterSpacing: "0.04em" }}>CLIENT DOCUMENTS</h2>
    <div className="grid grid-cols-2 gap-4 mb-7">{customers.map((c) => (<Card key={c.id} style={{ padding: 16 }}>
      <div className="flex items-center gap-2 mb-3"><div className="flex items-center justify-center rounded-lg" style={{ width: 30, height: 30, background: GRAD, color: "#fff", fontWeight: 700, fontSize: 13 }}>{c.company.slice(0, 1)}</div><span style={{ fontSize: 13.5, fontWeight: 600, color: C.text }}>{c.company}</span></div>
      <div className="flex flex-col gap-2">{(clientDocs[c.id] || []).map((d) => (<div key={d} className="flex items-center gap-2 rounded-lg px-3 py-2" style={{ background: C.panel2, border: `1px solid ${C.line}` }}><Paperclip size={13} style={{ color: C.purple }} /><span style={{ fontSize: 12.5, color: C.text }}>{d}</span></div>))}
        {(clientDocs[c.id] || []).length === 0 && <span style={{ fontSize: 12, color: C.mut2 }}>No documents yet.</span>}</div></Card>))}</div>
    <h2 style={{ fontSize: 13, fontWeight: 600, color: C.mut, marginBottom: 10, letterSpacing: "0.04em" }}>INTERNAL</h2>
    <div className="grid grid-cols-3 gap-3 mb-7">{seedDocs.map((d) => (<Card key={d.id} style={{ padding: 14 }}><div className="flex items-center gap-3"><div className="flex items-center justify-center rounded-lg" style={{ width: 36, height: 36, background: C.panel2 }}><FileText size={17} style={{ color: C.cyan }} /></div><span style={{ fontSize: 13, color: C.text }}>{d.name}</span></div></Card>))}</div>
    <h2 style={{ fontSize: 13, fontWeight: 600, color: C.mut, marginBottom: 10, letterSpacing: "0.04em" }}>AI KNOWLEDGE BASE · COMING SOON</h2>
    <div className="grid grid-cols-4 gap-3">{kb.map((k) => (<Card key={k} style={{ padding: 16, opacity: 0.55 }}><div className="flex items-center gap-2"><BookOpen size={15} style={{ color: C.purple }} /><span style={{ fontSize: 13, color: C.text }}>{k}</span></div></Card>))}</div>
    <div style={{ fontSize: 12, color: C.mut2, marginTop: 10 }}>The AI knowledge base will let a future co-pilot search your best practices, prompts and past work — it needs the database + AI step.</div></div>);
}

/* --------------------------- Workflow --------------------------- */
function WorkflowView() {
  return (<div><Topbar title="Workflow" sub="How KAI-TEQ runs — client delivery, and how we build the platform itself." />
    <h2 style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 12 }}>Client delivery lifecycle</h2>
    <div className="flex flex-col gap-3">{STAGES.map((s, i) => (<Card key={s.key} style={{ padding: 16 }}>
      <div className="flex items-start gap-4"><div className="flex items-center justify-center rounded-xl flex-shrink-0" style={{ width: 44, height: 44, background: GRAD }}><s.icon size={20} color="#fff" /></div>
        <div className="flex-1"><div className="flex items-center gap-3"><span style={{ fontSize: 12, color: C.mut2, fontWeight: 700 }}>{String(i + 1).padStart(2, "0")}</span><span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{s.name}</span><Chip label={"DevOps · " + s.devops} color={C.cyan} /></div>
          <p style={{ fontSize: 13, color: C.mut, marginTop: 6, lineHeight: 1.55 }}>{s.desc}</p></div></div></Card>))}</div>
    <h2 style={{ fontSize: 14, fontWeight: 600, color: C.text, margin: "28px 0 12px" }}>How we build KAI-TEQ</h2>
    <Card style={{ padding: 18 }}>
      <div className="flex items-center flex-wrap gap-2 mb-4">{DEV_FLOW.map((d, i) => (<React.Fragment key={d}>
        <span style={{ fontSize: 13, fontWeight: 600, color: C.text, background: C.panel2, padding: "6px 14px", borderRadius: 8, border: `1px solid ${C.line}` }}>{d}</span>
        {i < DEV_FLOW.length - 1 && <ArrowRight size={14} style={{ color: C.mut2 }} />}</React.Fragment>))}</div>
      <p style={{ fontSize: 13, color: C.mut, lineHeight: 1.6 }}>Keep every feature small and shippable — e.g. “Add finance module”, “Add customer profiles”, “Add meeting actions”. Ship it, see it working, then pick the next one.</p></Card>
    <Card style={{ padding: 16, marginTop: 16, background: C.panel2 }}>
      <p style={{ fontSize: 13, color: C.mut, lineHeight: 1.6 }}><span style={{ color: C.cyan, fontWeight: 600 }}>It's a loop, not a line.</span> Stage 8 (Support / Optimise) surfaces the next AI opportunity, which becomes the next lead — and the cycle restarts.</p></Card>
    <Card style={{ padding: 16, marginTop: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 }}>V9 connected foundation</div>
      <p style={{ fontSize: 12.5, color: C.mut, lineHeight: 1.6 }}>The shared Supabase workspace, secure document storage, Google Workspace connector, role model and Manager Agent monitoring layer are now part of the operating system. Future AI specialist agents should sit behind a secure server-side service.</p></Card>
  </div>);
}

/* --------------------------- Internal Products --------------------------- */
function ProductModal({ product, onClose, onSave }) {
  const [f, setF] = useState(product || { id: "prod" + Date.now(), name: "", lead: "Tatenda", health: "on", stageIdx: 0, tags: [], oneOff: 0, monthly: 0, customersActive: 0, status: "idea", notes: "" });
  const set = (k, v) => setF((s) => ({ ...s, [k]: v }));
  const save = () => { if (!f.name.trim()) return; onSave({ ...f, name: f.name.trim(), oneOff: Number(f.oneOff) || 0, monthly: Number(f.monthly) || 0, customersActive: Number(f.customersActive) || 0, stageIdx: Number(f.stageIdx), tags: Array.isArray(f.tags) ? f.tags : String(f.tags).split(",").map((t) => t.trim()).filter(Boolean) }); onClose(); };
  const tagsStr = Array.isArray(f.tags) ? f.tags.join(", ") : f.tags;
  return (<Modal wide title={product ? "Edit product" : "New internal product"} onClose={onClose} onSave={save} saveLabel={product ? "Save product" : "Create product"}>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Product name"><input style={inputStyle} value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Social Content Engine" /></Field>
      <Field label="Lead"><select style={inputStyle} value={f.lead} onChange={(e) => set("lead", e.target.value)}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select></Field>
      <Field label="Stage"><select style={inputStyle} value={f.stageIdx} onChange={(e) => set("stageIdx", e.target.value)}>{STAGES.map((s, i) => <option key={s.key} value={i}>{i + 1}. {s.name}</option>)}</select></Field>
      <Field label="Status"><select style={inputStyle} value={f.status} onChange={(e) => set("status", e.target.value)}>{PRODUCT_STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></Field>
    </div>
    <div style={{ fontSize: 12, color: C.cyan, fontWeight: 600, marginTop: 4 }}>Monetisation</div>
    <div className="grid grid-cols-3 gap-3">
      <Field label="One-off price (£)"><input style={inputStyle} type="number" value={f.oneOff} onChange={(e) => set("oneOff", e.target.value)} /></Field>
      <Field label="Monthly price (£)"><input style={inputStyle} type="number" value={f.monthly} onChange={(e) => set("monthly", e.target.value)} /></Field>
      <Field label="Paying customers"><input style={inputStyle} type="number" value={f.customersActive} onChange={(e) => set("customersActive", e.target.value)} /></Field>
    </div>
    <Field label="Tags"><input style={inputStyle} value={tagsStr} onChange={(e) => set("tags", e.target.value)} placeholder="SaaS, AI" /></Field>
    <Field label="Notes"><textarea rows={3} style={{ ...inputStyle, resize: "vertical" }} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
  </Modal>);
}
/* paying customers / MRR come from subscriptions once any exist for the product; otherwise the manual figure */
const prodPaying = (p, subs) => { const l = subs.filter((s) => s.productId === p.id); return l.length ? l.filter((s) => s.status === "active").length : (p.customersActive || 0); };
const prodMRR = (p, subs) => { const l = subs.filter((s) => s.productId === p.id); return l.length ? l.filter((s) => s.status === "active").reduce((a, s) => a + subMonthly(s), 0) : (p.monthly || 0) * (p.customersActive || 0); };
function ProductDetail({ product, tasks, onBack, onSetStage, onMoveTask, onDelete, onEdit, onAddTask }) {
  const p = product;
  const ptasks = tasks.filter((t) => t.projectId === p.id);
  const st = PRODUCT_STATUS.find((s) => s.key === p.status) || PRODUCT_STATUS[0];
  const { subscriptions = [], customers = [], actions } = useApp(); const psubs = subscriptions.filter((s) => s.productId === p.id);
  const paying = prodPaying(p, subscriptions); const mrr = prodMRR(p, subscriptions);
  return (<div>
    <button onClick={onBack} className="flex items-center gap-1 mb-4" style={{ color: C.mut, fontSize: 13 }}><ChevronRight size={14} style={{ transform: "rotate(180deg)" }} /> All products</button>
    <div className="flex items-start justify-between mb-5">
      <div><div className="flex items-center gap-3"><h1 style={{ fontSize: 22, fontWeight: 600, color: C.text }}>{p.name}</h1><Chip label={st.label} color={st.color} /></div>
        <div className="flex items-center gap-2 mt-1" style={{ fontSize: 13, color: C.mut }}><Package size={14} /> Internal product · Lead <Avatar name={p.lead} size={18} /> {p.lead}</div></div>
      <div className="flex items-center gap-2">
        <button onClick={() => onSetStage(p.id, p.stageIdx - 1)} disabled={p.stageIdx === 0} className="flex items-center gap-2 rounded-lg px-3 py-2" style={{ background: C.panel2, color: p.stageIdx === 0 ? C.mut2 : C.text, fontSize: 13, border: `1px solid ${C.line}`, cursor: p.stageIdx === 0 ? "default" : "pointer" }}><ArrowLeft size={15} /> Previous</button>
        <button onClick={() => onSetStage(p.id, p.stageIdx + 1)} disabled={p.stageIdx === STAGES.length - 1} className="flex items-center gap-2 rounded-lg px-4 py-2 font-semibold" style={{ background: p.stageIdx === STAGES.length - 1 ? C.panel2 : GRAD, color: p.stageIdx === STAGES.length - 1 ? C.mut2 : "#fff", fontSize: 13, cursor: p.stageIdx === STAGES.length - 1 ? "default" : "pointer" }}>Advance <ArrowRight size={15} /></button>
        <button onClick={() => onEdit(p)} className="flex items-center justify-center rounded-lg" style={{ width: 38, height: 38, background: C.panel2, color: C.mut, border: `1px solid ${C.line}` }} title="Edit"><Pencil size={15} /></button>
        <button onClick={() => { if (window.confirm("Delete this product?")) { onDelete(p.id); onBack(); } }} className="flex items-center justify-center rounded-lg" style={{ width: 38, height: 38, background: C.panel2, color: C.mut, border: `1px solid ${C.line}` }} title="Delete"><Trash2 size={15} /></button></div></div>
    <div className="grid grid-cols-4 gap-4 mb-5">
      <Stat label="One-off price" value={gbp(p.oneOff)} accent={C.cyan} />
      <Stat label="Monthly price" value={gbp(p.monthly)} accent={C.purple} />
      <Stat label="Paying customers" value={paying} accent={C.amber} />
      <Stat label="MRR" value={gbp(mrr)} accent={C.green} /></div>
    <Card style={{ padding: 20, marginBottom: 20 }}>
      <div className="flex items-center justify-between mb-4"><h2 style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Development pipeline</h2><span style={{ fontSize: 12, color: C.mut }}>{progressOf(p)}% complete · click a stage to jump</span></div>
      <div className="grid grid-cols-8 gap-1">{STAGES.map((s, i) => { const done = i < p.stageIdx, active = i === p.stageIdx;
        return (<div key={s.key} className="text-center cursor-pointer" onClick={() => onSetStage(p.id, i)}>
          <div className="mx-auto flex items-center justify-center rounded-full mb-2" style={{ width: 32, height: 32, background: done || active ? GRAD : C.panel2, border: done || active ? "none" : `1px solid ${C.line}`, boxShadow: active ? "0 0 0 4px rgba(33,64,106,0.16)" : "none" }}>{done ? <CircleCheck size={16} color="#fff" /> : active ? <CircleDot size={16} color="#fff" /> : <Circle size={14} color={C.mut2} />}</div>
          <div style={{ fontSize: 9.5, lineHeight: 1.2, color: done || active ? C.text : C.mut2 }}>{s.name}</div></div>); })}</div>
      <div className="mt-4 rounded-lg p-3" style={{ background: C.panel2 }}><div style={{ fontSize: 12, color: C.cyan, fontWeight: 600 }}>Current: {STAGES[p.stageIdx].name}</div><div style={{ fontSize: 12.5, color: C.mut, marginTop: 3 }}>{STAGES[p.stageIdx].desc}</div></div>
      {p.notes && <div className="mt-3" style={{ fontSize: 13, color: C.mut, lineHeight: 1.6 }}>{p.notes}</div>}
    </Card>
    <ProductChecklists product={p} onUpdate={actions.updateProduct} />
    <SubscriptionsCard title="Customers using this product" showCustomer subs={psubs} customers={customers} products={[p]} onAdd={() => actions.openModal({ type: "subscription", presetProductId: p.id })} onEdit={(s) => actions.openModal({ type: "subscription", data: s })} onDelete={actions.deleteSubscription} />
    <div className="flex items-center justify-between mb-3"><h2 style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Build board</h2><button onClick={() => onAddTask(p.id)} className="flex items-center gap-1.5 rounded-lg px-3 py-1.5" style={{ background: C.panel2, color: C.text, fontSize: 12, border: `1px solid ${C.line}` }}><Plus size={13} /> Add task</button></div>
    <div className="grid grid-cols-5 gap-2.5 kt-stack">{COLS.map((col) => { const items = ptasks.filter((t) => t.col === col.key);
      return (<div key={col.key} className="rounded-xl p-2.5" style={{ background: C.panel, border: `1px solid ${C.line}` }}>
        <div className="flex items-center justify-between mb-3"><span style={{ fontSize: 11, fontWeight: 600, color: col.color }}>{col.label}</span><span style={{ fontSize: 11, color: C.mut2 }}>{items.length}</span></div>
        <div className="flex flex-col gap-2">{items.map((t) => <TaskMini key={t.id} t={t} onMove={onMoveTask} />)}{items.length === 0 && <div style={{ fontSize: 11, color: C.mut2, padding: "4px 0" }}>—</div>}</div></div>); })}</div></div>);
}
function Products({ products, tasks, activeProduct, setActiveProduct, onSetStage, onMoveTask, onDelete, onNew, onEdit, onAddTask }) {
  const p = products.find((x) => x.id === activeProduct);
  if (p) return <ProductDetail product={p} tasks={tasks} onBack={() => setActiveProduct(null)} onSetStage={onSetStage} onMoveTask={onMoveTask} onDelete={onDelete} onEdit={onEdit} onAddTask={onAddTask} />;
  const { subscriptions = [] } = useApp();
  const mrrTotal = products.reduce((a, p) => a + prodMRR(p, subscriptions), 0);
  return (<div><Topbar title="Internal Products" sub="Products we build and monetise ourselves — not requested by clients." action={<Btn primary onClick={onNew}><Plus size={15} /> New product</Btn>} />
    <div className="grid grid-cols-3 gap-4 mb-5"><Stat label="Products" value={products.length} accent={C.cyan} /><Stat label="Live" value={products.filter((x) => x.status === "live").length} accent={C.green} /><Stat label="Total MRR" value={gbp(mrrTotal)} accent={C.purple} /></div>
    <div className="flex flex-col gap-3">{products.map((pr) => { const st = PRODUCT_STATUS.find((s) => s.key === pr.status) || PRODUCT_STATUS[0];
      return (<Card key={pr.id} className="cursor-pointer" style={{ padding: 18 }}><div onClick={() => setActiveProduct(pr.id)}>
        <div className="flex items-center justify-between mb-2"><div className="flex items-center gap-3"><span style={{ fontSize: 15, fontWeight: 600, color: C.text }}>{pr.name}</span><Chip label={st.label} color={st.color} />{(pr.tags || []).map((t) => <Chip key={t} label={t} color={C.mut} />)}</div>
          <div className="flex items-center gap-2"><Avatar name={pr.lead} size={20} /><span style={{ fontSize: 12, color: C.mut }}>{pr.monthly ? gbp(pr.monthly) + "/mo" : gbp(pr.oneOff)}</span></div></div>
        <div className="flex items-center justify-between mb-3"><span style={{ fontSize: 12, color: C.cyan }}>{STAGES[pr.stageIdx].name}</span><span style={{ fontSize: 12, color: C.mut2 }}>{prodPaying(pr, subscriptions)} paying · {gbp(prodMRR(pr, subscriptions))} MRR</span></div>
        <Pipeline stageIdx={pr.stageIdx} /></div></Card>); })}
      {products.length === 0 && <Card style={{ padding: 20 }}><span style={{ color: C.mut, fontSize: 13 }}>No products yet — click “New product”.</span></Card>}</div></div>);
}


/* --------------------------- Gmail --------------------------- */
function EmailWorkspace() {
  const isPhone=useIsMobile(); const app=useApp(); const sigHtml=(text)=>brandedEmailHtml(text,app?.company,personOf(app?.company,app?.user));
  const [account,setAccount]=useState(googleAccount());
  const [mailbox,setMailbox]=useState(()=>localStorage.getItem("kai_teq_email_scope")||"");
  const [folder,setFolder]=useState("inbox"); const [messages,setMessages]=useState([]); const [selected,setSelected]=useState(null);
  const [busy,setBusy]=useState(false); const [msg,setMsg]=useState(""); const [compose,setCompose]=useState(false);
  const [draft,setDraft]=useState({to:"",cc:"",subject:"",body:"",files:[]}); const [reply,setReply]=useState("");
  const [search,setSearch]=useState(""); const [readFilter,setReadFilter]=useState("all"); const [lastUpdated,setLastUpdated]=useState(null);
  useEffect(()=>{restoreGoogleSession().then(setAccount).catch(()=>{})},[]);
  useEffect(()=>{localStorage.setItem("kai_teq_email_scope",mailbox)},[mailbox]);
  const load=async(f=folder,quiet=false)=>{if(!account)return;if(!quiet)setBusy(true);setMsg("");try{setMessages([]);const rows=await listMailMessages({folder:f,q:mailbox?`to:${mailbox} OR cc:${mailbox}`:""});setMessages(rows||[]);setSelected(null);setLastUpdated(new Date())}catch(e){setMessages([]);const text=e?.message||String(e);setMsg(text)}finally{if(!quiet)setBusy(false)}};
  useEffect(()=>{if(account)load(folder)},[account,folder,mailbox]);
  useEffect(()=>{if(!account)return;const timer=setInterval(()=>load(folder,true),45000);return()=>clearInterval(timer)},[account,folder,mailbox]);
  const open=async(m)=>{setSelected({...m,loading:true});if(isPhone)window.scrollTo?.(0,0);try{const full=await getMailMessage(m.id);setSelected((cur)=>cur&&cur.id===m.id?{...m,...full,isRead:true}:cur)}catch(e){setSelected((cur)=>cur&&cur.id===m.id?{...m,body:{contentType:"text",content:`Couldn't open this email: ${e.message||e}`}}:cur)}
    if(!m.isRead&&folder==="inbox"){try{await markMailRead(m.id);setMessages(xs=>xs.map(x=>x.id===m.id?{...x,isRead:true}:x))}catch{}}};
  const connect=async()=>{setBusy(true);try{const a=await googleConnect();setAccount(a);setMsg("Google connected.")}catch(e){setMsg(e.message||String(e))}finally{setBusy(false)}};
  const send=async()=>{setBusy(true);setMsg("");try{await sendMailMessage({...draft,body:sigHtml(draft.body),attachments:draft.files||[]});setCompose(false);setDraft({to:"",cc:"",subject:"",body:"",files:[]});setMsg("Email sent successfully.");if(folder==="sentitems")await load("sentitems")}catch(e){setMsg(e.message||String(e))}finally{setBusy(false)}};
  const sendReply=async()=>{if(!selected||!reply.trim())return;setBusy(true);try{await replyToMailMessage(selected.id,{body:reply,html:sigHtml(reply)});setReply("");setMsg("Reply sent successfully.")}catch(e){setMsg(e.message||String(e))}finally{setBusy(false)}};
  const addr=(x)=>x?.emailAddress?.address||""; const name=(x)=>x?.emailAddress?.name||addr(x);
  const inlineHtml=useInlineImages(selected&&!selected.loading?selected:null);
  const visible=messages.filter(m=>{const q=search.trim().toLowerCase();const matches=!q||[m.subject,m.bodyPreview,name(m.from),(m.toRecipients||[]).map(addr).join(" ")].some(v=>String(v||"").toLowerCase().includes(q));const readOk=readFilter==="all"||(readFilter==="unread"?!m.isRead:m.isRead);return matches&&readOk});
  const folders=[{key:"inbox",label:"Inbox"},{key:"sentitems",label:"Sent"},{key:"drafts",label:"Drafts"},{key:"deleteditems",label:"Bin"}];
  if(!googleConfigured)return <div><Topbar title="Email" sub="Your Gmail inside KAI-TEQ."/><Card style={{padding:18}}>Google Workspace set-up is required.</Card></div>;
  return <div><Topbar title="Email" sub="Read, send and reply to your @kai-teq.com Gmail without leaving KAI-TEQ." action={<Btn primary onClick={()=>setCompose(true)}><Plus size={15}/> Compose</Btn>}/>
    <Card style={{padding:16,marginBottom:14,background:C.panel2}}><div className="flex items-start justify-between gap-4 flex-wrap"><div style={{minWidth:280,flex:1}}><div className="flex items-center gap-2"><GoogleMark/><div style={{fontSize:12.5,fontWeight:650}}>Gmail</div>{account&&<span style={{fontSize:10.5,fontWeight:700,color:C.green,border:`1px solid ${C.green}`,borderRadius:999,padding:"2px 8px"}}>Connected</span>}</div><div style={{fontSize:11.5,color:C.mut,marginTop:4,marginLeft:24}}>{account?`Connected as ${account.username}`:(msg||"Google Workspace isn't connected yet.")}</div></div><div className="flex items-center gap-4">{account&&<div><div className="flex items-center gap-2" style={{fontSize:11.5,fontWeight:600}}><span style={{width:9,height:9,borderRadius:"50%",background:C.green,display:"inline-block"}}/>Auto-updating</div><div style={{fontSize:10.5,color:C.mut2,marginTop:3}}>{lastUpdated?`Last updated: ${lastUpdated.toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"})}`:"Updates every 45 seconds"}</div></div>}{!account?<Btn onClick={connect}><Cloud size={14}/>{busy?"Checking…":"Check connection"}</Btn>:<Btn onClick={()=>load()}><RefreshCw size={14}/>{busy?"Refreshing…":"Refresh"}</Btn>}</div></div>
    {account&&<div className="mt-3" style={{maxWidth:650}}><Field label="Show"><select style={inputStyle} value={mailbox} onChange={e=>setMailbox(e.target.value)}><option value="">All my email</option><option value="hello@kai-teq.com">Only emails to hello@kai-teq.com</option></select></Field><div style={{fontSize:10.8,color:C.mut2,marginTop:5}}>Emails to hello@ arrive in both your and Kudzai's inboxes.</div></div>}{msg&&account&&<div style={{fontSize:11,color:/error|google \d|failed|permission|couldn/i.test(msg)?C.red:C.cyan,marginTop:8}}>{msg}</div>}</Card>
    <div className="flex items-center justify-between gap-3 mb-3 flex-wrap"><div className="flex gap-2 flex-wrap">{folders.map(x=><button key={x.key} onClick={()=>setFolder(x.key)} className="rounded-lg px-4 py-2" style={{background:folder===x.key?"rgba(33,64,106,.16)":C.panel2,border:`1px solid ${folder===x.key?C.blue:C.line}`,fontSize:12,color:folder===x.key?C.text:C.mut}}>{x.label}</button>)}</div><div className="flex gap-2 flex-wrap"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search emails…" style={{...inputStyle,width:250,maxWidth:"100%"}}/><select value={readFilter} onChange={e=>setReadFilter(e.target.value)} style={{...inputStyle,width:120}}><option value="all">All</option><option value="unread">Unread</option><option value="read">Read</option></select></div></div>
    <div className="grid gap-3 kt-mail-grid" style={{gridTemplateColumns:selected?"minmax(320px,.8fr) minmax(420px,1.2fr)":"1fr"}}><Card style={{overflow:"hidden",display:selected&&isPhone?"none":undefined}}>{visible.length===0?<div style={{padding:22,color:C.mut}}>{busy?"Loading messages…":"No messages in this view."}</div>:visible.map(m=>{const unread=folder==="inbox"&&!m.isRead;return <button key={m.id} onClick={()=>open(m)} className="w-full text-left" style={{padding:"13px 15px",borderBottom:`1px solid ${C.line}`,borderLeft:unread?`4px solid ${C.cyan}`:"4px solid transparent",background:selected?.id===m.id?"rgba(33,64,106,.14)":unread?"linear-gradient(90deg, rgba(33,64,106,.14), rgba(33,64,106,.06))":"transparent"}}><div className="flex justify-between gap-3"><div className="flex items-center gap-2">{folder==="inbox"&&<span style={{width:9,height:9,borderRadius:"50%",background:unread?C.cyan:C.line,display:"inline-block",flex:"0 0 auto"}}/>}<div style={{fontSize:12.5,fontWeight:unread?750:500,color:C.text}}>{folder==="sentitems"?`To: ${(m.toRecipients||[]).map(addr).join(", ")||"—"}`:name(m.from)}</div>{m.hasAttachments&&<Paperclip size={12} style={{color:C.mut2,flex:"0 0 auto"}} aria-label="Has attachments"/>}</div><div style={{fontSize:10.5,fontWeight:unread?700:400,color:unread?C.cyan:C.mut2}}>{new Date(m.receivedDateTime||m.sentDateTime).toLocaleString("en-GB",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"})}</div></div><div style={{fontSize:12,fontWeight:unread?750:500,marginTop:4,marginLeft:folder==="inbox"?17:0}}>{m.subject||"(No subject)"}</div><div style={{fontSize:11,color:C.mut,marginTop:3,marginLeft:folder==="inbox"?17:0,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{m.bodyPreview}</div></button>})}</Card>
    {selected&&<Card style={{padding:18,minWidth:0}}>{isPhone&&<button onClick={()=>setSelected(null)} className="flex items-center gap-1 mb-3" style={{color:C.mut,fontSize:13}}><ArrowLeft size={14}/> Back to {folders.find(x=>x.key===folder)?.label||"Inbox"}</button>}<div className="flex justify-between gap-3"><div style={{minWidth:0}}><h3 style={{fontSize:17,fontWeight:650}}>{selected.subject||"(No subject)"}</h3><div style={{fontSize:11.5,color:C.mut,marginTop:5}}>{folder==="sentitems"?`To: ${(selected.toRecipients||[]).map(addr).join(", ")}`:`From: ${name(selected.from)} <${addr(selected.from)}>`}</div></div><button onClick={()=>setSelected(null)} style={{color:C.mut,fontSize:12}}>Close</button></div><div className="kt-mail-body" style={{marginTop:18,fontSize:12.5,lineHeight:1.65,color:C.text,overflowX:"auto",maxWidth:"100%"}} dangerouslySetInnerHTML={{__html:selected.loading?`<span style="color:#8A97AA">Opening…</span>`:selected.body?.contentType?.toLowerCase()==="html"?(inlineHtml||selected.body.content):String(selected.body?.content||selected.bodyPreview||"").replace(/[<>&]/g,(c)=>({"<":"&lt;",">":"&gt;","&":"&amp;"}[c])).replace(/\n/g,"<br/>")}}/>{!selected.loading&&<MailAttachments message={selected}/>}{folder==="inbox"&&<div style={{marginTop:20,borderTop:`1px solid ${C.line}`,paddingTop:14}}><textarea value={reply} onChange={e=>setReply(e.target.value)} placeholder="Write a reply…" style={{...inputStyle,minHeight:100,resize:"vertical"}}/><div className="flex justify-end mt-2"><Btn primary onClick={sendReply} disabled={busy}>Reply</Btn></div></div>}</Card>}</div>
    {compose&&<div className="fixed inset-0 flex items-center justify-center" style={{background:"rgba(13,33,61,.38)",zIndex:50}}><Card style={{width:"min(680px,92vw)",padding:20}}><div className="flex justify-between items-center mb-4"><h3 style={{fontSize:17,fontWeight:650}}>New email</h3><button onClick={()=>setCompose(false)} style={{color:C.mut}}>Close</button></div><div className="grid gap-3"><Field label="To"><input style={inputStyle} value={draft.to} onChange={e=>setDraft({...draft,to:e.target.value})} placeholder="name@example.com"/></Field><Field label="Cc (optional)"><input style={inputStyle} value={draft.cc} onChange={e=>setDraft({...draft,cc:e.target.value})}/></Field><Field label="Subject"><input style={inputStyle} value={draft.subject} onChange={e=>setDraft({...draft,subject:e.target.value})}/></Field><Field label="Message"><textarea style={{...inputStyle,minHeight:180,resize:"vertical"}} value={draft.body} onChange={e=>setDraft({...draft,body:e.target.value})}/></Field><ComposeAttachments files={draft.files||[]} onChange={(files)=>setDraft(d=>({...d,files}))}/></div><div className="flex justify-end gap-2 mt-4"><Btn onClick={()=>setCompose(false)}>Cancel</Btn><Btn primary onClick={send} disabled={busy}>{busy?"Sending…":"Send email"}</Btn></div></Card></div>}</div>;
}

/* --------------------------- Geographic intelligence --------------------------- */
function TerritoryMap({ customers: realCustomers, projects, meetings = [], onOpenCustomer, onOpenLead, onSaveCustomer, onSaveLead }) {
  const mapEl = useRef(null), mapRef = useRef(null), layerRef = useRef(null);
  const { leads: allLeads = [], subscriptions = [] } = useApp();
  const openLeads = allLeads.filter((l) => !["converted", "lost"].includes(l.status));
  /* leads are shown alongside customers as prospects */
  const customers = [...realCustomers, ...openLeads.map((l) => ({ id: l.id, company: l.company || l.contactName, city: l.city, postcode: l.postcode, lat: l.lat, lng: l.lng, source: l.source || "Other", status: "Lead", health: "attention", isLead: true }))];
  const [placing, setPlacing] = useState(false);
  const placeMissing = async () => { setPlacing(true); let n = 0;
    for (const c of customers.filter((x) => !coordsOf(x) && (x.city || x.postcode))) { const src = c.isLead ? allLeads.find((l) => l.id === c.id) : realCustomers.find((x) => x.id === c.id); const r = await withCoords({ ...src }); if (typeof r.lat === "number") { n++; c.isLead ? onSaveLead(r) : onSaveCustomer(r); } }
    setPlacing(false); window.alert(n ? `Placed ${n} on the map.` : "Couldn't find any of those places. Check the city or postcode spelling."); };
  const revOf = (id) => projects.filter((p) => p.customerId === id).reduce((a, p) => a + (Number(p.revenueRecognised) || 0), 0);
  const mrrOf = (id) => projects.filter((p) => p.customerId === id && p.lifecycle === "maintenance").reduce((a,p)=>a+(Number(p.retainer)||0),0) + subscriptions.filter((x) => x.customerId === id && x.status === "active").reduce((a, x) => a + subMonthly(x), 0);
  const isProspect = (c) => c.isLead || ["Lead","Discovery","Proposal"].includes(c.status);
  const placed = customers.map((c) => ({ c, co: coordsOf(c), rev: revOf(c.id), mrr:mrrOf(c.id), prospect:isProspect(c) })).filter((x) => x.co);
  const noCoords = customers.filter((c) => !coordsOf(c));
  const totalRev = placed.reduce((a, x) => a + x.rev, 0), totalMrr=placed.reduce((a,x)=>a+x.mrr,0);
  const maxRev = Math.max(1, ...placed.map((x) => x.rev));
  const hasL = typeof window !== "undefined" && window.L;
  const [colorMode, setColorMode] = useState("health"); const [filterVal, setFilterVal] = useState("all"); const [audience,setAudience]=useState("all");
  const DIMS = {
    health: { label: "Relationship health", opts: Object.keys(HEALTH).map((k) => ({ val: k, label: HEALTH[k].label, color: HEALTH[k].color })), get: (c) => c.health || "healthy" },
    source: { label: "Acquisition source", opts: SOURCES.map((x) => ({ val: x, label: x, color: SOURCE_COLOR[x] })), get: (c) => c.source || "Other" },
    status: { label: "Customer stage", opts: ["Lead", "Discovery", "Proposal", "Active", "Retainer", "Closed"].map((x) => ({ val: x, label: x, color: STATUS_COLOR[x] || C.mut2 })), get: (c) => c.status || "Lead" },
  };
  const dim=DIMS[colorMode];
  const audiencePlaced=placed.filter(x=>audience==="all"||(audience==="prospects"?x.prospect:audience==="leads"?x.c.isLead:!x.prospect));
  const shown=audiencePlaced.filter(({c})=>filterVal==="all"||dim.get(c)===filterVal);

  useEffect(()=>{
    if(!hasL||!mapEl.current)return; const L=window.L;
    if(!mapRef.current){ mapRef.current=L.map(mapEl.current,{zoomControl:true,scrollWheelZoom:true,worldCopyJump:true}).setView([54.5,-3],5); L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,className:"kt-tiles",attribution:"&copy; <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\">OpenStreetMap</a> contributors"}).addTo(mapRef.current); layerRef.current=L.layerGroup().addTo(mapRef.current); }
    const map=mapRef.current,grp=layerRef.current;grp.clearLayers();const pts=[];
    shown.forEach(({c,co,rev,mrr,prospect})=>{const ov=dim.opts.find(x=>x.val===dim.get(c));const col=ov?ov.color:C.cyan;const radius=prospect?9:9+Math.round((rev/maxRev)*18);const m=L.circleMarker([co[0],co[1]],{radius:c.isLead?7:radius,color:prospect?col:"#ffffff",weight:prospect?2:1.5,dashArray:prospect?"4 3":null,fillColor:col,fillOpacity:c.isLead ? .2 : prospect ? .45 : .9});const esc=(t)=>String(t||"").replace(/[<>&]/g,"");m.bindPopup(c.isLead?`<b>${esc(c.company)}</b><br>${esc(c.city)}<br>Lead · ${esc(c.source)}`:`<b>${esc(c.company)}</b><br>${esc(c.city)}<br>${prospect?"Prospect":"Customer"} · ${gbp(rev)} revenue · ${gbp(mrr)}/mo`);m.addTo(grp);m.bindTooltip(c.company,{direction:"top",offset:[0,-radius]});pts.push([co[0],co[1]]);});
    if(pts.length===1)map.setView(pts[0],7);else if(pts.length>1)map.fitBounds(pts,{padding:[50,50],maxZoom:9});const t=setTimeout(()=>map.invalidateSize(),120);return()=>clearTimeout(t);
  },[realCustomers,allLeads,projects,hasL,colorMode,filterVal,audience]);
  useEffect(()=>()=>{if(mapRef.current){mapRef.current.remove();mapRef.current=null;}},[]);

  const byCity={}; placed.forEach(x=>{const city=(x.c.city||"Unknown").trim()||"Unknown";byCity[city]??={city,customers:0,prospects:0,rev:0,mrr:0};byCity[city][x.prospect?"prospects":"customers"]++;byCity[city].rev+=x.rev;byCity[city].mrr+=x.mrr;});
  const cityRows=Object.values(byCity).filter(x=>x.city!=="Unknown").sort((a,b)=>b.rev-a.rev);
  const topRevenue=cityRows[0]; const growth=[...cityRows].sort((a,b)=>(b.prospects*2+b.customers)-(a.prospects*2+a.customers)).find(x=>x.prospects>0);
  const upcoming=meetings.filter(m=>m.start&&new Date(m.start).getTime()>=Date.now()).slice(0,4);
  const prospects=customers.filter(isProspect).length, established=customers.length-prospects;
  const bySource=SOURCES.map(src=>({src,cust:realCustomers.filter(c=>(c.source||"Other")===src).length,leads:openLeads.filter(l=>(l.source||"Other")===src).length,won:allLeads.filter(l=>l.status==="converted"&&(l.source||"Other")===src).length})).filter(x=>x.cust||x.leads||x.won);
  const srcMax=Math.max(1,...bySource.map(x=>x.cust+x.leads));

  return (<div><Topbar title="Geographic Intelligence" sub="Where KAI-TEQ customers, prospects, revenue and future opportunity are concentrated." />
    <div className="grid grid-cols-5 gap-3 mb-5"><Stat label="Customers" value={established} accent={C.cyan}/><Stat label="Prospects" value={prospects} accent={C.purple}/><Stat label="Revenue mapped" value={gbp(totalRev)} accent={C.green}/><Stat label="Recurring / mo" value={gbp(totalMrr)} accent={C.blue}/><Stat label="Needs location" value={noCoords.length} accent={C.orange}/></div>
    <div className="grid grid-cols-3 gap-5"><Card className="col-span-2" style={{padding:12}}>
      <div className="flex items-center justify-between mb-2.5 flex-wrap gap-2"><div className="flex items-center gap-2 flex-wrap"><span style={{fontSize:11,color:C.mut2}}>Show</span><select value={audience} onChange={e=>setAudience(e.target.value)} style={{...inputStyle,width:"auto",padding:"5px 8px",fontSize:12}}><option value="all">Customers + prospects</option><option value="customers">Customers only</option><option value="prospects">Prospects only</option><option value="leads">Leads only</option></select><span style={{fontSize:11,color:C.mut2,marginLeft:6}}>Colour by</span><select value={colorMode} onChange={e=>{setColorMode(e.target.value);setFilterVal("all")}} style={{...inputStyle,width:"auto",padding:"5px 8px",fontSize:12}}>{Object.keys(DIMS).map(k=><option key={k} value={k}>{DIMS[k].label}</option>)}</select><select value={filterVal} onChange={e=>setFilterVal(e.target.value)} style={{...inputStyle,width:"auto",padding:"5px 8px",fontSize:12}}><option value="all">All</option>{dim.opts.map(o=><option key={o.val} value={o.val}>{o.label}</option>)}</select></div><div style={{fontSize:10.5,color:C.mut2}}>Solid = customer · outlined = prospect · customer marker size = revenue</div></div>
      {hasL?<div ref={mapEl} style={{width:"100%",height:540,borderRadius:10,overflow:"hidden"}}/>:<MapFallback placed={shown} maxRev={maxRev} dim={dim}/>}</Card>
      <div><h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:10}}>Where they came from</h3>
        <Card style={{padding:14,marginBottom:14}}><div className="flex items-center gap-3 mb-2" style={{fontSize:10.5,color:C.mut2}}><span className="flex items-center gap-1"><span style={{width:9,height:9,borderRadius:2,background:C.navy,display:"inline-block"}}/> Customers</span><span className="flex items-center gap-1"><span style={{width:9,height:9,borderRadius:2,background:C.gold||"#E8B500",display:"inline-block"}}/> Open leads</span><span style={{marginLeft:"auto"}}>Click to show on map</span></div>
          {bySource.map(x=><button key={x.src} onClick={()=>{setColorMode("source");setFilterVal(filterVal===x.src&&colorMode==="source"?"all":x.src);}} className="w-full text-left" style={{padding:"6px 6px",borderRadius:8,background:colorMode==="source"&&filterVal===x.src?"rgba(255,212,59,.18)":"transparent"}}>
            <div className="flex items-center justify-between" style={{fontSize:12}}><span className="flex items-center gap-1.5" style={{fontWeight:600,color:C.text}}><Dot color={SOURCE_COLOR[x.src]||C.mut2}/>{x.src}</span><span style={{color:C.mut}}><b style={{color:C.text}}>{x.cust}</b> customer{x.cust===1?"":"s"} · <b style={{color:C.text}}>{x.leads}</b> lead{x.leads===1?"":"s"}</span></div>
            <div className="flex mt-1" style={{height:6,borderRadius:3,overflow:"hidden",background:C.line}}><div style={{width:`${x.cust/srcMax*100}%`,background:C.navy}}/><div style={{width:`${x.leads/srcMax*100}%`,background:C.gold||"#E8B500"}}/></div>
            {x.won>0&&<div style={{fontSize:10.5,color:C.green,marginTop:2}}>{x.won} lead{x.won===1?"":"s"} won from this source</div>}</button>)}
          {!bySource.length&&<div style={{fontSize:11.5,color:C.mut}}>Set a source on customers and leads to see the split.</div>}</Card>
        <h3 style={{fontSize:13,fontWeight:600,color:C.text,marginBottom:10}}>Geographic insights</h3>
        <Card style={{padding:14,marginBottom:10}}><div style={{fontSize:11,color:C.mut2}}>Highest-value area</div><div style={{fontSize:15,fontWeight:600,color:C.text,marginTop:4}}>{topRevenue?topRevenue.city:"—"}</div><div style={{fontSize:11.5,color:C.green,marginTop:3}}>{topRevenue?`${gbp(topRevenue.rev)} recognised · ${gbp(topRevenue.mrr)}/mo recurring`:"Add customer locations to unlock this."}</div></Card>
        <Card style={{padding:14,marginBottom:10}}><div style={{fontSize:11,color:C.mut2}}>Growth signal</div><div style={{fontSize:14,fontWeight:600,color:C.text,marginTop:4}}>{growth?growth.city:"No prospect cluster yet"}</div><div style={{fontSize:11.5,color:C.mut,marginTop:3}}>{growth?`${growth.prospects} prospect${growth.prospects===1?"":"s"} · ${growth.customers} current customer${growth.customers===1?"":"s"}`:"As leads are added, this highlights areas worth targeted outreach."}</div></Card>
        <Card style={{padding:14,marginBottom:10}}><div style={{fontSize:11,color:C.mut2}}>Upcoming customer activity</div>{upcoming.map(m=><div key={m.id} style={{marginTop:7,fontSize:11.5,color:C.text}}>{meetingWhen(m)} · {custName(customers,m.customerId)}</div>)}{!upcoming.length&&<div style={{fontSize:11.5,color:C.mut,marginTop:5}}>No upcoming mapped meetings yet.</div>}</Card>
        <h3 style={{fontSize:13,fontWeight:600,color:C.text,margin:"16px 0 9px"}}>Mapped accounts</h3><div className="flex flex-col gap-2">{[...placed].sort((a,b)=>b.rev-a.rev).slice(0,8).map(({c,rev,mrr,prospect})=><Card key={c.id} style={{padding:11}}><div className="flex items-center justify-between gap-2"><div><div style={{fontSize:12.5,fontWeight:600,color:C.text}}>{c.company}</div><div style={{fontSize:10.5,color:C.mut2,marginTop:3}}>{c.city||"—"} · {prospect?"Prospect":"Customer"} · {gbp(rev)} revenue{mrr?` · ${gbp(mrr)}/mo`:""}</div></div><button onClick={()=>c.isLead?onOpenLead(c.id):onOpenCustomer(c.id)} style={{fontSize:11,color:C.cyan}}>{c.isLead?"Lead →":"360° →"}</button></div></Card>)}{!placed.length&&<Card style={{padding:14}}><span style={{fontSize:12,color:C.mut2}}>No accounts mapped yet.</span></Card>}</div>
        {noCoords.length>0&&<div style={{fontSize:11,color:C.mut2,marginTop:10}}>Not on the map yet: {noCoords.map(c=>c.company).join(", ")}. {noCoords.some(c=>c.city||c.postcode)&&<button onClick={placeMissing} disabled={placing} style={{color:C.cyan,fontWeight:600}}>{placing?"Placing…":"Place them from their city / postcode"}</button>}</div>}
      </div></div>
    <Card style={{padding:14,marginTop:16,background:C.panel2}}><div style={{fontSize:12.5,fontWeight:600,color:C.text}}>Why this view matters</div><div style={{fontSize:11.5,color:C.mut,marginTop:5,lineHeight:1.55}}>Use geography to spot customer concentration, prospect gaps, regional revenue dependence, opportunities for targeted outreach, and clusters of meetings that could be combined into efficient onsite days. The map is business intelligence, not just decoration.</div></Card>
  </div>);
}
function MapFallback({ placed, maxRev, dim }) {
  const W=460,H=540,B={latMin:49.9,latMax:58.8,lngMin:-8.3,lngMax:1.9};const proj=(lat,lng)=>({x:((lng-B.lngMin)/(B.lngMax-B.lngMin))*W,y:H-((lat-B.latMin)/(B.latMax-B.latMin))*H});
  return (<svg viewBox={`0 0 ${W} ${H}`} style={{width:"100%",height:"auto",maxHeight:540,background:C.panel2,borderRadius:10}}>{placed.map(({c,co,rev,prospect})=>{const q=proj(co[0],co[1]),rad=prospect?8:8+(rev/maxRev)*18,ov=dim?dim.opts.find(x=>x.val===dim.get(c)):null,col=ov?ov.color:C.cyan;return <g key={c.id}><circle cx={q.x} cy={q.y} r={rad} fill={prospect?"transparent":col} stroke={col} strokeWidth={prospect?2:0} opacity={prospect ? .8 : .3}/><circle cx={q.x} cy={q.y} r={4} fill={col}/><text x={q.x+rad+3} y={q.y+4} fill={C.text} style={{fontSize:11,fontWeight:600}}>{c.company}</text></g>})}<text x={W/2} y={H-10} fill={C.mut2} textAnchor="middle" style={{fontSize:10}}>Live map loads on the deployed site</text></svg>);
}

/* --------------------------- Root --------------------------- */
export default function App() {
  const [user, setUser] = useState(null);
  const [authUser, setAuthUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [role, setRole] = useState("member");
  /* the page you're on is kept in the address (#/projects/p123), so refresh and the phone's back button keep you in place */
  const initialRoute = useMemo(() => readRoute(), []);
  const [view, setView] = useState(initialRoute.view);
  const init = loadData();
  const [customers, setCustomers] = useState(init.customers);
  const [projects, setProjects] = useState(init.projects);
  const [tasks, setTasks] = useState(init.tasks);
  const [meetings, setMeetings] = useState(init.meetings);
  const [proposals, setProposals] = useState(init.proposals);
  const [opportunities, setOpportunities] = useState(init.opportunities);
  const [discovery, setDiscovery] = useState(init.discovery);
  const [expenses, setExpenses] = useState(init.expenses);
  const [products, setProducts] = useState(init.products);
  const [payments, setPayments] = useState(init.payments || []);
  const [ideas, setIdeas] = useState(init.ideas || []);
  const [settings, setSettings] = useState(init.settings || []);
  const [recurring, setRecurring] = useState(init.recurring || []);
  const [leads, setLeads] = useState(init.leads || []);
  const [notes, setNotes] = useState(init.notes || []);
  const [subscriptions, setSubscriptions] = useState(init.subscriptions || []);
  const [activeProject, setActiveProject] = useState(initialRoute.view === "projects" ? initialRoute.id : null);
  const [activeProduct, setActiveProduct] = useState(initialRoute.view === "products" ? initialRoute.id : null);
  const [activeCustomer, setActiveCustomer] = useState(initialRoute.view === "customers" ? initialRoute.id : null);
  const [modal, setModal] = useState(null);
  const [noteSignal, setNoteSignal] = useState(0);
  const syncRef = useRef(null);
  const [syncStatus, setSyncStatus] = useState({ state: "idle", detail: "" });
  const [toasts, setToasts] = useState([]);
  const pushToast = (text, tone = "info") => { const id = Math.random().toString(36).slice(2); setToasts((t) => [...t, { id, text, tone }]); setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 9000); };
  const SETTERS = { customers: setCustomers, projects: setProjects, products: setProducts, tasks: setTasks, meetings: setMeetings, proposals: setProposals, opportunities: setOpportunities, discovery: setDiscovery, expenses: setExpenses, payments: setPayments, ideas: setIdeas, settings: setSettings, recurring: setRecurring, leads: setLeads, notes: setNotes, subscriptions: setSubscriptions };
  const applyOne = (name, id, data) => { const set = SETTERS[name]; if (set) set((v) => applyRecord(name, v, id, data)); };

  const applySharedState = (next) => {
    setCustomers(next.customers); setProjects(next.projects); setProducts(next.products); setTasks(next.tasks);
    setMeetings(next.meetings); setProposals(next.proposals); setOpportunities(next.opportunities);
    setDiscovery(next.discovery); setExpenses(next.expenses);
    setPayments(next.payments || []); setIdeas(next.ideas || []); setSettings(next.settings || []); setRecurring(next.recurring || []); setLeads(next.leads || []); setNotes(next.notes || []); setSubscriptions(next.subscriptions || []);
  };

  useEffect(() => {
    if (!supabaseConfigured || !supabase) { setAuthReady(true); return; }
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      const sessionUser = data?.session?.user || null;
      setAuthUser(sessionUser);
      setUser(sessionUser ? userLabelFromEmail(sessionUser.email) : null);
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const sessionUser = session?.user || null;
      setAuthUser(sessionUser);
      setUser(sessionUser ? userLabelFromEmail(sessionUser.email) : null);
      if (!sessionUser) setCloudReady(false);
      setAuthReady(true);
    });
    return () => { active = false; listener?.subscription?.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!authUser || !supabaseConfigured || !supabase) return;
    supabase.from("workspace_members").select("role,active").eq("user_id",authUser.id).maybeSingle().then(({data,error})=>{
      const cacheKey = "kai_teq_role:" + authUser.id;
      if (!error && data?.active) { setRole(data.role || "member"); try { localStorage.setItem(cacheKey, data.role || "member"); } catch (e) {} }
      else { try { const cached = localStorage.getItem(cacheKey); if (cached) setRole(cached); } catch (e) {} }
    });
  }, [authUser?.id]);

  /* load the workspace from the record tables, then keep it live */
  const reloadWorkspace = async () => {
    const s = syncRef.current; if (!s) return;
    const { workspace, total } = await s.load();
    if (total > 0) applySharedState(normaliseSharedData(workspace, workspace));
    return total;
  };

  const stateRef = useRef(null);
  stateRef.current = { customers, projects, products, tasks, meetings, proposals, opportunities, discovery, expenses, payments, ideas, settings, recurring, leads, notes, subscriptions };

  useEffect(() => {
    if (!authUser || !supabaseConfigured || !supabase) return;
    let active = true, listening = false;
    setCloudReady(false);
    const s = createSync({
      userId: authUser.id,
      onStatus: (state, detail) => active && setSyncStatus({ state, detail: /Invalid change/.test(detail || "") ? "The database needs the V11 upgrade: run supabase-v11-features.sql in Supabase. Your changes are kept on this device." : (detail || "") }),
      onRemote: (name, id, data, row) => { if (!active) return; applyOne(name, id, data); },
      onConflicts: (conflicts) => {
        if (!active) return;
        conflicts.forEach((cf) => applyOne(cf.t, cf.id, cf.deleted ? null : cf.d));
        conflicts = conflicts.filter((cf) => !(cf.d && cf.d.auto)); // regular-cost entries both of us created: nothing to re-check
        if (!conflicts.length) return;
        const label = (cf) => (cf.d && (cf.d.company || cf.d.name || cf.d.title || cf.d.subject)) || cf.t.replace(/s$/, "");
        const who = conflicts.find((c) => c.by)?.by || "Someone else";
        pushToast(`${who} changed ${conflicts.map(label).slice(0, 3).join(", ")}${conflicts.length > 3 ? "…" : ""} at the same time. Their version was kept, so please re-check your edit.`, "warn");
      },
    });
    syncRef.current = s;
    const connect = async () => {
      try {
        const { workspace, total, pending } = await s.startup(stateRef.current);
        if (!active) return;
        if (total > 0 || pending > 0) applySharedState(normaliseSharedData(workspace, workspace));
        if (pending > 0) pushToast(`Back online. Sending ${pending} change${pending === 1 ? "" : "s"} you made offline.`, "good");
        if (!listening) { s.listen(); listening = true; }
        setSyncStatus({ state: "saved", detail: "" });
        setCloudReady(true);
      } catch (e) {
        if (!active) return;
        if (isNetworkError(e)) {
          // offline: keep working from this device's copy; it syncs when the connection returns
          setSyncStatus({ state: "offline", detail: "No connection. Changes are kept on this device and will sync when you're back online." });
          setCloudReady(true);
          return;
        }
        console.error("KAI-TEQ cloud load failed", e);
        const missing = /kt_load|function|does not exist|schema cache/i.test(e?.message || "");
        setSyncStatus({ state: "error", detail: missing ? "Database upgrade (V10) has not been run yet. Changes are kept on this device only." : (e?.message || "Could not reach the database.") });
        syncRef.current = null; // never save over a database we could not read
        setCloudReady(true);
      }
    };
    connect();
    const onOnline = () => { if (active && syncRef.current === s) connect(); };
    window.addEventListener("online", onOnline);
    return () => { active = false; window.removeEventListener("online", onOnline); s.stop(); if (syncRef.current === s) syncRef.current = null; };
  }, [authUser?.id]);

  /* save: keep a copy on this device, and send changed records to the database */
  useEffect(() => {
    const snapshot = { customers, projects, products, tasks, meetings, proposals, opportunities, discovery, expenses, payments, ideas, settings, recurring, leads, notes, subscriptions };
    /* one short pause so a burst of edits goes out together; the device copy is written in the same pass (not on every keystroke) */
    const t = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch (e) {}
      if (authUser && cloudReady && syncRef.current) syncRef.current.save(snapshot);
    }, 300);
    const flush = () => { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot)); } catch (e) {} };
    window.addEventListener("pagehide", flush);
    return () => { clearTimeout(t); window.removeEventListener("pagehide", flush); };
  }, [authUser?.id, cloudReady, customers, projects, products, tasks, meetings, proposals, opportunities, discovery, expenses, payments, ideas, settings, recurring, leads, notes, subscriptions]);

  /* record each regular cost's payments automatically (only once the cloud copy is loaded) */
  useEffect(() => {
    if (supabaseConfigured && !cloudReady) return;
    const add = missingEntries(recurring, expenses);
    if (add.length) setExpenses((es) => { const have = new Set(es.map((e) => e.id)); const fresh = add.filter((e) => !have.has(e.id)); return fresh.length ? [...fresh, ...es] : es; });
  }, [cloudReady, recurring, expenses.length]);

  /* schedule product subscription payments automatically */
  useEffect(() => {
    if (supabaseConfigured && !cloudReady) return;
    const add = missingSubPayments(subscriptions, products, paymentsRef.current || payments);
    if (add.length) commitPayments((ps) => { const have = new Set(ps.map((x) => x.id)); const fresh = add.filter((x) => !have.has(x.id)); return fresh.length ? [...fresh, ...ps] : ps; });
  }, [cloudReady, subscriptions, payments.length]);

  const isMobile = useIsMobile();
  /* N = quick add, from anywhere except while typing */
  useEffect(() => {
    const h = (e) => {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const el = document.activeElement; const tag = (el?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || el?.isContentEditable) return;
      if (document.querySelector(".kt-modal")) return;
      e.preventDefault(); window.dispatchEvent(new Event("kt-quick-add"));
    };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  /* warn before closing the tab with unsaved changes */
  useEffect(() => {
    const h = (e) => { if (syncStatus.state === "saving") { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", h); return () => window.removeEventListener("beforeunload", h);
  }, [syncStatus.state]);

  /* projects */
  const setStage = (id, idx) => setProjects((ps) => ps.map((p) => p.id === id ? { ...p, stageIdx: Math.max(0, Math.min(STAGES.length - 1, idx)) } : p));
  const setProjectLifecycle = (id, lifecycle) => { const p=projects.find(x=>x.id===id); setProjects((ps) => ps.map((x) => x.id === id ? { ...x, lifecycle } : x)); if(p){ if(lifecycle==="maintenance") setCustomers(cs=>cs.map(c=>c.id===p.customerId?{...c,status:"Retainer"}:c)); if(lifecycle==="active") setCustomers(cs=>cs.map(c=>c.id===p.customerId?{...c,status:"Active"}:c)); } };
  const saveProject = (proj) => setProjects((ps) => ps.some((p) => p.id === proj.id) ? ps.map((p) => p.id === proj.id ? proj : p) : [proj, ...ps]);
  const deleteProject = (id) => { if(role==="member") return window.alert("Members cannot delete projects. Ask an Owner or Admin."); setProjects((ps) => ps.filter((p) => p.id !== id)); setTasks((ts) => ts.filter((t) => t.projectId !== id)); setMeetings((ms) => ms.filter((m) => m.projectId !== id)); setProposals((qs) => qs.filter((q) => q.projectId !== id)); setOpportunities((os) => os.filter((o) => o.projectId !== id)); setExpenses((es) => es.filter((e) => e.projectId !== id)); setPayments((ps) => ps.filter((x) => x.projectId !== id)); setDiscovery((d) => { const n = { ...d }; delete n[id]; return n; }); };
  const setInvoiceStatus = (id, status) => setProjects((ps) => ps.map((p) => { if (p.id !== id) return p; let paid = p.paid; if (status === "paid") paid = p.value; else if (status === "outstanding") paid = 0; return { ...p, invoiceStatus: status, paid, revenueRecognised: paid }; }));
  /* customers */
  const saveCustomer = (cust) => setCustomers((cs) => cs.some((c) => c.id === cust.id) ? cs.map((c) => c.id === cust.id ? cust : c) : [cust, ...cs]);
  const deleteCustomer = (id) => { if(role==="member") return window.alert("Members cannot delete customers. Ask an Owner or Admin."); const pids = projects.filter((p) => p.customerId === id).map((p) => p.id); setCustomers((cs) => cs.filter((c) => c.id !== id)); setProjects((ps) => ps.filter((p) => p.customerId !== id)); setTasks((ts) => ts.filter((t) => !pids.includes(t.projectId))); setMeetings((ms) => ms.filter((m) => m.customerId !== id)); setProposals((qs) => qs.filter((q) => q.customerId !== id)); setOpportunities((os) => os.filter((o) => o.customerId !== id)); setExpenses((es) => es.filter((e) => e.customerId !== id && !pids.includes(e.projectId))); setPayments((ps) => ps.filter((x) => x.customerId !== id && !pids.includes(x.projectId))); setDiscovery((d) => { const n={...d}; pids.forEach((pid)=>delete n[pid]); return n; }); };
  /* tasks */
  const addTask = (task) => setTasks((ts) => [task, ...ts]);
  const moveTask = (id, col) => setTasks((ts) => ts.map((t) => t.id === id ? { ...t, col, completedAt: col === "done" ? (t.completedAt || new Date().toISOString()) : "" } : t));
  const editTask = (id, patch) => setTasks((ts) => ts.map((t) => { if (t.id !== id) return t; const moved = patch.col && patch.col !== t.col; return { ...t, ...patch, completedAt: moved ? (patch.col === "done" ? new Date().toISOString() : "") : t.completedAt }; }));
  const deleteTask = (id) => { if(role==="member") return window.alert("Members cannot delete tasks. Ask an Owner or Admin."); setTasks((ts) => ts.filter((t) => t.id !== id)); };
  /* meetings */
  const addMeeting = (m) => setMeetings((ms) => [...(Array.isArray(m) ? m : [m]), ...ms]); /* a repeating meeting arrives as one record per date */
  const importMeeting = (m) => setMeetings(ms=>[{id:"m"+Date.now()+Math.random().toString(36).slice(2,6),customerId:"",projectId:"",type:"Other",lead:user||"Tatenda",outcome:"scheduled",notes:{},...m},...ms]);
  /* meetings created as Google Meet meetings: time, title and attendee changes update the invite (sent ~2s after the last change) */
  const teamsPending = useRef({});
  const updateMeeting = (id, patch) => {
    setMeetings((ms) => ms.map((m) => m.id === id ? { ...m, ...patch } : m));
    const m = meetings.find((x) => x.id === id);
    if (!m?.outlookEventId || m.outlookSource !== "me" || m.calProvider !== "google" || !["start", "end", "title", "attendees"].some((k) => k in patch)) return;
    const pend = teamsPending.current[id] || { rec: m }; clearTimeout(pend.t); pend.rec = { ...pend.rec, ...patch };
    if ("start" in patch && !("end" in patch) && m.start && m.end) pend.rec.end = new Date(new Date(patch.start).getTime() + (new Date(m.end) - new Date(m.start))).toISOString();
    pend.t = setTimeout(async () => { delete teamsPending.current[id]; const me = googleAccount()?.username || "";
      if (pend.rec.teamsOrganiser && me && pend.rec.teamsOrganiser.toLowerCase() !== me.toLowerCase()) return pushToast(`Saved here. ${pend.rec.teamsOrganiser} sent this invite, so they need to update it in Google Calendar.`, "warn");
      try { await updateMeetMeeting(pend.rec.outlookEventId, pend.rec); if (pend.rec.end !== m.end) setMeetings((ms) => ms.map((x) => x.id === id ? { ...x, end: pend.rec.end } : x)); pushToast("Calendar invite updated for everyone.", "good"); }
      catch (e) { pushToast(`Saved here, but the calendar invite wasn't updated (${String(e.message || e).slice(0, 90)}). Check the Google connection on the Calendar page and try again.`, "warn"); } }, 2000);
    teamsPending.current[id] = pend;
  };
  /* scope (repeating meetings only): "one", "following" (this and later dates) or "all" */
  const deleteMeeting = async (id, scope = "one") => { if(role==="member") return window.alert("Members cannot delete meetings. Ask an Owner or Admin."); const m = meetings.find((x) => x.id === id); if (!m) return;
    const series = scope !== "one" && m.seriesId ? seriesOf(meetings, m) : null;
    const gone = series ? series.filter((r) => scope === "all" || (r.seriesIndex || 0) >= (m.seriesIndex || 0)) : [m];
    const ids = new Set(gone.map((r) => r.id));
    setMeetings((ms) => ms.filter((x) => !ids.has(x.id)));
    const meNow = (googleAccount()?.username || "").toLowerCase();
    const mine = (r) => r.outlookEventId && r.outlookSource === "me" && r.calProvider === "google" && (!r.teamsOrganiser || r.teamsOrganiser.toLowerCase() === meNow);
    const sent = gone.filter(mine); if (!sent.length) return;
    if (!window.confirm(sent.length > 1 ? `Also cancel the calendar invites for these ${sent.length} meetings and let the attendees know?` : "Also cancel the calendar invite and let the attendees know?")) return;
    try {
      if (series && m.seriesEventId) {
        /* Google's own id for each date ends with its original start time */
        const orig = (r) => { const x = String(r.outlookEventId || "").match(/_(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/); return x ? `${x[1]}-${x[2]}-${x[3]}T${x[4]}:${x[5]}:${x[6]}Z` : r.start; };
        if (scope === "all" || !(m.seriesIndex || 0)) await cancelMeetMeeting(m.seriesEventId); else await endMeetSeries(m.seriesEventId, orig(m));
      } else await cancelMeetMeeting(m.outlookEventId, "Sorry, this meeting has been cancelled. We'll be in touch to rearrange.");
      pushToast(sent.length > 1 ? "Meetings cancelled and attendees told." : "Meeting cancelled and attendees told.", "good");
    } catch (e) { pushToast(`Couldn't cancel the calendar invite (${String(e.message || e).slice(0, 80)}). Cancel it in Google Calendar.`, "warn"); } };
  const taskFromMeeting = (m) => { const proj = projects.find((p) => p.customerId === m.customerId); setModal({ type: "task", preset: proj ? proj.id : "", presetCustomerId: proj ? "" : m.customerId }); };
  /* proposals */
  const addProposal = (q) => setProposals((qs) => [q, ...qs]);
  const saveProposal = (q) => setProposals((qs) => qs.some((x) => x.id === q.id) ? qs.map((x) => x.id === q.id ? q : x) : [q, ...qs]);
  const setProposalStatus = (id, status) => {
    const q=proposals.find(x=>x.id===id);
    setProposals((qs) => qs.map((x) => x.id === id ? { ...x, status, ...(status === "sent" && !x.sentAt ? { sentAt: new Date().toISOString() } : {}), ...(status === "accepted" ? { decidedAt: new Date().toISOString() } : {}) } : x));
    if(!q) return;
    if(status==="sent") setCustomers(cs=>cs.map(c=>c.id===q.customerId&&["Lead","Discovery"].includes(c.status)?{...c,status:"Proposal"}:c));
    if(status==="accepted") {
      setCustomers(cs=>cs.map(c=>c.id===q.customerId?{...c,status:"Active",health:c.health==="risk"?"attention":c.health}:c));
      /* use the project the proposal came from (e.g. the discovery project) instead of making a second one */
      const linked = (q.projectId && projects.find(p=>p.id===q.projectId)) || projects.find(p=>p.proposalId===q.id);
      let pid = linked?.id;
      if (linked) setProjects(ps=>ps.map(p=>p.id===pid?{...p,proposalId:q.id,name:p.name.replace(/ — Discovery$/," — Delivery"),value:Number(q.value)||p.value,stageIdx:Math.max(p.stageIdx||0,3),lifecycle:"active",tags:[...new Set([...(p.tags||[]),"Won proposal"])]}:p));
      else { const c=customers.find(c=>c.id===q.customerId); pid="p"+Date.now(); setProjects(ps=>[{id:pid,proposalId:q.id,customerId:q.customerId,name:q.title||`${c?.company||"Customer"} — Delivery`,lead:user||"Tatenda",health:"on",stageIdx:3,lifecycle:"active",tags:["Won proposal"],value:Number(q.value)||0,paid:0,retainer:0,revenueRecognised:0,revenueType:"Project delivery",invoiceStatus:"none"},...ps]); setProposals(qs=>qs.map(x=>x.id===id?{...x,projectId:pid}:x)); }
      /* payment plan from the proposal's payment terms */
      if (q.plan && q.plan.type && !payments.some(x=>x.projectId===pid)) {
        const list = buildPlan({ ...q.plan, total: Number(q.value)||0 }, [], { customerId: q.customerId, projectId: pid });
        commitPayments(prev=>[...list, ...prev]);
        setProjects(ps=>ps.map(p=>p.id===pid?{...p,plan:{...q.plan,total:Number(q.value)||0},value:Number(q.value)||p.value}:p));
        pushToast(`Project ready with a ${list.length}-payment plan from the proposal.`, "good");
      }
    }
  };
  const deleteProposal = (id) => { if(role==="member") return window.alert("Members cannot delete proposals. Ask an Owner or Admin."); setProposals((qs) => qs.filter((q) => q.id !== id)); };
  /* opportunities */
  const addOpp = (o) => setOpportunities((os) => [o, ...os]);
  const setOppStatus = (id, status) => setOpportunities((os) => os.map((o) => o.id === id ? { ...o, status } : o));
  const deleteOpp = (id) => { if(role==="member") return window.alert("Members cannot delete opportunities. Ask an Owner or Admin."); setOpportunities((os) => os.filter((o) => o.id !== id)); };
  /* discovery */
  const setAnswer = (pid, i, text) => setDiscovery((d) => { const cur = d[pid] || { a: {}, pain: 0, cost: "" }; return { ...d, [pid]: { ...cur, a: { ...(cur.a || {}), [i]: text } } }; });
  const setMeta = (pid, key, val) => setDiscovery((d) => { const cur = d[pid] || { a: {}, pain: 0, cost: "" }; return { ...d, [pid]: { ...cur, [key]: val } }; });
  const addQuestion = (pid) => setDiscovery((d) => { const cur = d[pid] || { a: {}, pain: 0, cost: "" }; const qs = getQuestions(cur); return { ...d, [pid]: { ...cur, questions: [...qs, { id: "q" + Date.now(), q: "" }] } }; });
  const editQuestion = (pid, qid, text) => setDiscovery((d) => { const cur = d[pid] || { a: {}, pain: 0, cost: "" }; const qs = getQuestions(cur).map((x) => x.id === qid ? { ...x, q: text } : x); return { ...d, [pid]: { ...cur, questions: qs } }; });
  const deleteQuestion = (pid, qid) => setDiscovery((d) => { const cur = d[pid] || { a: {}, pain: 0, cost: "" }; const qs = getQuestions(cur).filter((x) => x.id !== qid); const a = { ...(cur.a || {}) }; delete a[qid]; return { ...d, [pid]: { ...cur, questions: qs, a } }; });
  const moveQuestion = (pid, qid, dir) => setDiscovery((d) => { const cur = d[pid] || { a: {}, pain: 0, cost: "" }; const qs = [...getQuestions(cur)]; const i = qs.findIndex((x) => x.id === qid); const j = i + dir; if (i < 0 || j < 0 || j >= qs.length) return d; const t = qs[i]; qs[i] = qs[j]; qs[j] = t; return { ...d, [pid]: { ...cur, questions: qs } }; });
  const addClientWithProject = ({ company, industry, projectName, contactName = "", email = "", phone = "" }) => {
    const cid = "c" + Date.now(); const pid = "p" + Date.now();
    const cust = { id: cid, company, industry: industry || "", website: "", status: "Discovery", health: "attention", contactName, email, phone, contacts: { owner: contactName, manager: "", accounts: "", technical: "" }, services: [], notes: "" };
    const proj = { id: pid, customerId: cid, name: projectName || (company + " — Discovery"), lead: "Tatenda", health: "on", stageIdx: 1, tags: [], value: 0, paid: 0, retainer: 0, revenueRecognised: 0, invoiceStatus: "none", lifecycle: "planned" };
    setCustomers((cs) => [cust, ...cs]); setProjects((ps) => [proj, ...ps]);
    return pid;
  };
  const applyDiscovery = (pid) => {    const p = projects.find((x) => x.id === pid); if (!p) return { tasks: 0, opp: false, advanced: false };
    const disc = discovery[pid] || {};
    const qs = getQuestions(disc);
    const lines = qs.filter((q) => (disc.a || {})[q.id] && disc.a[q.id].trim()).map((q) => "• " + q.q + " — " + disc.a[q.id].trim());
    if (disc.pain) lines.push("• Pain score: " + disc.pain + "/10");
    if (disc.cost) lines.push("• Cost of the problem: " + disc.cost);
    if (disc.budget) lines.push("• Budget / value: " + gbp(disc.budget));
    const summary = lines.join("\n");
    setCustomers((cs) => cs.map((x) => x.id === p.customerId ? { ...x, discoverySummary: summary } : x));
    /* AI opportunity (create once, then update) */
    let oppId = disc.oppId; const hasOpp = disc.opp && disc.opp.trim();
    if (hasOpp) {
      if (oppId && opportunities.some((o) => o.id === oppId)) {
        setOpportunities((os) => os.map((o) => o.id === oppId ? { ...o, idea: disc.opp.trim(), projectValue: Number(disc.budget) || o.projectValue || 0, monthly: Number(disc.monthly) || o.monthly || 0 } : o));
      } else {
        oppId = "o" + Date.now();
        const newOpp = { id: oppId, customerId: p.customerId, idea: disc.opp.trim(), value: 4, effort: 3, risk: 2, status: "idea", estValue: disc.cost ? "From discovery" : "", projectValue: Number(disc.budget) || 0, monthly: Number(disc.monthly) || 0 };
        setOpportunities((os) => [newOpp, ...os]);
      }
    }
    /* tasks from next actions (dedup against ones already created) */
    const made = disc.madeActions || [];
    const actionLines = (disc.actions || "").split("\n").map((s) => s.trim()).filter(Boolean);
    const newLines = actionLines.filter((l) => !made.includes(l));
    if (newLines.length) { const newTasks = newLines.map((l, k) => ({ id: "t" + Date.now() + k, title: l, projectId: p.id, type: "internal", col: "todo", assignee: p.lead, due: "" })); setTasks((ts) => [...newTasks, ...ts]); }
    /* project value + stage */
    const willAdvance = p.stageIdx < 2;
    setProjects((ps) => ps.map((x) => { if (x.id !== p.id) return x; const value = (!x.value && Number(disc.budget)) ? Number(disc.budget) : x.value; return { ...x, value, stageIdx: x.stageIdx < 2 ? 2 : x.stageIdx }; }));
    setDiscovery((d) => { const cur = d[pid] || {}; return { ...d, [pid]: { ...cur, oppId, madeActions: [...made, ...newLines] } }; });
    return { tasks: newLines.length, opp: !!hasOpp, advanced: willAdvance };
  };
  /* expenses */
  const addExpense = (e) => setExpenses((es) => [e, ...es]);
  const deleteExpense = (id) => { if(role==="member") return window.alert("Members cannot delete finance records. Ask an Owner or Admin."); const e = expenses.find((x) => x.id === id); setExpenses((es) => es.filter((x) => x.id !== id)); if (e?.recurringId) setRecurring((rs) => rs.map((r) => r.id === e.recurringId ? { ...r, skipped: [...new Set([...(r.skipped || []), e.date])] } : r)); };
  /* regular costs */
  const saveRecurring = (r) => setRecurring((rs) => rs.some((x) => x.id === r.id) ? rs.map((x) => x.id === r.id ? r : x) : [r, ...rs]);
  const deleteRecurring = (id) => { if (role === "member") return window.alert("Members cannot delete finance records. Ask an Owner or Admin."); setRecurring((rs) => rs.filter((x) => x.id !== id)); };
  /* subscriptions: customers using our own products */
  const saveSubscription = (x) => setSubscriptions((xs) => xs.some((y) => y.id === x.id) ? xs.map((y) => y.id === x.id ? x : y) : [x, ...xs]);
  const deleteSubscription = (id) => { if (role === "member") return window.alert("Members cannot delete finance records. Ask an Owner or Admin."); setSubscriptions((xs) => xs.filter((y) => y.id !== id)); };
  /* leads */
  const saveLead = (l) => setLeads((ls) => ls.some((x) => x.id === l.id) ? ls.map((x) => x.id === l.id ? l : x) : [l, ...ls]);
  const deleteLead = (id) => { if (role === "member") return window.alert("Members cannot delete leads. Ask an Owner or Admin."); setLeads((ls) => ls.filter((x) => x.id !== id)); };
  const importLeads = (list) => { setLeads((ls) => [...list, ...ls]); pushToast(`${list.length} lead${list.length === 1 ? "" : "s"} imported.`, "good"); };
  const touchLeads = (list, info = {}) => { const ids = new Set(list.map((l) => l.id)); const at = new Date().toISOString();
    setLeads((ls) => ls.map((l) => ids.has(l.id) ? { ...l, status: l.status === "new" ? "contacted" : l.status, lastContacted: at, history: [{ at, by: user, channel: info.channel || "email", subject: info.subject || "", campaign: info.campaign || "" }, ...(l.history || [])].slice(0, 50) } : l)); };
  const outreach = settings.find((x) => x.id === "outreach") || {};
  const leadTemplates = [...DEFAULT_TEMPLATES, ...(outreach.templates || [])];
  const saveLeadTemplates = (list) => setSettings((ss) => { const rec = { ...outreach, id: "outreach", templates: list }; return ss.some((x) => x.id === "outreach") ? ss.map((x) => x.id === "outreach" ? rec : x) : [rec, ...ss]; });
  const convertLead = (lead, { mode, productId, projectName }) => {
    const cid = "c" + Date.now();
    const cust = { id: cid, company: lead.company || lead.contactName, industry: lead.industry || "", website: lead.website || "", status: mode === "product" ? "Active" : mode === "custom" ? "Discovery" : "Lead", health: "healthy", source: lead.source || "Other", contactName: lead.contactName || "", email: lead.email || "", phone: lead.phone || "", city: lead.city || "", postcode: lead.postcode || "", country: "United Kingdom", ...(typeof lead.lat === "number" ? { lat: lead.lat, lng: lead.lng } : {}), contacts: { owner: lead.contactName || "", manager: "", accounts: "", technical: "" }, services: [], notes: [lead.notes, lead.role && `Role: ${lead.role}`].filter(Boolean).join("\n"), fromLeadId: lead.id };
    setCustomers((cs) => [cust, ...cs]);
    if (mode === "custom") setProjects((ps) => [{ id: "p" + Date.now(), customerId: cid, name: projectName || `${cust.company} — Discovery`, lead: user || "Tatenda", health: "on", stageIdx: 1, tags: ["From lead"], value: 0, paid: 0, retainer: 0, revenueRecognised: 0, invoiceStatus: "none", lifecycle: "planned" }, ...ps]);
    if (mode === "product" && productId) { const prod = products.find((x) => x.id === productId); saveSubscription({ id: uid("sub"), customerId: cid, productId, plan: "", price: Number(prod?.monthly) || 0, frequency: "monthly", setupFee: Number(prod?.oneOff) || 0, start: todayISO(), trialEnd: "", status: "trial", seats: 1, notes: "From lead" }); }
    saveLead({ ...lead, status: "converted", customerId: cid, convertedAt: todayISO() });
    pushToast(`${cust.company} is now a customer${mode === "custom" ? " with a discovery project" : mode === "product" ? " on a trial of the product" : ""}.`, "good");
    setActiveCustomer(cid); setView("customers");
  };
  /* standalone notes */
  const saveNote = (n) => setNotes((ns) => ns.some((x) => x.id === n.id) ? ns.map((x) => x.id === n.id ? n : x) : [n, ...ns]);
  const deleteNote = (id, opt = {}) => { if (role === "member" && !opt.blank) return window.alert("Members cannot delete notes. Ask an Owner or Admin."); setNotes((ns) => ns.filter((x) => x.id !== id)); };
  /* products */
  const saveProduct = (prod) => setProducts((ps) => ps.some((p) => p.id === prod.id) ? ps.map((p) => p.id === prod.id ? prod : p) : [prod, ...ps]);
  const setProductStage = (id, idx) => setProducts((ps) => ps.map((p) => p.id === id ? { ...p, stageIdx: Math.max(0, Math.min(STAGES.length - 1, idx)) } : p));
  const deleteProduct = (id) => { if(role==="member") return window.alert("Members cannot delete internal products. Ask an Owner or Admin."); setProducts((ps) => ps.filter((p) => p.id !== id)); setTasks((ts) => ts.filter((t) => t.projectId !== id)); };

  /* company details (letterhead, invoices) */
  const company = { ...DEFAULT_COMPANY, ...(settings.find((x) => x.id === "company") || {}) };
  const saveCompany = (c) => setSettings((ss) => { const rec = { ...c, id: "company" }; return ss.some((x) => x.id === "company") ? ss.map((x) => x.id === "company" ? rec : x) : [rec, ...ss]; });
  /* payments: every change also refreshes the project's paid / revenue / invoice status */
  const recalcProjects = (next) => {
    const pids = new Set(next.map((x) => x.projectId).filter(Boolean));
    setProjects((ps) => ps.map((p) => { if (!pids.has(p.id)) return p; const list = next.filter((x) => x.projectId === p.id); const s = paySummary(list); const paid = Math.round(s.paid * 100) / 100; const invoiceStatus = s.total > 0 && s.outstanding <= 0.009 ? "paid" : paid > 0 ? "part" : list.some((x) => x.status === "invoiced") ? "outstanding" : (p.invoiceStatus || "none");
      if (p.paid === paid && p.revenueRecognised === paid && p.invoiceStatus === invoiceStatus) return p; return { ...p, paid, revenueRecognised: paid, invoiceStatus }; }));
  };
  const paymentsRef = useRef(payments); paymentsRef.current = payments;
  /* keep each project's paid / outstanding figures in step with its payments (also after changes made on another device) */
  useEffect(() => { if (supabaseConfigured && !cloudReady) return; recalcProjects(payments); }, [cloudReady, payments]);
  const commitPayments = (fn) => { const next = fn(paymentsRef.current); paymentsRef.current = next; setPayments(next); recalcProjects(next); };
  const savePayment = (pay) => commitPayments((ps) => ps.some((x) => x.id === pay.id) ? ps.map((x) => x.id === pay.id ? pay : x) : [pay, ...ps]);
  const deletePayment = (id) => { if (role === "member") return window.alert("Members cannot delete finance records. Ask an Owner or Admin."); const gone = paymentsRef.current.find((x) => x.id === id); commitPayments((ps) => ps.filter((x) => x.id !== id)); if (gone?.subscriptionId && gone.due) setSubscriptions((xs) => xs.map((x) => x.id === gone.subscriptionId ? { ...x, skipped: [...new Set([...(x.skipped || []), gone.due])] } : x)); };
  const markPaid = (paid, rest) => { commitPayments((ps) => { let n = ps.map((x) => x.id === paid.id ? paid : x); if (rest) n = [rest, ...n]; return n; }); pushToast(`${gbp2(paid.amount)} recorded as paid.`, "good"); };
  const savePlan = (project, list, plan) => { commitPayments((ps) => [...list, ...ps.filter((x) => x.projectId !== project.id)]); setProjects((ps) => ps.map((p) => p.id === project.id ? { ...p, plan, value: Number(plan.total) || p.value } : p)); };
  const issueInvoice = ({ number, payment }) => {
    if (payment && payment.invoiceNo !== number) savePayment({ ...payment, invoiceNo: number, status: payment.status === "paid" ? "paid" : "invoiced", invoicedOn: todayISO() });
    if (number === `${company.invoicePrefix || ""}${company.nextInvoiceNo || 1001}`) saveCompany({ ...company, nextInvoiceNo: (Number(company.nextInvoiceNo) || 1001) + 1 });
  };
  /* ideas */
  const saveIdea = (i) => setIdeas((xs) => xs.some((x) => x.id === i.id) ? xs.map((x) => x.id === i.id ? i : x) : [i, ...xs]);
  const deleteIdea = (id) => setIdeas((xs) => xs.filter((x) => x.id !== id));
  const promoteIdea = (i) => { const pid = uid("prod"); setProducts((ps) => [{ id: pid, name: i.title, lead: i.owner || user || "Tatenda", health: "on", stageIdx: 0, tags: ["From idea"], oneOff: Number(i.setupFee) || 0, monthly: Number(i.pricePerMonth) || 0, customersActive: 0, status: "idea", notes: [i.summary, i.problem && "Problem: " + i.problem, i.audience && "For: " + i.audience].filter(Boolean).join("\n"), ideaId: i.id }, ...ps]); saveIdea({ ...i, status: "built", productId: pid }); pushToast(`“${i.title}” is now in Products.`, "good"); };
  const addTasks = (list) => setTasks((ts) => [...list, ...ts]);

  /* app lock and automatic sign-out */
  const securityPolicy = { ...DEFAULT_SECURITY, ...(settings.find((x) => x.id === "security") || {}) };
  const saveSecurity = (p) => setSettings((ss) => { const rec = { ...p, id: "security" }; return ss.some((x) => x.id === "security") ? ss.map((x) => x.id === "security" ? rec : x) : [rec, ...ss]; });
  const autoSignOut = React.useCallback(async (msg) => {
    try { if (msg) sessionStorage.setItem("kt_signout_msg", msg); } catch {}
    if (supabase) await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    setAuthUser(null); setUser(null); setCloudReady(false); setView("dashboard");
  }, []);
  const guard = useSessionGuard({ uid: authUser?.id, policy: securityPolicy, onSignOut: autoSignOut });
  const [quickPrompt, setQuickPrompt] = useState(false);
  useEffect(() => {
    if (!authUser?.id || !cloudReady) return;
    let want = false; try { want = sessionStorage.getItem("kt_prompt_quick") === "1"; sessionStorage.removeItem("kt_prompt_quick"); } catch {}
    if (!want) return;
    const q = quickUnlock(authUser.id); const dismissed = (() => { try { return localStorage.getItem("kt_quick_prompt_off:" + authUser.id) === "1"; } catch { return false; } })();
    if (q.credId || q.pinHash || dismissed) return;
    biometricAvailable().then((ok) => { if (ok && (window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 900)) setQuickPrompt(true); });
  }, [authUser?.id, cloudReady]);

  const routeRef = useRef("");
  useEffect(() => {
    const id = view === "projects" ? activeProject : view === "products" ? activeProduct : view === "customers" ? activeCustomer : null;
    const h = `#/${view}${id ? "/" + encodeURIComponent(id) : ""}`;
    if (routeRef.current === h || window.location.hash === h) { routeRef.current = h; return; }
    const first = !routeRef.current; routeRef.current = h;
    try { if (first) window.history.replaceState(null, "", h); else window.history.pushState(null, "", h); } catch {}
  }, [view, activeProject, activeProduct, activeCustomer]);
  useEffect(() => {
    const onPop = () => { const r = readRoute(); routeRef.current = window.location.hash; setView(r.view);
      setActiveProject(r.view === "projects" ? r.id : null); setActiveProduct(r.view === "products" ? r.id : null); setActiveCustomer(r.view === "customers" ? r.id : null); };
    window.addEventListener("popstate", onPop); return () => window.removeEventListener("popstate", onPop);
  }, []);
  const goTo = (v) => { setView(v); setActiveProject(null); setActiveProduct(null); if (v !== "customers") setActiveCustomer(null); window.scrollTo?.(0, 0); };
  const quickAdd = (type) => { if (type === "note") { setNoteSignal(Date.now()); goTo("notes"); return; } setModal({ type }); };
  if (!authReady) return <AuthLoading />;
  if (!user) return <Login onLogin={setUser} />;
  if (guard.locked) return <LockScreen uid={authUser?.id} email={authUser?.email} name={user} onUnlock={guard.unlock} onSignOut={autoSignOut} />;
  if (supabaseConfigured && !cloudReady) return <AuthLoading />;

  const logout = async () => {
    if (supabase) await supabase.auth.signOut({ scope: "local" });
    setAuthUser(null); setUser(null); setCloudReady(false); setView("dashboard");
  };

  const openProject = (pid) => { setView("projects"); setActiveProject(pid); window.scrollTo?.(0, 0); };
  const chaseText = (pay) => { const c = customers.find((x) => x.id === pay.customerId); return `${firstName(c) ? `Hi ${firstName(c)},` : "Hello,"}\n\nA quick reminder that ${pay.label}${pay.invoiceNo ? ` (invoice ${pay.invoiceNo})` : ""} for ${gbp2(pay.amount)} was due on ${fmtDate(pay.due)}. If you've already paid, thank you and please ignore this.\n\n${[company.bankName && "Bank: " + company.bankName, company.accountName && "Account name: " + company.accountName, company.sortCode && "Sort code: " + company.sortCode, company.accountNo && "Account number: " + company.accountNo].filter(Boolean).join("\n")}\n\nKind regards,\n${FULLNAME[user] || "The KAI-TEQ team"}`; };
  const invoicePdfFor = async (pay) => { const t = templateById("invoice"); const x = { customer: customers.find((c) => c.id === pay.customerId), project: projects.find((p) => p.id === pay.projectId), payment: pay }; const ctxD = ctxValue; return renderPdf(t.spec(t.defaults(x, ctxD), x, ctxD), company); };
  const ctxValue = { customers, projects, products, tasks, meetings, proposals, opportunities, discovery, expenses, payments, ideas, recurring, leads, notes, subscriptions, company, user, fullName: FULLNAME[user] || user, role, live: syncStatus.state === "saved" || syncStatus.state === "saving", pushToast,
    actions: { openModal: setModal, issueInvoice, updateMeeting, savePayment, deletePayment, addTasks, openProject, saveRecurring, deleteRecurring, saveMeetingNotes: (id, notes) => updateMeeting(id, { notes }), saveSubscription, deleteSubscription, updateTask: (id, patch) => setTasks((ts) => ts.map((x) => x.id === id ? { ...x, ...patch } : x)), saveDocFolders: (list) => saveCompany({ ...company, docFolders: list }),
      patchRecord: (name, id, patch) => { const setter = { customers: setCustomers, leads: setLeads }[name]; if (setter) setter((xs) => xs.map((x) => x.id === id ? { ...x, ...patch } : x)); }, updateProject: (id, patch) => setProjects((ps) => ps.map((x) => x.id === id ? { ...x, ...patch } : x)), updateProduct: (id, patch) => setProducts((ps) => ps.map((x) => x.id === id ? { ...x, ...patch } : x)) } };
  return (
    <AppCtx.Provider value={ctxValue}>
    <div className={isMobile ? "min-h-screen relative" : "flex min-h-screen relative"} style={{ background: C.bg, fontFamily: FONT, color: C.text }}>
      <div style={{ position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none" }}><FuturisticBackdrop /></div>
      {isMobile
        ? <MobileBar view={view} setView={goTo} user={user} role={role} onLogout={logout} onLock={guard.lock} syncStatus={syncStatus} onQuickAdd={quickAdd} />
        : <Sidebar view={view} setView={goTo} user={user} role={role} onLogout={logout} onLock={guard.lock} syncStatus={syncStatus} onQuickAdd={quickAdd} />}
      <main className={isMobile ? "relative kt-mobile" : "flex-1 overflow-auto relative"} style={{ padding: isMobile ? "18px 14px 96px" : "28px 32px", zIndex: 1, minWidth: 0 }}>
        <SubNav view={view} setView={goTo} />
        {view === "pipeline" && <BusinessPipeline customers={customers} projects={projects} proposals={proposals} opportunities={opportunities} tasks={tasks} setView={setView} />}
        {view === "dashboard" && <MyDay user={user} customers={customers} projects={projects} products={products} proposals={proposals} opportunities={opportunities} meetings={meetings} expenses={expenses} tasks={tasks} setView={goTo} setActiveProject={setActiveProject} onMoveTask={moveTask} onQuickAdd={quickAdd} />}
        {view === "customers" && <Customers customers={customers} projects={projects} tasks={tasks} meetings={meetings} proposals={proposals} opportunities={opportunities} discovery={discovery} expenses={expenses} onNew={() => setModal({ type: "customer" })} onEdit={(c) => setModal({ type: "customer", data: c })} onDelete={deleteCustomer} setActiveProject={setActiveProject} setView={setView} activeCustomer={activeCustomer} setActiveCustomer={setActiveCustomer} onScheduleMeeting={(customerId)=>setModal({type:"meeting",presetCustomerId:customerId})} />}
        {view === "ideas" && <IdeasBoard ideas={ideas} onSave={saveIdea} onDelete={deleteIdea} onPromote={promoteIdea} />}
        {view === "products" && <Products products={products} tasks={tasks} activeProduct={activeProduct} setActiveProduct={setActiveProduct} onSetStage={setProductStage} onMoveTask={moveTask} onDelete={deleteProduct} onNew={() => setModal({ type: "product" })} onEdit={(p) => setModal({ type: "product", data: p })} onAddTask={(pid) => setModal({ type: "task", preset: pid })} />}
        {view === "map" && <TerritoryMap customers={customers} projects={projects} meetings={meetings} onOpenCustomer={(id)=>{setActiveCustomer(id);setView("customers")}} onOpenLead={()=>setView("leads")} onSaveCustomer={saveCustomer} onSaveLead={saveLead} />}
        {view === "projects" && <Projects customers={customers} projects={projects} tasks={tasks} discovery={discovery} expenses={expenses} activeProject={activeProject} setActiveProject={setActiveProject} onSetStage={setStage} onMoveTask={moveTask} onDelete={deleteProject} onNew={() => setModal({ type: "project" })} onEdit={(p) => setModal({ type: "project", data: p })} onAddTask={(pid) => setModal({ type: "task", preset: pid })} onAddCost={(pid) => setModal({ type: "expense", preset: pid })} onSetLifecycle={setProjectLifecycle} />}
        {view === "finance" && <Finance customers={customers} projects={projects} products={products} proposals={proposals} expenses={expenses} onInvoiceStatus={setInvoiceStatus} onAddExpense={addExpense} onDeleteExpense={deleteExpense} onOpenProject={openProject} />}
        {view === "tasks" && <Tasks customers={customers} projects={projects} products={products} tasks={tasks} onMoveTask={moveTask} onDeleteTask={deleteTask} onNew={(pid) => setModal({ type: "task", preset: pid })} />}
        {view === "email" && <EmailWorkspace />}
        {view === "leads" && <LeadsPage leads={leads} products={products} customers={customers} templates={leadTemplates} onSave={saveLead} onDelete={deleteLead} onImport={importLeads} onConvert={convertLead} onSaveTemplates={saveLeadTemplates} onOpenCustomer={(id) => { setActiveCustomer(id); setView("customers"); }} onTouch={touchLeads} />}
        {view === "notes" && <NotesPage notes={notes} meetings={meetings} customers={customers} projects={projects} user={user} onSave={saveNote} onDelete={deleteNote} onUpdateMeeting={updateMeeting} onCreateTasks={addTasks} onOpenMeeting={() => setView("meetings")} newSignal={noteSignal} />}
        {view === "meetings" && <Meetings customers={customers} projects={projects} meetings={meetings} onUpdate={updateMeeting} onDelete={deleteMeeting} onNew={() => setModal({ type: "meeting" })} onCreateTasks={addTasks} onImport={importMeeting} />}
        {view === "discovery" && <Discovery customers={customers} projects={projects} discovery={discovery} onAnswer={setAnswer} onMeta={setMeta} onAddQuestion={addQuestion} onEditQuestion={editQuestion} onDeleteQuestion={deleteQuestion} onMoveQuestion={moveQuestion} onApply={applyDiscovery} onAddClient={addClientWithProject} />}
        {view === "proposals" && <Proposals customers={customers} projects={projects} proposals={proposals} onSave={saveProposal} onStatus={setProposalStatus} onDelete={deleteProposal} onNew={() => setModal({ type: "proposal" })} />}
        {view === "ai" && <AIOpportunities customers={customers} opportunities={opportunities} onNew={addOpp} onStatus={setOppStatus} onDelete={deleteOpp} />}
        {view === "documents" && <DocumentsV9 customers={customers} projects={projects} products={products} expenses={expenses} role={role} onSign={() => setModal({ type: "sign" })} />}
        {view === "manager" && <ManagerAgent customers={customers} projects={projects} tasks={tasks} meetings={meetings} proposals={proposals} opportunities={opportunities} expenses={expenses} setView={setView} />}
        {view === "admin" && <TeamSecurity role={role} email={authUser?.email} getWorkspace={() => ({ customers, projects, products, tasks, meetings, proposals, opportunities, discovery, expenses, payments, ideas, settings, recurring, leads, notes, subscriptions })} onRestored={async () => { await reloadWorkspace(); pushToast("Workspace restored. A safety backup of the previous state was taken first.", "good"); }} company={company} onSaveCompany={saveCompany} security={{ user, uid: authUser?.id, email: authUser?.email, name: FULLNAME[user] || user, policy: securityPolicy, onSavePolicy: saveSecurity, onLockNow: guard.lock }} />}
        {view === "workflow" && <WorkflowView />}
      </main>
      <div style={{ position: "fixed", right: 18, bottom: 18, zIndex: 60, display: "flex", flexDirection: "column", gap: 10, maxWidth: 380 }}>
        {syncStatus.state === "error" && <div style={{ background: "#fff", border: `1px solid ${C.red}55`, borderLeft: `4px solid ${C.red}`, borderRadius: 12, padding: "12px 14px", fontSize: 12.5, color: C.text, boxShadow: "0 18px 40px -20px rgba(6,15,31,.45)" }}><b>Not saving to the cloud.</b> {syncStatus.detail}</div>}
        {toasts.map((t) => <div key={t.id} style={{ background: "#fff", border: `1px solid ${C.line}`, borderLeft: `4px solid ${t.tone === "warn" ? C.amber : t.tone === "good" ? C.green : C.cyan}`, borderRadius: 12, padding: "12px 14px", fontSize: 12.5, color: C.text, boxShadow: "0 18px 40px -20px rgba(6,15,31,.45)" }}>{t.text}</div>)}
      </div>
      {modal?.type === "project" && <ProjectModal customers={customers} project={modal.data} onClose={() => setModal(null)} onSave={saveProject} />}
      {modal?.type === "customer" && <CustomerModal customer={modal.data} onClose={() => setModal(null)} onSave={saveCustomer} />}
      {modal?.type === "task" && <TaskModal key={modal.data?.id || "new"} customers={customers} projects={projects} products={products} preset={modal.preset} presetCustomerId={modal.presetCustomerId || ""} task={modal.data} onClose={() => setModal(null)} onCreate={addTask} onSave={editTask} />}
      {modal?.type === "meeting" && <MeetingModal customers={customers} projects={projects} company={company} presetCustomerId={modal.presetCustomerId || ""} presetProjectId={modal.presetProjectId || ""} onClose={() => setModal(null)} onCreate={addMeeting} />}
      {modal?.type === "product" && <ProductModal product={modal.data} onClose={() => setModal(null)} onSave={saveProduct} />}
      {modal?.type === "expense" && <ExpenseModal customers={customers} projects={projects} products={products} presetProjectId={modal.preset || ""} presetCustomerId={modal.presetCustomerId || ""} onClose={() => setModal(null)} onCreate={addExpense} />}
      {modal?.type === "payment" && <PaymentModal payment={modal.data} customers={customers} projects={projects} presetProjectId={modal.presetProjectId || ""} presetCustomerId={modal.presetCustomerId || ""} onClose={() => setModal(null)} onSave={savePayment} />}
      {modal?.type === "plan" && <PlanModal project={projects.find((p) => p.id === modal.project.id) || modal.project} customer={customers.find((c) => c.id === modal.project.customerId)} payments={payments} onClose={() => setModal(null)} onSave={savePlan} />}
      {modal?.type === "markPaid" && <MarkPaidModal payment={modal.payment} onClose={() => setModal(null)} onSave={markPaid} />}
      {modal?.type === "doc" && <DocGenModal templateId={modal.templateId} ctx={modal.ctx || {}} onClose={() => setModal(null)} />}
      {modal?.type === "taskSend" && <TaskSendModal customers={customers} projects={projects} tasks={tasks} presetCustomerId={modal.presetCustomerId || ""} presetProjectId={modal.presetProjectId || ""} onlyTaskId={modal.onlyTaskId || ""} onClose={() => setModal(null)}
        getPdf={(c, chosen) => renderPdf({ kind: "Actions for you", title: c.company, subtitle: "What we need from you", meta: [["Date", fmtDate(todayISO())], ["For", c.company]], blocks: [{ type: "table", columns: [{ label: "#", w: 0.5 }, { label: "What we need", w: 6 }, { label: "By", w: 1.6 }], rows: chosen.map((t, i) => [String(i + 1), t.title, t.due ? fmtDate(t.due) : ""]) }] }, company)}
        onSent={(chosen) => { const ids = new Set(chosen.map((t) => t.id)); setTasks((ts) => ts.map((t) => ids.has(t.id) ? { ...t, sentAt: new Date().toISOString() } : t)); }} />}
      {modal?.type === "sign" && <SignRequestModal customer={customers.find((c) => c.id === modal.customerId)} projectId={modal.projectId || ""} proposalId={modal.proposalId || ""} defaultTitle={modal.title || ""} getPdf={modal.getPdf} onCreated={modal.onCreated} onClose={() => setModal(null)} />}
      {modal?.type === "send" && <SendModal customer={customers.find((c) => c.id === modal.customerId)} subject={modal.subject || ""} text={modal.text || ""} getAttachment={modal.getAttachment} attachLabel={modal.attachLabel} onSent={modal.onSent} onClose={() => setModal(null)} />}
      {modal?.type === "chase" && <SendModal title="Chase payment" customer={customers.find((c) => c.id === modal.payment.customerId)} subject={`Payment reminder: ${modal.payment.label}${modal.payment.invoiceNo ? " (" + modal.payment.invoiceNo + ")" : ""}`} text={chaseText(modal.payment)} getAttachment={() => invoicePdfFor(modal.payment)} attachLabel="Attach the invoice" onSent={() => savePayment({ ...modal.payment, chasedAt: [...(modal.payment.chasedAt || []), new Date().toISOString()] })} onClose={() => setModal(null)} />}
      {modal?.type === "proposal" && <ProposalModal customers={customers} projects={projects} discovery={discovery} opportunities={opportunities} presetCustomerId={modal.presetCustomerId || ""} presetProjectId={modal.presetProjectId || ""} onClose={() => setModal(null)} onSave={(q) => { saveProposal(q); setView("proposals"); }} />}
      {quickPrompt && <QuickUnlockPrompt uid={authUser?.id} email={authUser?.email} name={FULLNAME[user] || user} onClose={(done) => { setQuickPrompt(false); if (done) pushToast("Quick unlock is on for this phone.", "good"); else { try { localStorage.setItem("kt_quick_prompt_off:" + authUser.id, "1"); } catch {} } }} />}
      {modal?.type === "recurring" && <RecurringModal categories={EXPENSE_CATEGORIES} onClose={() => setModal(null)} onSave={(r) => { saveRecurring(r); setView("finance"); }} />}
      {modal?.type === "subscription" && <SubscriptionModal sub={modal.data} customers={customers} products={products} presetCustomerId={modal.presetCustomerId || ""} presetProductId={modal.presetProductId || ""} onClose={() => setModal(null)} onSave={saveSubscription} />}
      {modal?.type === "lead" && <LeadModal products={products} onClose={() => setModal(null)} onSave={(l) => { saveLead(l); setView("leads"); }} />}
      {modal?.type === "idea" && <IdeaModal onClose={() => setModal(null)} onSave={(i) => { saveIdea(i); setView("ideas"); }} />}
    </div>
    </AppCtx.Provider>
  );
}
