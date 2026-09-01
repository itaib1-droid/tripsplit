# TripSplit — Expense Splitting App for Two Traveling Partners

## Product Summary
"Splitwise, but redesigned for exactly two people on a trip." A mobile-first web app where two partners track shared travel expenses and always know, within one second of opening it, **who owes whom and how much**.

Core principle: the user should never feel like they're doing accounting — just keeping track of a trip.

---

## 1. Tech Stack (recommended)

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS
- **Backend / DB:** Supabase (Postgres + Realtime + Row Level Security)
- **Hosting:** Vercel (frontend) + Supabase (managed backend)
- **State/data fetching:** React Query (or Supabase's client hooks) for live queries + optimistic updates
- **Money:** store all amounts as **integers in minor units** (agorot/cents). Never use floats for money math. Use a small money utility module (`lib/money.ts`) for all arithmetic, isolated from UI.
- **PWA:** ship as an installable Progressive Web App — `manifest.json` (name, icons, theme color, `display: standalone`), a service worker for asset caching, and an "Add to Home Screen" prompt/hint on first visit. This makes it feel like a real app icon on the phone without native app store overhead, and doubles as the foundation for offline support later.

Rationale: Supabase gives real-time sync and a real database with minimal setup, which the "share a link, see updates live" requirement needs — without building custom auth/websocket infrastructure. The PWA layer gets install-to-home-screen behavior essentially for free on top of the same codebase.

---

## 2. Access model — real login, capped at exactly 2 users per trip

- **Real authentication** via Supabase Auth (email + password, or magic-link email — either works; email+password is simplest to reason about for two people). No anonymous/guest access.
- **Sign-up & join flow:**
  1. Person 1 signs up, creates the trip (name, base currency), and becomes the first trip member.
  2. Person 1 invites Person 2 by email — this creates a pending invite tied to that trip.
  3. Person 2 signs up (or logs in if they already have an account) using that invite link, and is added as the trip's second member.
  4. **A trip can never have more than 2 members** — enforced both in the UI (invite step disabled once full) and at the database level (constraint/trigger rejecting a 3rd member row).
- **Persistence:** all data (trip, expenses, splits, settlements, activity log) is stored in Postgres and tied to the authenticated account — logging in from any device, any time, shows the exact same up-to-date state. No dependence on browser storage for identity.
- **Sessions:** standard persistent login session (Supabase Auth JWT + refresh token) — user stays logged in between visits until they explicitly log out.
- **Row Level Security:** scoped by `auth.uid()` — a user can only read/write a trip's data if their auth user ID matches one of that trip's two `people` rows.

---

## 3. Data Model

```
trips
  id (uuid, pk)
  name (text)                 -- "Bali 2026"
  base_currency (text)        -- "ILS" | "USD"
  budget_minor (int, nullable)
  created_at

people
  id (uuid, pk)
  trip_id (fk -> trips)
  auth_user_id (uuid, fk -> auth.users, unique per trip)  -- links to the real login account
  email (text)
  name (text)                 -- display name, editable, separate from auth email
  color (text)                -- avatar/profile color

trip_invites
  id (uuid, pk)
  trip_id (fk -> trips)
  invited_email (text)
  token (text, unique)
  status (text)                -- "pending" | "accepted" | "expired"
  created_at, accepted_at

currencies (static reference table, extensible)
  code (text, pk)             -- "ILS", "USD"
  symbol (text)               -- "₪", "$"

expenses
  id (uuid, pk)
  trip_id (fk -> trips)
  description (text)
  category (text)             -- enum, extensible
  amount_minor (int)          -- original amount, minor units
  currency (text, fk -> currencies)
  exchange_rate (decimal, nullable)     -- to base_currency, manual for MVP
  converted_amount_minor (int, nullable) -- computed at entry time, never silently mutated
  paid_by (fk -> people)
  date (date)
  note (text, nullable)
  receipt_url (text, nullable)   -- schema only, upload not required in MVP
  created_at, updated_at

expense_splits
  id (uuid, pk)
  expense_id (fk -> expenses)
  person_id (fk -> people)
  share_minor (int)           -- that person's responsibility, in expense's currency minor units

settlements
  id (uuid, pk)
  trip_id (fk -> trips)
  from_person (fk -> people)
  to_person (fk -> people)
  amount_minor (int)
  currency (text)
  method (text)                -- "cash" | "bank_transfer" | "other"
  date
  created_at

activity_log
  id (uuid, pk)
  trip_id (fk -> trips)
  actor_person_id (fk -> people)
  action (text)                -- "added_expense" | "edited_expense" | "deleted_expense" | "settled"
  summary (text)               -- human-readable, e.g. "Daniel added Dinner — $80"
  created_at
```

**Balance calculation** (pure function, unit-tested, lives outside UI components):
- For each person: `total_paid - total_share_owed`, net of settlements, computed **per currency in `base_currency`** using each expense's stored `converted_amount_minor`.
- Never store a running "balance" field — always derive it from expenses + splits + settlements, so edits/deletes can never leave it stale or inconsistent.

---

## 4. MVP Scope (build this first, in this order)

1. **Sign-up, login & trip setup** — email+password (or magic-link) account creation, create a trip (name, base currency ILS/USD), invite partner by email, partner signs up/logs in to join. Hard cap of 2 members per trip.
2. **Add expense** — amount, currency (ILS/USD), description, category, who paid, date (defaults to today), optional note. Split method selector with four options: **equal** (default), **custom amount**, **percentage**, **shares** — all four calculate the resulting per-person amounts live as the user types. Target: 5–10 seconds to complete for the common case (equal split).
3. **Home/Dashboard** — balance statement front and center ("Maya owes Daniel $127" / "You're all settled up 🎉"), total spent, per-person totals, number of expenses, recent expenses list.
4. **Automatic balance engine** — recalculates on every add/edit/delete/settle. No manual math ever.
5. **Settle Up** — record a settlement (cash / bank transfer / other), balance returns to zero, kept in history.
6. **Expense history** — searchable list; filter by category, person who paid, currency, and date range; edit and delete.
7. **Activity log** — lightweight feed of who added/edited/deleted/settled what (e.g. "Maya edited Taxi — $45 → $50"), visible in-app so two people editing the same trip never get confused about what changed.
8. **Smart defaults** — remember last-used currency and category per trip, remember the couple's usual split method, default the payer to the current device's identity, default date to today.
9. **Real-time sync** — both people see changes live via Supabase Realtime subscriptions on `expenses`/`settlements`.
10. **Installable PWA** — manifest + service worker + add-to-home-screen, so it behaves like an app icon on the phone.

**Explicitly deferred to Phase 2** (architect for, don't build now):
- Offline support / local write queue + sync-on-reconnect
- Receipt photo upload/OCR
- Automatic exchange rate lookup (MVP: manual/configurable rate only)
- Push notifications
- Custom categories, multiple trips, >2 people, CSV export, dark mode, expense comments, recurring expenses

---

## 5. Screens & Navigation

**Pre-login:** Landing/hero page (see 6.2) → Sign Up / Log In. Once authenticated, users land on the app itself.

Bottom nav (post-login): **Home | Expenses | Statistics | Settings**, plus a floating **+** button (always visible, opens Add Expense) on Home and Expenses.

**Home:** balance (largest element on screen) → totals row → recent expenses timeline. Each expense row shows: category icon, description, amount + currency, who paid, split method (e.g. "Split equally"), and date.
**Expenses:** full searchable/filterable history (category, person, currency, date), same per-row fields as Home, tap to edit.
**Statistics:** spend by category (donut or horizontal bars), spend per person, spend over time. Keep it to 2–3 charts max — no financial-dashboard feel.
**Settings:** trip name, budget (optional, with progress bar), base currency, pending/accepted partner invite status, people/avatar management, log out, change password.

---

## 6. Visual Design System

### 6.1 Global design tokens (apply site-wide, pre-login and in-app)

**Typography**
- Font: Google Font **Inter**, imported via `<link>` tags in `index.html`:
  ```html
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600&display=swap" rel="stylesheet">
  ```
- Body CSS: `font-family: 'Inter', sans-serif;` plus `-webkit-font-smoothing: antialiased;` and `-moz-osx-font-smoothing: grayscale;`
- Tailwind config extension so `font-sans` picks up Inter automatically:
  ```js
  fontFamily: { sans: ['Inter', 'sans-serif'] }
  ```

**Color palette**
- Black background, white text, `gray-300` for secondary/supporting text, `white/20` for borders. No purple, no indigo — keep the palette strictly monochrome, with each person's chosen avatar color (from setup) as the *only* accent color used throughout (for "who paid" labels, chart segments, etc.).

**"Liquid glass" surface** — used for the navbar, cards, and secondary buttons throughout the app (nav bar, expense cards, modals, settings panels):
```css
.liquid-glass {
  background: rgba(0, 0, 0, 0.4);
  background-blend-mode: luminosity;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  border: none;
  box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.1);
  position: relative;
  overflow: hidden;
}
.liquid-glass::before {
  content: '';
  position: absolute;
  inset: 0;
  border-radius: inherit;
  padding: 1.4px;
  background: linear-gradient(180deg,
    rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.1) 20%,
    rgba(255,255,255,0) 40%, rgba(255,255,255,0) 60%,
    rgba(255,255,255,0.1) 80%, rgba(255,255,255,0.3) 100%);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}
```

**Reusable animation components**
- `FadeIn` — wrapper that starts at `opacity: 0`, transitions to `opacity: 1` after a configurable delay (ms), via `setTimeout` + React state, using Tailwind's `transition-opacity` class and an inline `transitionDuration` style. Use for stat cards, the balance statement, and the recent-expenses list — content that should settle into place, not pop in.
- `AnimatedHeading` — splits text by `\n` into lines, then each line into individual characters. Each character is an inline-block `<span>` animating `opacity: 0 / translateX(-18px)` → `opacity: 1 / translateX(0)`, staggered by `(lineIndex * lineLength * 30ms) + (charIndex * 30ms)`, 500ms per character, starting 200ms after mount. Spaces render as `\u00A0`. Reserve this for one headline moment at a time — on the landing page, and for the balance statement on Home.
- Large display headings use inline `letterSpacing: '-0.04em'`.

### 6.2 Landing / pre-login page (hero)

Unauthenticated visitors land on a hero page that introduces TripSplit before signing up/logging in. Adapted from the supplied reference spec, re-branded for TripSplit — the VEX-specific nav items, copy, and video are swapped out; the layout, classes, and animation timing are kept exact:

- **Background:** full-screen video, absolutely positioned, `object-cover`, autoplay/loop/muted/`playsInline`, **no dark overlay or gradient** — plays raw. *(Assumption: source a short, rights-cleared travel-themed clip to replace the reference video URL, which belongs to the source project — flag as a placeholder asset to swap before launch.)*
- **Navbar:** `px-6 md:px-12 lg:px-16 pt-6` page padding; bar uses `.liquid-glass`, `rounded-xl`, `px-4 py-2`, flex `items-center justify-between`. Left: "TripSplit" logo (`text-2xl font-semibold tracking-tight`). Right: "Log In" button (`bg-white text-black px-6 py-2 rounded-lg text-sm font-medium`, hover `gray-100`). *(No center nav links — unlike VEX's marketing site, TripSplit has no multi-section site to link to; keep it to logo + one CTA.)*
- **Hero content**, bottom-aligned (`flex-1 flex flex-col justify-end`, `pb-12 lg:pb-16`), 2-column grid on large screens (`lg:grid lg:grid-cols-2 lg:items-end`):
  - **Left column:** Headline via `AnimatedHeading` — *"Split expenses.\nEnjoy the trip."* — `text-4xl md:text-5xl lg:text-6xl xl:text-7xl font-normal mb-4`, `letterSpacing: '-0.04em'`. Subheading via `FadeIn` (800ms delay, 1000ms duration): *"Track shared costs with your travel partner, in real time, wherever you go."* — `text-base md:text-lg text-gray-300 mb-5`. Button row via `FadeIn` (1200ms delay): "Sign Up" (`bg-white text-black px-8 py-3 rounded-lg font-medium`) + "Log In" (`.liquid-glass border border-white/20 text-white px-8 py-3 rounded-lg font-medium`, hover → white bg/black text).
  - **Right column:** glass tag via `FadeIn` (1400ms delay): `.liquid-glass border border-white/20 px-6 py-3 rounded-xl`, text *"Track. Split. Settle."* (`text-lg md:text-xl lg:text-2xl font-light`).

*(Headline/subheading/tag copy above is placeholder in the same spirit as the reference doc — swap for final copy, keep structure/timing/classes exact.)*

### 6.3 Applying the system inside the app (post-login)

Carry the same tokens into Home/Expenses/Statistics/Settings so the product feels like one piece, while keeping the functional priorities from Section 5 intact:
- Expense cards, the budget progress bar, and modals use `.liquid-glass` instead of plain white cards.
- The balance statement on Home gets the `AnimatedHeading` treatment once per session on first load — a moment, not a tic on every render.
- Stat cards and the recent-expenses list use `FadeIn` on initial mount.
- Person avatar colors remain the one place actual color (beyond white/gray) appears — used consistently for "who paid" labels and chart segments.
- Mobile-first, rounded corners (`rounded-lg`/`rounded-xl`), minimal chrome — same principles as before, now expressed through this exact system.

---

## 7. Non-negotiable engineering rules

- No floating-point money math — integers in minor units end-to-end.
- Balance is always **derived**, never stored/cached in a way that can drift.
- Every expense/settlement has a unique ID; edits/deletes must trigger a full recompute, not an incremental patch, to guarantee consistency.
- Currency and category are extensible (lookup tables / enums), not hardcoded in multiple places — adding EUR or a new category should touch one file.
- Keep balance/split calculation logic in a pure, unit-tested module completely separate from UI components.
- Enforce the 2-members-per-trip limit at the database layer, not just in the UI — a bug or race condition must not be able to create a 3rd member.
- Seed the dev environment with realistic sample data (one sample trip, ~15–20 mixed-currency expenses, one settlement) so it looks complete during development.

---

## 8. Definition of done for MVP

Two people, each with their own login account, can: sign up and set up a trip in under a few minutes, add an expense in under 10 seconds, see the balance update instantly on both devices, settle up, and browse/filter past expenses — all without ever manually doing math, without the app ever showing an inconsistent balance, and with all data persisting reliably across logins and devices. The app can be installed to the home screen on a phone and opens full-screen like a native app.

---

## 9. Source Control & Deployment (your ownership)

This is your project end-to-end — the code must live in **your own GitHub account**, not just inside whatever coding tool builds it.

- **Repository ownership:** create an empty repo on your GitHub account (e.g. `tripsplit`), private by default. The coding tool should initialize git and push to that remote as its first action, then keep committing incrementally as it builds — not one giant commit at the end.
- **Secrets stay out of git:** environment variables (Supabase URL/anon key, etc.) go in `.env.local`, which is git-ignored; a `.env.example` with placeholder keys is committed instead so the setup is reproducible on any machine.
- **`.gitignore`:** excludes `node_modules`, `.env*`, and build output (`.next`, `dist`, etc.).
- **Deployment:** connect the GitHub repo to Vercel (or your platform of choice) so every push to `main` auto-deploys — no manual deploy steps once this is wired up.
- **Branching:** for a 2-person hobby-scale project, committing straight to `main` is fine for the MVP; feature branches + PRs are a nice-to-have, not a requirement.
- If the coding tool you use doesn't have GitHub push access configured, it should hand you the exact `git remote add` + `git push` commands to run yourself rather than leaving the code stranded locally.
