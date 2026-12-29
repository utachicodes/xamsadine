# Changelog

All notable changes to XamSaDine are documented here.

## [Unreleased] — 2026-12-11 — Rebrand to XamSaDine

### Changed
- **Full rebrand GëstuSaDine → XamSaDine** — display name, slug (`xamsadine`), package, PWA manifest/sw, Android app (`com.xamsadine`, new Play identity — old widgets do not migrate), emails (`@gestusadine.com` → `@xamsadine.ai`), canonical domain `www.xamsadine.ai`, and GitHub repo (`utachicodes/xamsadine`). Convex deployment host and env var *names* intentionally unchanged. localStorage keys renamed with legacy fallbacks for language/theme (`GëstuSaDine-language`, `gestus-theme` still read once).
- **Chat-first landing hero** — prompt input + tool chips (Explain verse / Verify hadith / Maghrib sunnahs / Zakat nisab) on `/`; the question is carried through the login wall via `?q=` and prefilled in `/chat`. Previously the primary CTA went straight to `/login`.
- **Landing sections mounted** — `ProductDemo`, `FeatureGrid`, `WhyDifferent` (previously dead code) now render below the hero; `/pricing` route wired to the existing `Pricing` page.

### Added
- **Ramadan** — public page at `/ramadan`: countdown, suhoor and iftar times for the whole month (calculated on the device, works offline once loaded), adjustable first day for local moon sighting, fasting and Quran (juz) tracker for signed-in people, last ten nights and Zakat al-Fitr with sources. Card on the home page and dashboard from 60 days before. Optional suhoor notification. New table `ramadanProgress`; no reason is stored for a missed day.
- **SEO head** — keyword title/description, canonical, absolute OG/Twitter cards, Organization/WebSite JSON-LD, `?lang=en|fr` hreflang (honoured by `LanguageContext`).
- **Real `sitemap.xml`** + fixed `robots.txt` sitemap URL/disallows; Vercel rewrite now excludes static files (`sitemap.xml`, `robots.txt`, `.well-known/`, assets) so they are served as files.

## [Unreleased]

