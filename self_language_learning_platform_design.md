# Self Language Learning Platform — Product & UI/UX Design Specification

> **Purpose:** Build a polished, production-grade, responsive self-learning platform where a learner can organize vocabulary, meanings, example sentences, difficulty, and revision history by CEFR level, alphabet/letter, and learning date.

---

## 1. Product Vision

Create a personal language-learning workspace that makes daily vocabulary learning easy to organize and revisit. The interface should feel like a modern SaaS learning product: calm, focused, friendly, premium, and highly usable.

The platform must support multiple learning languages. The alphabet, letters, pronunciation guidance, and language-specific learning content must adapt to the selected language. Do not hardcode the German alphabet or assume every language uses A–Z.

### Core principles

1. **Daily-first learning:** Today's date is immediately visible, and a new daily learning section is created automatically.
2. **Alphabet-based organization:** Vocabulary is organized under a CEFR level and then a letter/sub-menu.
3. **Fast capture:** Adding a word, meaning, sentence, and difficulty should take very little effort.
4. **Honest progress:** Progress indicators must be calculated from real saved learning data.
5. **Revision-friendly:** Words marked difficult or frequently forgotten must be easy to find and review.
6. **Personal workspace:** Each learner's content and progress are private to their account.
7. **Language-aware:** Switching the target language updates its alphabet and learning context without mixing data.

---

## 2. Information Architecture

### Primary navigation

Use a persistent left sidebar on desktop and a compact drawer/bottom navigation pattern on mobile.

- **Overview**
- **A1**
- **A2**
- **B1**
- **B2**
- **C1**
- **C2**

The selected CEFR level expands to reveal its alphabet/letter sub-menu.

Example structure:

```text
Overview

A1
  A
  B
  C
  D
  ...
  Z

A2
  A
  B
  C
  ...

B1
  A
  B
  ...

B2
C1
C2
```

The alphabet must be loaded from the selected target language's configuration. For German, support the standard alphabet and language-specific characters such as Ä, Ö, Ü and ß where appropriate. Do not force these characters into an incorrect alphabetical order; use the language's configured collation/order.

### Navigation behavior

- Clicking a CEFR level opens its level landing page.
- Clicking a letter opens that level's letter page.
- Keep the current level and letter visually highlighted.
- Show a small count next to a letter indicating how many words the learner has saved there.
- Show a subtle completion indicator when the learner has completed the planned learning for that letter/date.
- Sidebar groups should expand/collapse and preserve their state during navigation.
- On mobile, use a drawer with the same hierarchy. Keep the current page title visible.

---

## 3. Global Application Shell

### Topbar

A fixed or sticky topbar should appear across authenticated pages.

**Left side**
- Sidebar toggle (when needed)
- Breadcrumbs, e.g. `A1 / A`
- Current page title or contextual label

**Right side**
- Target language switcher
- Notifications icon with unread indicator
- Theme toggle (Light / Dark / System)
- Profile avatar with dropdown

### Topbar interactions

**Language switcher**
- Display the active language with its flag or compact language mark and name.
- Dropdown lists configured learning languages.
- Include an “Add language” action if multi-language setup is supported.
- Switching languages changes the active language context, alphabet, and language-specific labels.
- Never delete or overwrite another language's learning data when switching.

**Notifications**
- Show a badge only when unread notifications exist.
- Dropdown/panel includes revision reminders, learning streak updates, and relevant system messages.
- Provide “Mark all as read” and an empty state.

**Theme**
- Support Light, Dark, and System modes.
- Persist the learner's selection.
- Ensure charts, borders, text, icons, and input states remain accessible in every theme.

**Profile menu**
- Avatar, display name, and email.
- Profile / Account settings.
- Learning preferences.
- Sign out.

---

## 4. Overview Page

The Overview is the learner's personal dashboard. It should answer: “What have I learned, what should I revise, and what should I do today?”

### Recommended layout

