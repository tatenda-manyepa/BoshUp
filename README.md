# BoshUp!

**Missed a call? BoshUp!'s on it.** BoshUp! is an AI front desk for UK businesses that take bookings by phone. It answers customers on WhatsApp, asks the right questions, offers real free slots from the owner's diary (allowing for travel time), and books the job.

BoshUp! by KAI-TEQ.

## What's in v0.1

| Area | What it does |
| --- | --- |
| Self-serve sign-up | Email sign-up, then a 5-step setup wizard with templates for 15 business types (services, prices, questions, hours) |
| WhatsApp | Meta Embedded Signup (keep the WhatsApp Business app via coexistence, or a new number), signed webhooks, replies within the 24-hour window, manual connect for Meta's test number |
| AI agent | Claude (Haiku 5.5 by default) with tools: check availability, book, save details, list/cancel bookings, hand over to the owner. Discloses it's an AI, never invents prices or times |
| Availability | Working hours (split shifts), time off, minimum notice, booking horizon, buffers, travel time between postcodes, travel radius |
| Owner app | Today (approve or decline, handovers, today's jobs), Inbox (take over or hand back), Diary (week view, add bookings), Customers, Try BoshUp! (test chat), Settings |
| Safety | Row-level security on every table, tokens readable only by the server, a database rule that stops double bookings, deduplicated webhooks |
| Trial | No card. Free until the first real booking, then 30 days |

Not in v0.1 yet: missed-call text-back (Twilio), deposits (Stripe Connect), billing (Stripe), live AI voice (Retell), reminders the day before. They're next on the plan.

## Run it locally

```bash
cp .env.example .env.local   # fill in the values (see SETUP.md)
npm install
npm run dev                  # http://localhost:3000
npm test                     # 30 tests: availability, agent, webhook
```

Setting it up for real (Supabase, Netlify, Meta, Claude): see **[SETUP.md](./SETUP.md)**.

## Code map

```
supabase/migrations/0001_onnie_init.sql   Database tables, row-level security, no-overlap rule
supabase/migrations/0002_boshup_rebrand.sql Rename the default assistant and starter plan to BoshUp!
src/lib/availability.ts                   Free-slot engine (pure, fully tested)
src/lib/agent/                            BoshUp!'s instructions, tools and reasoning loop
src/lib/whatsapp/                         Meta Graph API, webhook signature, inbound handling
src/lib/conversations.ts                  Store messages, deliver replies, 24-hour window
src/app/api/whatsapp/webhook/route.ts     Meta webhook (verify + receive)
src/app/api/whatsapp/connect/route.ts     Embedded Signup completion
src/app/onboarding/                       Setup wizard
src/app/app/                              The owner app
```
