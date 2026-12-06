# 7. UI Design Prompts (Google Stitch)

Copy-paste prompts tailored for **Google Stitch**, aligned with the **Cadence** multi-tenant architecture and the `bootcamp-starter` Tailwind CSS v4 + shadcn/ui design tokens.

> **Usage Tip**: Paste **Step 1 (Master Prompt)** first to establish the design system, colour-coded life areas, and layout shell. Then paste each **Step 2 (Follow-up Screen Prompt)** one by one inside the same Stitch project for visual consistency across all screens.

---

## Step 1: Master Prompt (Design System + Member Dashboard)

```text
Design a modern, calm, desktop web SaaS application for "Cadence", a multi-tenant AI-coached habit tracking platform organised by 4 colour-coded life areas.

Visual Style & Design System:
- Aesthetic: Clean, calm wellbeing & productivity SaaS (inspired by Linear, Notion, and Apple Health), built on Tailwind v4 & shadcn/ui tokens.
- Theme: Light mode with soft neutral sidebar (#FAFAFA), clean canvas (#FFFFFF / #F8FAFC), crisp white cards (#FFFFFF), subtle 1px borders (#E9EAEC), dark slate text (#111827), muted secondary text (#687588), primary brand emerald (#27A376) for primary CTAs and active states, generous whitespace, 10px–12px card radius.
- Typography: Clean geometric sans-serif (Manrope), tabular numbers for metrics and streaks.
- Colour-coded Life Areas (use consistently across badges, progress rings, charts, and accents):
  - Career: #3B82F6 (Blue)
  - Health: #10B981 (Emerald)
  - Social: #F59E0B (Amber)
  - Learning: #8B5CF6 (Violet)
- AI Coaching elements: Soft subtle gradient/tinted card with a minimal sparkle icon to distinguish AI insights from user data without feeling loud.

Layout Shell:
- Left collapsible sidebar (240px) with "Cadence" brand logo, organization workspace badge ("Personal Workspace" or organisation name), navigation links: Today, Dashboard (active), Habits, AI Suggestions, Profile & Privacy, plus a bottom user avatar/timezone indicator.
- Top header bar with page title, current date, and primary "+ New Habit" button.

Main Content — Member Dashboard Screen:
1. Top KPI Row (4 cards):
   - Overall Score (0–100 circular progress ring, e.g., 78/100)
   - Current Streak (e.g., "12 days" with flame icon + "Best: 21 days")
   - Today's Progress (e.g., "4 of 6 completed")
   - Active Habits count grouped by 4 coloured dots
2. AI Weekly Insight Banner Card (full-width):
   - Sparkle badge "AI Weekly Coaching Insight · Past 7 Days"
   - Highlighted pill showing the weakest life area (e.g., "Focus nudge: Social · 42%")
   - A concise, encouraging 3-line coaching paragraph nudging the user toward small wins in Social, with a subtle "Refresh insight" button.
3. Two-Column Analytics Row:
   - Left card: "Weekly Completion by Life Area" — 4 horizontal progress bars colour-coded for Career (85%), Health (78%), Learning (70%), Social (42%).
   - Right card: "30-Day Activity Heatmap" — clean GitHub-style 30-day grid with 5 intensity levels, legend (Less -> More), and hover tooltip preview showing date and "5/6 habits completed".
```

---

## Step 2: Follow-up Screen Prompts

### Screen 2 — Today Check-in, Per-Day History & AI Habit Adjustment

```text
Using the exact same Cadence sidebar, design system, and colour-coded life areas, design the "Today" Daily Check-in & History screen.

Header:
- Date switcher in the center (< Prev | "Today, Dec 4" with calendar date picker | Next >) so users can browse per-day history.
- Summary pill showing "4 of 6 scheduled completed".

Inline AI Habit Adjustment Banner (at top, dismissible):
- Subtle amber/violet-tinted coaching card: "AI Habit Adjustment Suggestion"
- Explains: "You've missed 'Read 30 pages before bed' 3 times this week. Want to switch to an easier version?"
- Shows proposed micro-habit: "Read 10 pages before bed · Weekdays" with a one-line rationale based on current stress and sleep levels.
- Two clear actions: primary "Accept Easier Habit" button and ghost "Dismiss" button.

Main Body — Habits Grouped by Colour-Coded Life Area:
- 4 collapsible sections: Career (#3B82F6), Health (#10B981), Social (#F59E0B), Learning (#8B5CF6), each with its coloured accent bar and area completion count (e.g. "2/2").
- Each habit row contains: large tactile checkbox, habit title, frequency pill ("Daily", "Weekdays", "3x / week", "Mon, Wed, Fri"), current streak pill ("7d"), optional note icon/preview, and quick edit menu.
- Completed rows have subtle strikethrough and soft green checkmark state.
```

### Screen 3 — AI Habit Recommendations

```text
Using the exact same Cadence design system and layout shell, design the "AI Suggestions" (Habit Recommendations) screen.

Top Header:
- Title: "Personalised Habit Suggestions"
- Subtitle: "Tailored to your goals, stress level, and role. Suggestions auto-refresh whenever your profile changes."
- Right side: subtle status pill showing a spinning sparkle or check ("Synced with your profile" / "Refreshing suggestions...") and a secondary "Refresh Now" button.

Filter Tabs:
- Segmented tabs for All Areas, Career (#3B82F6), Health (#10B981), Social (#F59E0B), Learning (#8B5CF6), with badge counts (3–5 suggestions per area).

Card Grid (2 columns):
- Each recommendation card has:
  - Coloured life area pill + suggested frequency pill (e.g., "Weekdays" or "3x/week")
  - Clear habit title (e.g., "10-minute post-lunch walk without phone")
  - One-line AI rationale in muted italic/clean text (e.g., "Lowers afternoon stress (7/10) without cutting into your sleep window.")
  - Footer with one-tap primary button "+ Accept Habit" and subtle "Dismiss" icon/text button.
- Include one card in an "Accepted ✓" toast/confirmation state to show the one-tap interaction.
```