#### Welcome header
- Greeting based on local time.
- Active target language.
- Today's date, formatted according to locale.
- A concise motivational line, not exaggerated gamification.

#### Summary cards

Show four compact cards:

1. **Words learned** — total unique saved words for the active language.
2. **Words to review** — words due or marked for revision.
3. **Learning streak** — consecutive days with at least one learning activity.
4. **Study time** — total recorded study time, only if the app actually tracks it.

Each card should include a clear label, prominent value, small icon, and optional trend/context. Never show fabricated metrics.

#### Today's learning panel

- Display today's date.
- Show the number of words added today.
- Show a progress indicator based on the learner's actual daily goal, if configured.
- Primary action: **Continue today's learning**.
- If no words have been added, show a helpful empty state with **Add your first word**.

#### CEFR level progress

Display A1–C2 as a clean horizontal or grid-based progress overview. Each level can show:
- Level name
- Words saved
- Words marked as learned/mastered
- Progress percentage, calculated from a defined target if one exists

Do not imply official CEFR completion from vocabulary count alone. Label it as personal vocabulary progress.

#### Review queue

A list of words requiring attention:
- Frequently forgotten
- Difficult
- Due for revision
- Recently added but not yet reviewed

Each item should show the word, meaning, language, level, and a quick review action.

#### Recent activity

A chronological list of recent actions:
- Added a word
- Updated a meaning
- Added an example sentence
- Marked a word as learned
- Reviewed a word

---

## 5. CEFR Level Landing Pages (A1–C2)

Each level has its own page and independent content.

### Page header

- Level title, e.g. **A1 — Beginner**
- Short level description
- Active learning language
- Number of saved words in this level
- Personal progress indicator
- Optional daily goal summary

Use these CEFR descriptions as concise UI guidance:

| Level | Label | Description |
|---|---|---|
| A1 | Beginner | Basic everyday words and simple expressions |
| A2 | Elementary | Common phrases and familiar everyday topics |
| B1 | Intermediate | Communication about familiar situations and experiences |
| B2 | Upper Intermediate | More detailed communication and abstract topics |
| C1 | Advanced | Flexible, fluent use across complex contexts |
| C2 | Proficient | Precise, nuanced understanding and expression |

### Alphabet / letter grid

Present the language's letters in a responsive grid of clean letter tiles.

Each tile should include:
- Large letter
- Number of saved words
- Optional small completion indicator

Selecting a tile opens its dedicated letter page for that CEFR level.

---

## 6. Letter Pages — Main Learning Workspace

Every letter under every CEFR level must have its own page.

Examples:
- `/language/de/A1/A`
- `/language/de/A1/Ä`
- `/language/de/A2/B`

Use stable, URL-safe identifiers internally. Display the correct native letter to the learner.

### Page header

Show:
- Breadcrumb: `German / A1 / A`
- Letter as the main heading
- Short helper text, e.g. “Words beginning with A”
- Total words saved under this letter and level
- Add word button

### Dynamic daily rows

The central feature of the page is a date-based learning timeline.

- Automatically create or display a section for the current local date when the learner first opens or adds content to the page.
- Date must be dynamic, not hardcoded.
- Use the learner's configured timezone for date boundaries.
- A date section should be created only once per learner + language + level + letter + calendar date.
- Past dates remain available.
- New dates appear in descending order, with the newest date at the top.
- Do not create duplicate date rows on refresh or repeated visits.
- A date row should show the formatted date, word count, and a chevron icon.
- Clicking the chevron expands or minimizes the date section.
- Clicking the row header may also toggle it, except when the user clicks an interactive child control.
- Today's section should be expanded by default when it is first created. Older sections may be collapsed by default.
- Preserve expanded/collapsed state during the current session; optionally persist it per user.

### Example visual structure

