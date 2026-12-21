# Lexio — Self Language Learning Platform

A polished implementation of the design spec in
[`self_language_learning_platform_design.md`](./self_language_learning_platform_design.md):
a personal workspace for organizing vocabulary by CEFR level (A1–C2) and letter,
with a date-based daily learning log, spaced review, search, and full light/dark
theming.

**Stack (mandated by `Mandatory_Technology_Stack_Implementation Rules,md`):**
React 18 · TypeScript · Vite · Tailwind CSS v4 · Radix UI (shadcn-pattern
primitives) · Lucide React · React Router · Zustand · date-fns (+ @date-fns/tz)
· React Hook Form + Zod.

## Run it

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5173
```

Other scripts: `npm run build` (typecheck + production bundle in `dist/`),
`npm run preview` (serve the built bundle).

On first visit a short onboarding creates your local account (name, support
language, first target language). **Settings → Learning → Load demo data** seeds
eight sample German words if you want to look around before adding real ones.
The previous vanilla-JS implementation is preserved under `legacy-vanilla/` for
reference only — the active app is the React one in `src/`.

## Architecture

```
index.html                  Vite entry, theme pre-paint
src/
├── main.tsx / App.tsx      bootstrap, HashRouter routes, auth gate, Toaster
├── index.css               Tailwind v4 + design tokens (light/dark from spec)
├── config/languages.ts     language catalog: alphabets + collation per language
├── types/                  domain entities (spec §12)
├── lib/i18n/               LocalizationProvider: Blocks Localization via the SDK
│                           (t() = cloud dict → build-time English defaults → fallback → key)
├── utils/                  cn, date-fns timezone-safe dates, srs schedule, format
├── services/
│   ├── blocks-data.ts      Blocks Data Gateway access layer (SDK collections,
│   │                       row mapping; owner-only RLS lives in rules.json)
│   ├── storage.ts          legacy StorageAdapter seam (unused for domain data)
│   └── db.ts               the only module that knows the schema; delegates
│                           to blocks-data
├── store/
│   ├── useAppStore.ts      Zustand: profile/settings/languages/words/reviews/…
│   └── useUiStore.ts       ephemeral UI state (review session layer)
├── hooks/                  useTheme, useStudyTracker, useLevelSummaries
├── components/
│   ├── ui/                 Radix-based primitives: Button, Input, Select, Dialog,
│   │                       DropdownMenu, Popover, Checkbox, Badge, Card, …
│   ├── layout/             AppLayout, Sidebar, Topbar, BottomNav
│   ├── common/             LanguageSwitcher, NotificationsPanel, ProfileMenu,
│   │                       ConfirmDialog
│   └── learning/           LetterGrid, DailyAccordion, WordCard, WordFormDialog,
│                           ReviewSession
└── pages/                  Overview, LevelPage, LetterPage, ReviewPage, SearchPage,
                            NotificationsPage, SettingsPage, WelcomePage, NotFoundPage
```

### Key decisions

- **State.** One Zustand store owns all persisted-domain state; components
  subscribe with selectors, and every mutation flows through `services/db` —
  no event bus needed, React re-renders do the fan-out. Settings keeps its own
  form state so background updates never wipe unsaved edits.
- **Persistence.** `services/db.ts` → `services/blocks-data.ts` → the SELISE
  Blocks Data Gateway: hosted OIDC login (IAM session cookie is the source of
  truth), 10 schemas with owner-only RLS policies (`blocks/data/rules.json`),
  and Localization-driven UI strings. `services/storage.ts` remains as a
  legacy seam but no longer stores domain data.
- **Forms.** React Hook Form + Zod schema on the word dialog (required fields,
  difficulty enum, letter/level validation) with inline `role="alert"` errors.
- **Dates.** Stored as `'YYYY-MM-DD'` computed with `@date-fns/tz` in the
  learner's IANA timezone; formatted with date-fns locales (bn, hi, es, ar, de…).
  The daily accordion derives from grouping words by `learningDate` — duplicate
  day rows are impossible by construction.
- **i18n via Blocks Localization.** The interface language (Topbar globe switcher)
  comes from the tenant's configured cultures; dictionaries live in the
  `common` module (`blocks/localization/common.<culture>.json`, authored with
  `blocks localization *` and pushed/verified with `localization pull`). A
  missing key or a failed load degrades to the build-time English defaults in
  `src/lib/i18n/dictionary.ts` (regenerate: `node scripts/gen-i18n-dictionary.mjs`) —
  the UI never shows raw keys.
- **Language-aware alphabets.** German ships A–Z plus Ä Ö Ü ß (learner order),
  Spanish inserts Ñ, Bengali ships its full script alphabet. Letter keys are the
  native characters, percent-encoded in routes, validated against config — bad
  URLs land on a proper not-found page.
- **Honest metrics.** Streak from activity dates, queue from due dates /
  forgotten flags / difficulty, study time from a real visibility-aware tracker.
  Level percentages appear only when you set a target; CEFR progress is labelled
  personal vocabulary progress, never an official assessment.
- **No direct DOM manipulation** (rule 7): UI is declarative JSX; the only
  imperative DOM access is `scrollIntoView` through React refs for the search
  deep-link highlight.

### Accessibility

Semantic landmarks, `aria-expanded`/`aria-controls` on every accordion, Radix
focus management in dialogs/menus, keyboard shortcuts in review sessions
(Space reveals, 1–4 rate), visible focus rings, ≥44px touch targets,
difficulty/status always icon + text (never color alone), and
`prefers-reduced-motion` respected.

### Verified

Migrated and verified live in the browser (Playwright): onboarding → add/edit/
delete word with validation → date accordion → review session with correct SRS
math (Again→due today + streak reset, Good→+3d) → search with match highlighting
and deep-link flash → theme switch persisted → language switch to Bengali with
data isolation → mobile drawer + bottom nav. `tsc --noEmit` clean; production
build passes; zero console errors.