### Screen 4 — Onboarding Wizard & Profile / Privacy Settings

```text
Using the exact same Cadence design system, design two clean views (or a tabbed Profile & Onboarding layout):

1. Onboarding Card (centered, max-width 640px, step indicator "Step 2 of 3"):
   - Captures:
     - Date of Birth (date picker input)
     - Job Title / Role (text input, e.g., "Product Designer")
     - Personal Goals (multi-select selectable chips + custom input, e.g., "Reduce burnout", "Get promoted", "Read more", "Improve sleep")
     - Stress Level (interactive 1–10 segmented slider with colour shift from calm green to amber/coral)
     - Average Sleep Hours (slider/numeric input, e.g., "6.5 hrs")
     - Timezone selector (auto-detected IANA timezone, e.g., "Africa/Johannesburg")
   - Small info callout: "Updating your job, goals, or stress level automatically refreshes your AI habit suggestions."
   - Primary CTA: "Save & Generate My Habits".

2. Privacy & Coach Sharing Card (for organisation members):
   - Shield icon + title "Coach Visibility & Privacy"
   - Clear explanation: "Your habits and check-ins are private by default. Organisation coaches only see anonymised group trends."
   - Radio/toggle options: "Private (Default — Recommended)" vs. "Share Weekly Summary with My Coach".
```

### Screen 5 — Habits CRUD & Archive Management

```text
Using the exact same Cadence design system and layout shell, design the "Habits" management screen with an open "Create / Edit Habit" modal overlay.

Background Screen:
- Filter bar: Active / Archived tabs, Life Area filter pills (Career, Health, Social, Learning), search input, and "+ New Habit" primary button.
- Clean table/list of habits showing colour dot, title, frequency pill, current streak, notes preview, subtle "Adapted from AI" badge on adjusted habits, and Edit / Archive action buttons.

Open Modal ("Create Habit"):
- Fields: Habit Title, Life Area selector (4 colour-coded radio cards), Frequency selector tabs ("Daily", "Weekdays", "Custom Days" with Mon–Sun pill toggles, "X per Week" numeric stepper), Notes textarea.
- Footer: Cancel button, subtle "Archive Habit" link (when editing), and primary "Save Habit" button.
```

### Screen 6 — Coach / Admin Console (Multi-Tenant Anonymised View)

```text
Using the same Cadence design system, design the "Coach & Admin Console" for an organisation (e.g., "TechCorp Wellbeing Program").

Sidebar difference:
- Role badge: "Coach Console" with navigation items: Program Overview (active), Program Insights, Team Invites, Settings.

Top Privacy Banner (calm blue/slate info bar):
- Lock/shield icon: "Privacy Protected — Showing anonymised, aggregated organisation metrics only. Individual habit entries are never displayed unless explicitly shared by a member."

Main Content:
1. KPI Strip (4 cards):
   - Active Members (e.g., "42 / 50 members")
   - 7-Day Participation Rate (e.g., "84%", "+6% vs last week")
   - Organisation Average Score (e.g., "73 / 100")
   - Most Improved Area ("Health +11%")
2. AI Program Insights Card (prominent executive card):
   - Sparkle icon: "AI Program Insights · Organisation Trends"
   - Clean 3-bullet markdown summary of group-wide trends (e.g., strong Career/Health adoption, dip in Social engagement mid-week, coaching recommendation for team-wide micro-breaks).
   - Footer note: "Generated from anonymised aggregate metrics only (zero PII)" + "Generate Summary" button.
3. Two-Column Analytics Row:
   - Left card: "Average Weekly Completion by Life Area" (4 colour-coded bar chart comparing this week vs. last week).
   - Right card: "30-Day Organisation Trendline" (smooth area line chart).
4. Bottom Row:
   - "Member Score Distribution" histogram with 4 buckets (0–25%, 26–50%, 51–75%, 76–100%) and a small footnote: "k-anonymity enforced (minimum 5 active members required for breakdowns)".
   - Compact "Shared With You (Opt-in)" card showing only 2 members who explicitly enabled sharing, with an empty-state note for privacy.
```

### Screen 7 — Auth (Passwordless Magic-Link Sign In, Personal Sign Up & Organisation Setup)

```text
Using the same calm wellbeing SaaS design system for "Cadence", design a split-screen Passwordless Magic-Link Authentication page (no password inputs).

Left Panel (subtle emerald-tinted gradient + preview):
- Brand logo "Cadence" & tagline: "Build balanced habits across Career, Health, Social, and Learning — guided by private AI coaching."
- Clean visual preview cards showing the 4 colour-coded life area pills and a sample AI Weekly Insight card.

Right Panel (Auth Card):
- Mode switcher tabs: "Sign In", "Personal Sign Up", and "Organisation Setup".
- Passwordless fields (no password field anywhere):
  - "Sign In": Work or personal Email input.
  - "Personal Sign Up": Full Name + Email input.
  - "Organisation Setup": Full Name + Email + Organisation Name + optional Website input (noting pending super-admin approval).
- Primary CTA button: "Send Magic Link".
- Include a clean post-submit confirmation state card: mail icon, "Check your email", "We sent a 15-minute sign-in link to you@example.com", and a subtle "Resend link" action.
- Subtle link below: "Have an organisation invite link? Join your team".
```