```text
A1 / A

[A] Words beginning with A                       [+ Add word]

⌄  Thursday, 19 December 2026       5 words     Today
   ┌────────────────────────────────────────────────────┐
   │ der Apfel       apple / আপেল                       │
   │ Example: Ich esse einen Apfel.                     │
   │ [Easy] [Learned] [Edit] [More]                     │
   │                                                    │
   │ die Arbeit      work / কাজ                         │
   │ Example: Ich gehe zur Arbeit.                      │
   │ [Hard] [Forgot often] [Not learned] [Edit]         │
   └────────────────────────────────────────────────────┘

›  Wednesday, 18 December 2026         3 words
›  Tuesday, 17 December 2026           4 words
```

The date and weekday shown above are only an illustration. Always render the real date dynamically.

### Date section states

- **Expanded:** Chevron points down; word entries are visible.
- **Collapsed:** Chevron points right; only date summary is visible.
- **Empty today:** Show a friendly prompt and an Add word action.
- **Loading:** Use skeleton rows.
- **Error:** Show a concise error message and retry action.
- **Past date:** Keep the section accessible and editable unless the learner chooses an archive/read-only mode.

---

## 7. Add / Edit Word Experience

Use a polished modal or side drawer on desktop and a full-screen sheet on mobile. The form should be quick to complete and support keyboard use.

### Required and optional fields

| Field | Type | Rules |
|---|---|---|
| Word | Text input | Required; preserve original spelling and capitalization |
| Meaning | Text input or expandable textarea | Required; allow Bengali, English, or the learner's chosen support language |
| Example sentence | Textarea | Optional; sentence should be in the target language |
| Sentence translation | Textarea | Optional; meaning of the example sentence in the support language |
| Difficulty | Segmented control or radio options | Easy / Medium / Hard |
| Frequently forgotten | Checkbox | “I often forget this word” |
| Learning status | Select or segmented control | Not learned / Learning / Learned |
| Notes | Optional textarea | Personal note, pronunciation hint, grammar note |

### Form design

- Use clear labels; do not rely on placeholder text as the only label.
- Show the target language beside the Word and Example Sentence fields.
- Show the selected support language beside Meaning and Sentence Translation.
- Keep the primary action **Save word** clearly visible.
- Provide **Cancel** and a close icon.
- Validate required fields inline.
- Prevent accidental duplicate submission while saving.
- Show success feedback after the server confirms the save.
- On failure, retain entered data and show a useful error.
- Support editing and deleting existing words with a confirmation step for deletion.

### Difficulty and revision controls

Use three difficulty levels:
- **Easy** — learner understands and remembers it comfortably.
- **Medium** — learner needs some practice.
- **Hard** — learner struggles to remember or use it.

Also provide a separate checkbox:
- **I often forget this word**

Do not combine difficulty and forgetting into one field. A word can be Easy but frequently forgotten, or Hard but not frequently forgotten.

### Word card design

Each word should be displayed as a compact card or row containing:
- Word in prominent typography
- Meaning below or beside it
- Target-language example sentence
- Optional sentence translation
- Difficulty chip
- Frequently-forgotten marker when selected
- Learning status
- Edit action
- More menu for delete and other actions

Use color meaning consistently, but never communicate difficulty through color alone.

---

## 8. Word Review Experience

Provide a dedicated review experience accessible from Overview and relevant word cards.

### Review behavior

For each word:
1. Show the target-language word or optionally hide the meaning for recall practice.
2. Let the learner reveal the meaning.
3. Let the learner rate recall: **Again**, **Hard**, **Good**, or **Easy**.
4. Save the review result and last-reviewed date.
5. Update the next review date using a configurable spaced-repetition algorithm.

A simple initial schedule may be used, but keep it configurable and store review history. Do not claim that the schedule is scientifically optimal.

### Filters

Allow filtering by:
- CEFR level
- Letter
- Difficulty
- Frequently forgotten
- Learning status
- Due date

---

## 9. Search and Filtering

Provide a global search entry in the app shell or Overview.

Search across:
- Word
- Meaning
- Example sentence
- Notes

Filters:
- Language
- CEFR level
- Letter
- Difficulty
- Frequently forgotten
- Learning status
- Date added

Search results must link to the exact word and its learning location.