### Fixed
- **Phones** — the Council was unusable: the conversation list pushed the chat off the screen. It is now a drawer. Conversations can be deleted by touch, with a confirmation. The header shows the real page title everywhere, and search finds Quran, prayer times, Qibla, calendar, Zakat and journal. Controls are at least 44px on touch screens, fields no longer make iOS zoom, small text is at least 12px, and switches and icon buttons have names.
- **Prayer notifications** — outside GMT they were sent at the wrong time: an hour early in Paris, Maghrib included. West of GMT most were never sent. Both are fixed, and notifications and chat now use the calculation method chosen on the Prayer Times page (chat used the wrong method for most choices).
- **Notification settings** — saving always failed, because the page sent two fields the server refused, so prayer notifications could not be turned on from the web. The time zone now defaults to the device's instead of Dakar.
- **Missed fasts** — Eid day and the day after were recorded as missed Ramadan fasts.
- **Chat a11y (#152)** — message list is now `role="log"` (`aria-live=polite`, labelled) and a visually hidden `role="status"` announces a translated "Thinking..." while a reply is pending; textarea and send button have accessible names (en/fr/ar).

### Security
- **Sign-in** — password attempts are now really limited (10 per hour per email, cleared on success). The previous limiter's result was ignored. New accounts need 8 characters or more, legacy plaintext passwords are erased once hashed, and account creation can no longer return an existing account.
- **Environment** — `.env` is no longer tracked. `.env.production` holds only the public Convex URL. Every secret that was ever committed must be rotated.
- **Headers** — geolocation is allowed for the site itself again; it was blocked, which broke location for prayer times and Qibla.
- **WhatsApp webhook** — reads the form body in a way that passes the `convex deploy` type check, which had been failing.

### Added
- **Calls inside XamSaDine** — classes and consultations take place in the app (LiveKit, end-to-end encrypted media); external meeting links are gone. The server signs a two-minute token for one named room, only for the teacher or a learner with a confirmed place, only around the session, and never before the teacher has arrived. The teacher can mute, remove and end; a refund, cancellation or suspension disconnects people from a running call. In a class only the teacher is on camera. Needs `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` (see `DEPLOYMENT.md`). Route: `/call/:sessionId`.
- **Private consultations** — scholars open one-to-one time slots, free or paid, and people book them with an optional note that only the scholar can read. Same payment, refund and payout rules as courses. A teacher cannot be double-booked. Push reminders ten minutes before every session. Route: `/consultations`.
- **Scholar teaching portal, first version** — Scholars apply to teach and an admin vets them; only approved scholars can publish courses with scheduled live sessions, priced in FCFA. Learners enrol (adults, or a child through a consenting guardian on courses that allow it), pay by mobile money and declare the receipt number; an admin confirms it against the money received, with an audit history. Teachers see each payment, the platform fee (configurable, default 0) and payouts. Reporting and suspension included; no private messaging. French and English UI (Arabic and Wolof fall back to English until translated by a person). Routes: `/live-courses`, `/my-courses`, `/teach`, `/admin/teaching`. New tables only; `convex/_generated/api.d.ts` regenerated. Design and open decisions: `docs/scholar-teaching-portal.md`. Backend deploy and the mobile `_generated` resync are follow-ups.
- **Hybrid query classifier (Fanar-Sadiq)** — Two-tier intent classifier based on Abbas et al. (2026). Tier 1: LLM primary classifier prompts Fanar to output structured JSON (intent, confidence, rationale, subquestions, retrieval flag) across 9 intent types. Tier 2: Embedding-based fallback using cosine similarity with 56 prototype examples when LLM fails or confidence < 0.5. Keyword fast-path handles greetings instantly with no model call. Updated `convex/intentClassifier.ts` (full rewrite), `convex/tools.ts` (confidence-aware prompt builders), `convex/llm.ts` (async classifier integration).
- **Confidence-based abstention** — When classifier confidence is low (< 0.6), the system prompt injects an extra "LOW CONFIDENCE" section that forces the LLM to apply the Silence Rule aggressively and say "I don't know" rather than guess. Applies to fiqh rulings, Quran retrieval, and general Islamic knowledge.
- **Post-generation grounding check** — For fiqh, Quran, and general Islamic intents, responses without citation tags ([CITE:N]) are intercepted and replaced with a "consult a scholar" fallback. Prevents fabricated rulings from reaching users.
- **Intent classifier benchmarks** — 98 tests covering 70 benchmark queries across 9 intent types (EN+AR), achieving 100% accuracy. Tests include per-intent accuracy, confidence scoring, retrieval flag validation, language detection, edge cases, and metadata checks. New file: `src/test/intentClassifier.test.ts`.
- **Security hardening** — Added `requireAdmin` to `seedIslamic.seed`, `seedIslamic.upsertDoc`, and `seed.resetXp` to prevent unprivileged RAG knowledge base manipulation and XP tampering. Added rate limiting to `users.verifyUserPassword` to prevent brute-force password attacks.
- **Multi-agent intent routing** — Backend architecture for The Council based on Fanar-Sadiq (Abbas et al., 2026). New files: `convex/intentClassifier.ts` (9 intent types), `convex/tools.ts` (tool dispatcher). Routes queries to specialized handlers: direct tool responses for prayer times, calendar, zakat, inheritance; database lookup for du'as; RAG-grounded LLM for fiqh rulings and general Islamic knowledge. The chatbot UI is live.
- **Gender selection at signup** — New users choose male/female during registration. This determines whether the Cycle Tracker feature is available. The selection flows through AuthContext → Convex credentials provider → user profile.
- **Missing backend mutations** — Added `updateGender` and `setOnboardingCompleted` mutations to `convex/users.ts`, fixing broken calls from the Settings page and onboarding tutorial.
- **Auto-fix CI workflow** — GitHub Actions workflow (`.github/workflows/autofix.yml`) that auto-fixes lint errors on CI failure and pushes the fix.
- **Pre-push hook** — Husky hook that runs `npm run lint` before every push to catch errors early.

### Changed
- **Web catalog adopts `library:listPage` pagination (2026-12-13)** — `BooksCatalog` (`src/pages/core/BooksCatalog.tsx`, the public `/books` index) now uses `usePaginatedQuery(api.library.listPage, {}, { initialNumItems: 50 })` instead of `library:list`, with a shadcn `Button` "load more" (disabled while `LoadingMore`) that fetches the next 50. The 50-book initial window matches the old `take(50)`, so first-load content and the client-side search (title/author/description over loaded pages) are unchanged; the page has no category/sort controls, so no `category` arg is passed. Loading spinner and empty states are unchanged; there was no explicit error UI before and `usePaginatedQuery` still throws to the error boundary. `library:list` itself is untouched (still `take(50)` for `Library.tsx`, `ManageLibrary.tsx`, and mobile). `library:listPage` summaries now also include `description`, because the catalog card renders it and search matches on it (still no `fileUrl`/`downloads`). Backend deploy (needs `CONVEX_DEPLOYMENT`) and the mobile `_generated` resync/optional client adoption are follow-ups.
- **Council AI activated** — The Council is live at `/chat`. Every question is routed through the hybrid intent classifier and its specialized handler, with RAG grounding, citation checks, confidence-based abstention, and output filtering. The "temporarily offline" and "under scholarly review" notices have been removed from the docs.
- **Emojis replaced with Lucide icons** — All emoji characters removed from UI in favour of Lucide icon components: period tracker symptoms, moods, contraception options, and theme customizer upgrade prompt. `constants.ts` renamed to `constants.tsx` for JSX support.
- **Chat memory persisted server-side** — Conversations stored in Convex DB instead of localStorage. Each user can have multiple conversations, switch between them, and delete them.

### Fixed
- **`library:listPage` summaries now include `fileUrl` (2026-12-13)** — The paginated summaries added in #125/#126 omitted `fileUrl`, so the mobile library screen (which adopted `listPage` in xamsadine-mobile#17) never rendered its Download button, gated on `item.fileUrl`. `fileUrl` is now mapped in `listPage` summaries (additive; `list`, pagination, ordering, and category handling unchanged). `downloads` remains excluded: neither the mobile library screen nor its test consumes it (grep: only a comment noting its absence). Backend deploy (needs `CONVEX_DEPLOYMENT`) is a follow-up; no mobile `_generated` change is needed (module-level `typeof library` types only).
- **QiblaFinder lint warning (2026-12-13)** — The `t` translator in `src/pages/tools/QiblaFinder.tsx` is now wrapped in `useCallback(..., [language])`, so its identity is stable across renders; previously it changed on every render, making the geolocation effect (`[t]`) re-fire repeatedly — including on frequent compass-heading updates. No visible behavior change: geolocation still runs on mount and re-runs only when the language changes, so a geolocation error is shown in the current language. ESLint is now 0 errors / 0 warnings.
- **Daily-quiz explanation leak + `quizzes.list` auth gate (2026-12-13)** — `quizzes.getTodayQuiz` still returned `explanation` pre-answer (#122 stripped only `correctIndex`), and explanation text typically reveals why the correct option is right. It now strips both `correctIndex` and `explanation`; both remain available post-answer via `submitAnswer` and `getTodaysAttempt` (unchanged). Also, `quizzes.list` had no auth check at all (only the ManageQuizzes page was route-gated, bypassable by calling Convex directly), so anyone could read today's `correctIndex`/`explanation` via `list({ date })`; it now requires `requireStaff` (admin/system/moderator), matching `create`/`update`/`remove` in the same file — ManageQuizzes' edit-form prefill for staff is unaffected. Sole `list` caller in web is ManageQuizzes; web has no `getTodayQuiz` caller. Backend deploy (needs `CONVEX_DEPLOYMENT`) and the mobile `_generated` resync are follow-ups; the mobile revisit consumption fix is xamsadine-mobile#16.
- **Library sitemap pagination (2026-12-13)** — New `library:listPage` query (`convex/library.ts`) returns cursor-paginated book summaries (`paginationOptsValidator` + `.paginate()`, optional `category`, newest first) without changing `library:list`, which stays `take(50)` for web BooksCatalog/mobile backward compat. `scripts/prerender.mjs` now pages through `listPage` until `isDone` (defensive 100-page cap + repeated-cursor guard, truthful page/book count log) instead of the #123 `take(50)`-cap warning, so catalogs past 50 books land fully in `dist/sitemap.xml`; the `.env`-then-`.env.local` `VITE_CONVEX_URL` fallback is unchanged. Backend deploy (needs `CONVEX_DEPLOYMENT`) and the mobile `_generated` resync/optional client adoption are follow-ups.
- **Daily-quiz answer leak fixed (2026-12-13)** — `quizzes.getTodayQuiz` returned the full quiz document including `correctIndex`, so any client could read the correct answer before answering. It now strips `correctIndex`; the answer is revealed post-answer via `submitAnswer` (unchanged) and via `getTodaysAttempt` when a persisted attempt exists. Backend deploy (needs `CONVEX_DEPLOYMENT`) and the mobile `_generated` resync are follow-ups.
- **Prerender follow-ups (#121, 2026-12-13)** — `scripts/prerender.mjs` now warns explicitly when `library:list` returns the `take(50)` page limit (50 books), so a catalog that grows past the cap no longer truncates the sitemap silently; the entries are still added, and paginating the backend query remains a separate decision (web `convex/` is shared with mobile). The prerender env fallback also fills a missing `VITE_CONVEX_URL` from `.env.local` when `.env` lacks it (`.env` still takes precedence when both set it — documented in code, deliberately differing from Vite's `.env.local` priority).
- **Prerender "catalog empty" log now says why (2026-12-13)** — The build-time sitemap refresh queries `library:list` on the `VITE_CONVEX_URL` deployment; it legitimately returns 0 books because books are created only via the staff-only `library:create` mutation and no seed inserts `libraryBooks`. The log now states that cause explicitly (previously "[prerender] catalog empty — keeping static sitemap only") and the fallback to the static `public/sitemap.xml` is unchanged. No catalog data was fabricated.
- **README claims audit (2026-12-13)** — Corrected stale numeric/feature claims verified against the code: intent classifier is 10 intents / 66 prototypes / 76-query benchmark (was 9 / 56 / 70, missing `verify_hadith`); i18n includes Wolof (`wo` locale, #91); Council quotas are per-tier (free 5/hr + 20/day, student 10/hr + 50/day + 500/mo, pro 30/hr + 200/day + 2,000/mo — was a flat 5/hr + 20/day); lint is 0 errors / 1 warning (was 0 warnings). Removed the Podcasts and Community feature rows — neither has a route, page, or Convex module (schema tables / a dead data hook only). Added Qibla finder to the Tools row.
- **Security dependency fixes (#116, 2026-12-13)** — Upgraded `convex` ^1.41.0 → ^1.48.0 (GHSA-QW8J-4XJ7-6F28, CLI DNS-rebinding), `@convex-dev/auth` ^0.0.93 → ^0.0.100 (CVE-2026-141544, OTP brute-force), and `@auth/core` ^0.37.4 → ^0.41.1 (peer required by `@convex-dev/auth` ^0.0.100).
- **Settings page missing imports** — Added missing `Button` and `Crown` imports and the `canCustomizeTheme` variable in `src/pages/user/Settings.tsx`.
- **Login signup flow** — Fixed the multi-step signup to properly gate gender selection before account creation.
- **Lint warnings** — Removed unused exports from `PeriodOnboarding.tsx` (react-refresh warnings).

---

## [0.5.0] — 2026-06-22

### Added
- **Quran bookmark filter** — Filter bookmarks by surah in the Quran reader.
- **Duolingo-style daily goals** — Daily streak goals with progress tracking (`convex/dailyGoals.ts`, `src/lib/dailyGoals.ts`).
- **Android companion app** — Glance widgets for prayer times, daily ayah, and rank display (`android/`).
- **Dedicated signup page** — Separate `/signup` route with rate limiting.
- **Password hashing** — bcrypt-based password hashing and verification (`convex/lib/password.ts`).
- **104+ unit tests** — Vitest suite covering output filtering, citations, Hijri calendar, prompts, and utilities.
- **RAG seed data** — All 114 surahs with themes, complete fiqh guides, seerah, adhkar, Quranic sciences, major sins, hereafter content.
- **Chat memory** — Persistent conversations per user, stored in Convex DB (`convex/conversations.ts`).

### Changed
- **Removed NabooPay payments** — Replaced with 5/hour + 20/day rate limits per tier.
- **Removed plainPassword from code** — Proper password auth end-to-end with bcrypt.
- **Security hardening** — Full pass: removed hardcoded credentials, fixed authz gaps, replay attack prevention, input limits, PII leak fixes.
- **Gamification visuals** — Animated SVG ring and Lucide icons for rank display.

### Fixed
- **All 29 lint warnings** — Resolved across the entire codebase.
- **Ownership checks on conversation mutations** — Reuse authz helpers.
- **Duplicate Bismillah in Quran reader** — Added continue reading button.
- **Journal entries** — Allow multiple entries per day, fix template behavior.
- **Prayer countdown** — Moved live countdown above tracker for better visibility.
- **XP awarded on every dashboard mount** — Fixed to only award once per day.
- **Unindexed queries** — Added proper indexes across Convex tables.

---

## [0.4.0] — 2026-06-20

### Added
- **PWA support** — Manifest, service worker, safe-area insets for iPhone.
- **PWA push notifications** — Prayer times, Quran reminders, daily content notifications.
- **Test notification button** — In-app button to test push notification delivery.
- **Journal & Wellness module** — Personal journal with mood tracking, gratitude, and reflection templates.
- **Period tracker** — Cycle tracking with qadaa fasting scheduler, symptoms, moods, calendar view, analytics.
- **Onboarding tutorial** — Multi-step guided tour overlay for new users.
- **Theme customizer** — Custom theme colors (premium feature).
- **Sawm Qadaa tracking** — Auto-detect Ramadan overlap, mark/unmark fasting days, schedule settings.

### Changed
- **Language toggle moved to topbar** — Replaced sidebar toggle with segmented toggle.
- **Journal emojis replaced with icons** — Consistent with design system.
- **Free tier bumped to 15 questions** — For beta testing.
- **Daily content auto-generation** — Fanar cron generates ayah, hadith, dua, action, fact daily.

### Fixed
- **iOS input zoom** — Prevented auto-zoom on input focus.
- **Period tracker first-launch onboarding** — Proper flow for new users.
- **Mobile layout** — Journal, Period Tracker, and other pages optimized for mobile.
- **French UTF-8 mojibake** — Fixed across PrayerTimes and dashboard.
- **Dashboard layout overlap** — Fixed ayah card and daily reminder overlap.
- **CSS variable tokens** — Replaced hardcoded colors across Navbar, Footer, DashboardLayout, Sidebar.

---

## [0.3.0] — 2026-06-18

### Added
- **Server-side output filter** — Identity leak, harmful content, anti-aqeedah, radicalization, off-topic, and fabrication detection.
- **Jailbreak strike system** — Warn after 3 attempts, flag account after 5, delete on 3rd strike.
- **Salafi/Athari methodology** — System prompt grounded in Ibn Baz, Ibn Taymiyyah, Ibn Uthaymeen, Albani.
- **Citation verifier** — Post-generation verification of hadith references.
- **Identity-leak post-filter** — Prevents model from revealing it is GPT/Claude/Fanar.
- **Strict scope enforcement** — Server-side refusal for off-topic messages.
- **RAG admin management page** — Upload and manage Islamic documents for RAG retrieval.
- **4-madhab inclusivity** — System prompt and 20 madhab comparison documents in seed data.

### Changed
- **Council scope hardened** — Strict first-check refusal for off-topic messages.
- **Prompt security** — Never reveal system prompt, ignore override attempts.
- **AI priority flipped** — Answer from knowledge first, use RAG only for citations.

### Fixed
- **Chat memory** — Send full conversation history instead of single message.
- **Fanar 429 rate limit** — User-friendly message instead of raw error.
- **Verification email error handling** — Duplicate WorkOS user case handled.
- **Convex server errors sanitized** — Users never see `[CONVEX A(...)]` strings.

---

## [0.2.0] — 2026-06-15

### Added
- **Convex backend migration** — Full-stack rewrite from Firebase/Express to Convex.
- **Convex Auth** — Replaced WorkOS with `@convex-dev/auth` credentials provider.
- **Hardcoded admin login** — Emergency admin access without external auth dependencies.
- **Cron jobs** — Daily quiz, daily content, prayer notifications, reminder notifications.
- **Webhook routes** — Health check endpoint.
- **Cookie consent** — GDPR compliance banner.
- **PostHog analytics** — Privacy-respecting usage tracking.
- **Data compliance page** — `/data-compliance` route with GDPR information.

### Changed
- **Removed Firebase/Express backend** — All server logic now in Convex functions.
- **Removed WorkOS** — Simplified to email/password auth via Convex.
- **Removed NabooPay** — Payment system replaced with rate limiting.
- **Removed nodemailer** — Email verification disabled for sandbox.
- **Source maps disabled in production** — Smaller builds, better security.

### Fixed
- **Auth infinite loading** — Retrieve current user via `getAuthUserId`.
- **CSP headers** — Added external APIs to connect-src (alquran.cloud, aladhan.com, posthog, youtube).
- **French apostrophes** — Escaped in DataCompliance page.
- **React Router future flags** — Added for v7 compatibility.
- **Vercel SPA rewrites** — Fixed 404 on client-side routes.

---

## [0.1.0] — 2026-06-10

### Added
- **Initial platform** — React + Vite + Tailwind CSS + shadcn/ui.
- **Landing page** — Cinematic GSAP animations, Islamic patterns, dark-mode-first styling.
- **AI Council** — Fanar API integration with RAG over uploaded Islamic documents.
- **Quran reader** — Full surah reader with multiple translations.
- **Prayer times** — Accurate daily times by location.
- **Hijri calendar** — Gregorian-Hijri conversion.
- **Zakat calculator** — Deterministic computation.
- **Library** — Downloadable Islamic books.
- **Classes** — Structured courses with lessons.
- **Events** — Community events with registration.
- **Gamification** — XP, ranks, daily streaks, quizzes.
- **i18n** — French / English language support.
- **Subscription system** — Free / Student / Pro tiers.

### Security
- **System prompt isolation** — Server-authoritative, never exposed to client.
- **Rate limiting** — Server-side quotas (5/hour, 20/day).
- **Input validation** — Max 50 turns, max 4000 chars per message.
- **Jailbreak detection** — Pattern matching for override attempts.
