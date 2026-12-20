# Web

Next.js 16 frontend on port 3000.

## Stack

- **UI:** [shadcn/ui](https://ui.shadcn.com/) on Radix + Tailwind CSS v4
- **Forms:** react-hook-form + Zod (schemas from `@repo/contracts`)
- **Data:** SWR
- **Toasts:** Sonner
- **Font:** Manrope

## Development

```bash
npm run dev          # Dev server
npm run build        # Production build
npm run lint         # ESLint
```

## Add UI components

```bash
npx shadcn@latest add button
npx shadcn@latest add dialog
```

The shadcn MCP server is also configured in [`.mcp.json`](../../.mcp.json) if you'd rather have your AI assistant install components directly.

## Structure

```
app/
  (authenticated)/  # Routes behind login
  auth/             # Magic-link verification callback
  login/            # Public login
components/
  ui/               # shadcn primitives (don't hand-edit)
  app-sidebar.tsx
  top-navbar.tsx
hooks/              # SWR data hooks (one per resource)
lib/                # api.ts, swr-provider, utils
proxy.ts            # Auth proxy (cookie checks + redirects)
```

## Conventions

See [`../../AGENTS.md`](../../AGENTS.md) for the full set. Highlights:

- Default to server components; opt in to `'use client'` only when needed.
- All API types come from `@repo/contracts`.
- Protected routes go under `app/(authenticated)/`.
- Form schemas are imported from `@repo/contracts` and passed to `zodResolver`.

## Shared app shell (Y1)

Every authenticated route uses the same 240px sidebar and navbar. The sidebar
collapses to icons on desktop and opens as a sheet on mobile. Navigation and page
titles live in `lib/navigation.ts`; add routes there rather than duplicating the
shell in feature pages.

| Role              | Main navigation                                             | Additional navigation |
| ----------------- | ----------------------------------------------------------- | --------------------- |
| MEMBER            | Today, Dashboard, Habits, AI Suggestions, Profile & Privacy | —                     |
| COACH / ORG_ADMIN | Same as MEMBER                                              | Coach Console         |
| SUPER_ADMIN       | Organizations                                               | —                     |

Account settings and sign out are in the avatar menu. Coach routes keep their
existing role guard, and organization status checks still wrap the shell. Hiding
a navigation item is not an API authorization check.

The navbar displays the current date in the user's saved IANA timezone, returned
by the shared `UserResponse` contract. The **New Habit** link navigates to
`/habits?new=1`; J5 should open its create dialog when `new=1` and clear that query
parameter when the dialog closes. Until J5, this route displays the habit stub.

## Cadence components and tokens

Import shared feature components directly from `components/cadence/`:

| Component       | Props                                                                    | Purpose                                                                |
| --------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `LifeAreaBadge` | `area`: `career`, `health`, `social`, or `learning`; optional `children` | Default label or custom content such as a focus nudge                  |
| `FrequencyPill` | `children`, optional `showIcon` (default `false`)                        | Compact schedule label; optional repeat icon                           |
| `StreakPill`    | `count`, optional `unit`: `days` or `weeks`, `compact`, `highlighted`    | Full or compact streak (`7 days` / `7d`); neutral or warm with a flame |
| `AiCard`        | `title`, `children`, optional `badge`, `action`, `footer`                | Coaching card with wrapping header actions and footer                  |
| `KpiCard`       | `label`, `value`, optional `description`, `icon`, `visual`, `children`   | Metric with an optional side visual and bottom content                 |
| `EmptyState`    | `title`, `description`, optional `icon`, `action`                        | Empty or upcoming feature content                                      |
| `PageHeader`    | `title`, optional `description`, `action`                                | Page heading and actions                                               |

All accept `className`. These components render presentation only: schedule,
streak, and score calculations belong to their API features. New pages should
remain Server Components unless they need client state or hooks.

`app/globals.css` owns the emerald brand, neutral surfaces, Manrope font aliases,
and 10–12px corner radii. Use `bg-primary`, `text-muted-foreground`, `border-border`,
and the `area-career`, `area-health`, `area-social`, and `area-learning` color
utilities. Existing starter and life-area token aliases remain available for
compatibility. Default life-area labels and badge classes are shared with the
login page through `components/brand/life-areas.ts`.

### AI Studio export coverage

The AI Studio export is a visual reference. **Y1's emerald palette, Manrope,
and 10–12px corners take precedence** over its navy palette and alternate fonts.
Its Vite server, bearer-token authentication, local DTOs, fixed dates, and Gemini
setup are not part of this app's implementation; follow the repository's Next.js,
NestJS, shared contracts, cookie sessions, and AI-provider architecture.

| Export pattern                                                  | Shared building block                                                                                              |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Sidebar, workspace label, account footer, repeated page toolbar | `AppSidebar`, `TopNavbar`, authenticated layout                                                                    |
| Area badges and “Focus nudge: Social · 42%”                     | `LifeAreaBadge`; `children` replaces the default label                                                             |
| Area selectors and chart accents                                | `LIFE_AREA_STYLES`: `key`, `label`, `dot`, `pill`, `border`, `ring`                                                |
| Schedule labels and compact/neutral streaks                     | `FrequencyPill`, `StreakPill`                                                                                      |
| Score with a ring; completion with a bar; area counts           | `KpiCard.visual` for a ring, `children` for a bar/counts; `label`, `value`, and `description` accept React content |
| Weekly insight, adjustment banner, program insight              | `AiCard` slots; use `className="to-social-container"` for the adjustment gradient                                  |
| Filters, dialogs, forms, charts, loading, toasts                | Installed shadcn primitives under `components/ui/`                                                                 |

Feature tickets supply their forms, data, analytics, charts, and action handlers.
Y1 provides their shared presentation without adding mock business data.

For example, a completion card and a weekly insight can compose existing pieces:

```tsx
<KpiCard label="Today's Progress" value="4 of 6" description="completed">
  <Progress value={67} aria-label="Today's completion" />
</KpiCard>

<AiCard
  title="AI Weekly Coaching Insight"
  badge={<LifeAreaBadge area="social">Focus nudge: Social · 42%</LifeAreaBadge>}
  action={<Button variant="outline">Refresh insight</Button>}
  footer="Based on your past 7 days."
>
  Small steps can help rebuild your social routine.
</AiCard>
```

Export spacing aliases (`p-page-margin`, `gap-gutter-lg`, `gap-section`),
font aliases (`font-title`, `font-label`), and named durations
(`duration-state-change`, `duration-surface-enter`, `duration-surface-exit`)
are available in `globals.css`. Use `ease-state-change` / `ease-surface-enter`
with the matching duration, and `motion-reduce:transition-none` where appropriate.

### Manual verification

1. Sign in using each seeded role. Check the navigation against the table above.
2. Visit `/today`, `/dashboard`, `/habits`, `/suggestions`, `/profile`,
   `/onboarding`, and `/coach` as an allowed user. Each has one shell.
3. Confirm members and super admins are redirected away from `/coach`; coaches
   and org admins can still use `/coach/invites`.
4. Collapse and expand the sidebar. At mobile width, open it, select a route,
   and confirm the sheet closes. Check keyboard navigation and icon tooltips.
5. Check the workspace badge, account menu, timezone, navbar date, and sign out.
   **New Habit** should navigate to `/habits?new=1` until J5 adds the dialog.