---

## 10. Visual Design System

### Design direction

**Style:** Modern educational SaaS, minimal but warm, premium, focused, and approachable.

Avoid:
- Childish classroom visuals
- Excessive gradients and glassmorphism
- Oversized empty hero areas
- Too many colorful cards
- Dense, spreadsheet-like layouts
- Random icon styles
- Unnecessary animations
- Fake analytics or decorative metrics

Prefer:
- Clear information hierarchy
- Consistent spacing
- Soft neutral surfaces
- One primary accent color
- Restrained semantic colors
- Subtle borders and shadows
- Clean typography
- Compact but comfortable learning cards

### Suggested color tokens

Use design tokens so themes can be changed centrally.

**Light theme**
- App background: `#F7F8FA`
- Main surface: `#FFFFFF`
- Secondary surface: `#F1F3F6`
- Primary text: `#17202A`
- Secondary text: `#667085`
- Border: `#E5E7EB`
- Primary accent: `#5B5CE2`
- Success: `#16845B`
- Warning: `#B7791F`
- Danger: `#D64545`

**Dark theme**
- App background: `#101218`
- Main surface: `#181B24`
- Secondary surface: `#222633`
- Primary text: `#F3F4F6`
- Secondary text: `#A5ADBB`
- Border: `#303644`
- Primary accent: `#8989FF`
- Success: `#42B883`
- Warning: `#E5B45B`
- Danger: `#F07878`

Check contrast before shipping. These are starting tokens, not a substitute for accessibility testing.

### Typography

Use a readable modern sans-serif such as Inter, Geist, or an equivalent system font.

- Page title: 24–30px desktop; 22–26px mobile
- Section title: 16–20px
- Word title: 18–22px
- Body: 14–16px
- Metadata: 12–13px

Support Unicode and language-specific characters correctly. Avoid font choices that render diacritics poorly.

### Spacing and shape

- Use a consistent 4px or 8px spacing scale.
- Sidebar width: approximately 248–272px on desktop.
- Topbar height: approximately 64–72px.
- Content max width: approximately 1200–1360px.
- Card radius: 12–16px.
- Inputs and buttons: 8–12px radius.
- Use subtle shadows only where elevation is meaningful.

### Icons

Use one consistent icon library, preferably Lucide. Use recognizable icons:
- ChevronDown / ChevronRight for date accordion
- Plus for Add word
- Search for search
- Bell for notifications
- Sun / Moon / Monitor for theme
- User / Settings / LogOut for profile menu
- BookOpen for learning
- RotateCcw for review
- CheckCircle for learned status

All icon-only buttons must have accessible labels and tooltips.

---

## 11. Responsive Behavior

### Desktop (≥ 1024px)
- Persistent left sidebar.
- Full topbar.
- Main content centered with a readable max width.
- Date sections and word cards use available width efficiently.

### Tablet (768px–1023px)
- Collapsible sidebar.
- Compact topbar.
- Two-column dashboard cards where space permits.
- Letter grid adapts to available width.

### Mobile (< 768px)
- Sidebar becomes a drawer or compact navigation sheet.
- Topbar keeps essential controls accessible.
- Avoid horizontal scrolling.
- Use full-screen Add/Edit Word sheet.
- Date accordion headers remain easy to tap.
- Word cards stack vertically.
- Use touch targets of at least 44×44px.
- Consider a bottom navigation for Overview and primary navigation, but do not duplicate every sidebar item if it creates clutter.

---

## 12. Data Model and Persistence

Use a relational or document model that preserves ownership and relationships. The following is a conceptual model; adapt it to the existing backend and framework.

### Entities

**User**
- `id`
- `displayName`
- `email`
- `avatarUrl`
- `timezone`
- `preferredSupportLanguage`
- `themePreference`
- `createdAt`
- `updatedAt`

**LearningLanguage**
- `id`
- `userId`
- `languageCode` (e.g. `de`, `en`, `fr`)
- `languageName`
- `alphabetConfig`
- `isActive`
- `createdAt`

**LearningWord**
- `id`
- `userId`
- `learningLanguageId`
- `cefrLevel` (`A1`–`C2`)
- `letterKey`
- `word`
- `meaning`
- `exampleSentence`
- `sentenceTranslation`
- `difficulty` (`easy`, `medium`, `hard`)
- `isFrequentlyForgotten`
- `learningStatus` (`not_learned`, `learning`, `learned`)
- `notes`
- `learningDate` (local calendar date represented safely)
- `createdAt`
- `updatedAt`

**WordReview**
- `id`
- `userId`
- `wordId`
- `recallRating` (`again`, `hard`, `good`, `easy`)
- `reviewedAt`
- `nextReviewAt`
- `createdAt`

**Notification**
- `id`
- `userId`
- `type`
- `title`
- `message`
- `isRead`
- `createdAt`

### Important data rules

- Every user-owned record must be scoped by `userId`.
- Store timestamps in UTC and derive display dates using the user's timezone.
- Store `learningDate` as a date-only value or equivalent timezone-safe representation.
- Use a unique constraint or idempotent upsert for the daily grouping key: user + learning language + CEFR level + letter + learning date.
- The date accordion can be derived by grouping words by `learningDate`; a separate date table is optional unless daily goals or empty-day records require it.
- Validate CEFR level and letter against the selected language configuration.
- Do not silently move a word to a different date when it is edited.
- Store the original target-language word and sentence without automatic translation or spelling changes.
- Support Unicode normalization and case-aware search.
- Add pagination or virtualization when a letter has many words.

---

## 13. Suggested Routes

Use routes similar to the following, adapting to the framework:

```text
/
 /overview
 /language/:languageCode/:level
 /language/:languageCode/:level/:letter
 /review
 /search
 /notifications
 /settings/profile
 /settings/learning
```

Examples:

```text
/language/de/A1
/language/de/A1/A
/language/de/A1/Ä
/language/en/B1/S
```

Routes must be shareable and refresh-safe. Validate route parameters and handle unsupported language, level, or letter values with a proper not-found state.

---

## 14. Functional Requirements

The implementation is not complete until all of these work:

### Navigation
- [ ] Overview opens correctly.
- [ ] A1–C2 each have their own landing page.
- [ ] Each level shows the correct alphabet for the active language.
- [ ] Each letter opens its own page.
- [ ] Current navigation state is highlighted.
- [ ] Browser back/forward navigation works.

### Daily learning
- [ ] Current date is generated dynamically using the learner's timezone.
- [ ] Daily sections do not duplicate on refresh or repeated visits.
- [ ] New words are assigned to the intended learning date.
- [ ] Dates are sorted newest first.
- [ ] Chevron expands and collapses each date section.
- [ ] Empty, loading, and error states are implemented.

### Word management
- [ ] Learner can add a word with meaning.
- [ ] Learner can add a target-language example sentence.
- [ ] Learner can add sentence translation.
- [ ] Learner can select Easy, Medium, or Hard.
- [ ] Learner can toggle “I often forget this word”.
- [ ] Learner can set learning status.
- [ ] Learner can edit and delete a word.
- [ ] Validation and save feedback work correctly.
- [ ] Data remains after refresh and re-login.

### Overview and review
- [ ] Dashboard counts are calculated from saved data.
- [ ] Review queue filters the correct words.
- [ ] Review actions update review history.
- [ ] Search finds words and meanings.
- [ ] Progress indicators reflect actual saved records.

### Global UI
- [ ] Language switching does not mix language data.
- [ ] Theme selection persists.
- [ ] Profile menu works.
- [ ] Notification panel works.
- [ ] Responsive layouts work on desktop, tablet, and mobile.
- [ ] All controls have accessible labels and keyboard support.

---

## 15. Accessibility and UX Quality

- Meet WCAG 2.2 AA contrast targets where practical.
- Use semantic headings and landmarks.
- All forms must have persistent labels.
- Every interactive element must be keyboard accessible.
- Accordion buttons must expose `aria-expanded` and a relationship to their panel.
- Focus indicators must be visible.
- Do not use color as the only way to communicate difficulty or status.
- Respect reduced-motion preferences.
- Provide clear feedback for save, update, delete, and review actions.
- Confirm destructive actions.
- Use helpful empty states rather than blank panels.
- Keep error messages actionable and understandable.

---

## 16. Technical and Production Expectations

- First inspect the existing repository, framework, routes, components, styling system, and backend before changing anything.
- Reuse existing architecture and conventions where reasonable.
- Do not replace the current stack or introduce unnecessary dependencies.
- Build reusable components for the sidebar, topbar, letter grid, date accordion, word card, word form, review queue, and dashboard cards.
- Separate UI state from persisted server data.
- Use robust loading, error, empty, and success states.
- Validate input on both client and server.
- Enforce authentication and user-level authorization on all private data endpoints.
- Never rely only on client-side filtering for data privacy.
- Prevent duplicate saves and handle network retries safely.
- Use optimistic updates only where rollback is implemented.
- Add automated tests for core flows.
- Avoid fake buttons, dead links, placeholder metrics, and interactions that only look functional.
- Do not populate the production UI with hardcoded sample data. If demo data is needed, isolate it in an explicit demo/seed mode.
- Keep the application fast and usable with large vocabulary collections.

### Recommended component breakdown

```text
AppShell
├── Sidebar
│   ├── OverviewNavItem
│   └── CefrLevelNavGroup
│       └── AlphabetSubMenu
├── Topbar
│   ├── Breadcrumbs
│   ├── LanguageSwitcher
│   ├── NotificationMenu
│   ├── ThemeToggle
│   └── ProfileMenu
└── MainContent
    ├── OverviewPage
    │   ├── WelcomeHeader
    │   ├── SummaryCards
    │   ├── TodayLearningPanel
    │   ├── CefrProgress
    │   ├── ReviewQueue
    │   └── RecentActivity
    ├── LevelPage
    │   └── LetterGrid
    └── LetterPage
        ├── LetterPageHeader
        ├── DailyAccordionList
        │   └── DailyAccordion
        │       └── WordCardList
        │           └── WordCard
        └── WordFormModal
```

---

## 17. Suggested Build Phases

### Phase 1 — Core learning workspace
- App shell, sidebar, topbar
- Language configuration and switching
- Overview
- CEFR level pages
- Dynamic alphabet/letter pages
- Date-based accordion
- Add/edit/delete word
- Difficulty, forgotten flag, example sentence
- Persistent storage and authentication

### Phase 2 — Learning intelligence
- Review queue
- Spaced-repetition scheduling
- Search and filters
- Learning progress and streaks
- Notifications

### Phase 3 — Polish and scale
- Import/export vocabulary
- Bulk word entry
- Keyboard shortcuts
- PWA/offline support if required
- More detailed analytics
- Additional language-specific learning tools

Do not build Phase 3 features before the core daily learning workflow is reliable.

---

## 18. Final Design Acceptance Criteria

The finished product should look and behave like a real, carefully designed learning SaaS product—not a generic admin dashboard.

A learner must be able to:

1. Open the app and understand their learning progress from Overview.
2. Select a language and navigate to any CEFR level.
3. Open a letter-specific learning page.
4. See today's date section created dynamically and safely.
5. Expand or collapse date sections using a clear chevron.
6. Add a word, its meaning, a sentence in the target language, and its translation.
7. Mark the word Easy, Medium, or Hard and separately mark it as frequently forgotten.
8. Return on another day and find previous learning dates and words intact.
9. Review difficult and frequently forgotten words.
10. Use the entire experience comfortably on desktop and mobile, in both light and dark themes.

**Design priority:** Make the daily word-entry and revision experience exceptionally clear and frictionless. The date accordion and word cards are the heart of this product; give them the strongest interaction design and implementation quality.
