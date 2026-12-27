# Multi-Organization Membership, Coach Rosters & Goals — Product Decisions (OHT-44 / J9)

This document records the confirmed product, privacy, UX, and delivery decisions for Epic **OHT-33** (`J9 / OHT-44`, `J10 / OHT-48`, `J11 / OHT-51`), resolving the open questions in [OHT-44](https://fadelsevendev.atlassian.net/browse/OHT-44) and Section 6 of [gap-analysis.md](./gap-analysis.md).

- **Decision owner**: Jeffry Elkhazen
- **Date**: 2026-12-27
- **Status**: Confirmed & locked before implementation

---

## Summary of Decisions

| #   | Question                                              | Decision                                                                                                                                                    |
| :-- | :---------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Coach visibility of assigned work & `ORG_ADMIN` scope | Coaches always see goals/habits they assigned; personal items stay private unless shared; `ORG_ADMIN` stays limited to `k >= 5` anonymous org aggregates.   |
| Q2  | Sharing scope granularity & `FULL_HABITS`             | Sharing is chosen **per coach** (not org-wide) and offers `NONE`, `SUMMARY_ONLY`, and `FULL_HABITS`.                                                        |
| Q3  | Offboarding / coach change lifecycle                  | Archive assigned habits immediately (member may keep a personal copy); revoke live coach access immediately; coach keeps read-only history up to departure. |
| Q4  | Unified `/today` across organizations & RLS           | One unified `/today` checklist across Personal + all joined orgs, backed by verified member self-read RLS across active `OrganizationMembership` rows.      |
| Q5  | Optional Coach & AI features for J11 (`OHT-51`)       | **All four approved**: Needs Attention list, coach approval of AI habit adjustments, reusable goal templates, and AI draft habits (Coach Co-Pilot).         |
| Q6  | Build order                                           | **J9** (decisions + memberships) → **J10** (rosters, goals & per-coach sharing) → **J11** (coach tools + unified `/today`).                                 |

---

## Detailed Answers

### Q1 — Coach Visibility & Org Admin Scope (Two-Tier Privacy Model)

> **Question**: Can a coach always see goals and habits they assigned? Do admins stay limited to `k >= 5` anonymous numbers?

**Answer: Yes to both.**

- **Coach-assigned goals and habits** (`organizationId` + `coachId`) are inherently visible to the assigning coach upon assignment/enrollment — no separate sharing toggle is required for work prescribed by that coach.
- **Personal goals and habits** remain strictly private by default. A coach can see personal habits/metrics **only** at the sharing level explicitly granted by the member to that coach (see Q2).
- **Other coaches** inside the same organization (or in other organizations) never see goals, habits, or metrics belonging to members outside their roster or assigned by another coach.
- **`ORG_ADMIN`** remains limited to organization operations (memberships, invites, coach roster assignment, settings) and `k >= 5` anonymized organization-wide aggregates. Admins do not get individual member drill-downs.

---

### Q2 — Per-Coach Sharing & `FULL_HABITS`

> **Question**: Is sharing chosen per coach, and do we offer `FULL_HABITS`?

**Answer: Yes — per-coach sharing with `NONE`, `SUMMARY_ONLY`, and `FULL_HABITS`.**

- `SharingConsent` is configured **per coach** within an organization (not org-wide). A member working with two coaches can share at different levels with each.
- Available levels for a member's **personal** habits:
  - `NONE`: coach sees no personal habit data (only goals/habits that coach assigned).
  - `SUMMARY_ONLY`: coach sees high-level personal completion summaries (no individual personal habit titles or notes).
  - `FULL_HABITS`: coach sees individual personal habits and their completion status as well as summaries.
- Members manage each coach's sharing level on `/profile`.
- Withdrawing or lowering sharing takes effect on the very next request (enforced at both Layer 1 service queries and Layer 2 PostgreSQL RLS).
- Migration rule for J10: no existing member may end up sharing **more** after the migration than they did before it.

---

### Q3 — Member Offboarding & Coach Change Lifecycle

> **Question**: When a member leaves or changes coach: are assigned habits archived, can the member keep a personal copy, and does the coach keep read-only history up to that date?

**Answer: Archive assigned habits (with an option to keep a personal copy), revoke live access immediately, and keep read-only coach history up to the departure date.**

- **Assigned habits**: Coach-assigned habits (and linked coach-assigned goals) are **archived immediately** when the member leaves the organization or is unassigned from that coach.
- **Member continuity**: The member is offered the option to **keep a personal copy** in their Personal workspace (unlinked from the former organization/coach, starting cleanly under their personal scope).
- **Live access revocation**: Live coach access to the member (including any ongoing check-ins, personal habits, and active goal management) is **revoked immediately** on the next API request.
- **Historical record**: The coach retains **read-only historical metrics/data up to the departure/unassignment date** (nothing recorded after that timestamp is visible to the former coach).

---

### Q4 — Unified `/today` Across Organizations & RLS Strategy

> **Question**: Is Today one list across organizations, and how does RLS allow that read?

**Answer: Yes — `/today` is one unified checklist across Personal and all joined organizations, backed by a verified member self-read RLS policy.**

- **UX**: Members see all scheduled daily habits from their Personal workspace and every active organization in a single `/today` view, with clear **source badges** and filter pills (`All`, `Personal`, `Org · Coach`). Members can check in to any habit directly without switching workspaces.
- **Workspace switcher scope**: The sidebar workspace switcher governs org-scoped views — Coach Console (`/coach`), Org Admin (`/admin`), and per-organization Profile/Privacy/AI views.
- **Layer 2 RLS strategy**:
  - Extend the current single-`organizationId` `RESTRICTIVE` RLS policy to permit verified **member self-reads** across rows belonging to the caller's `userId` within their **active** `OrganizationMembership` rows.
  - Keep strict single-`organizationId` + `CoachMemberAssignment` isolation on **all** coach and org-admin queries.
  - Check-in mutations (`PUT /habits/:id/check-ins/:date`) continue to execute under the target habit's verified `organizationId` tenant context.

---

### Q5 — Optional Coach & AI Features Included in J11 (`OHT-51`)

> **Question**: Do we build goal templates, AI draft habits, coach approval of adjustments and the "Needs Attention" list, or leave them out?

**Answer: Build all four in J11 (`OHT-51`).**

1. **"Needs Attention" triage list** on `/coach`: Highlights roster members with missed streaks or `< 40%` adherence on coach-assigned goals, linking directly into the member detail view.
2. **Coach approval of AI habit adjustments**: When `adjustment-evaluator.ts` flags a struggling **coach-assigned** habit, route the proposed adjustment to the assigning coach for approval rather than letting it modify the prescribed plan directly.
3. **Reusable goal templates / coaching plans**: Allow coaches to author reusable goal + habit templates once and assign/clone them to individual members (or cohorts), then customize per member.
4. **AI draft habits (Coach Co-Pilot)**: Allow coaches to generate draft habits for a goal via the existing BullMQ + Ollama pipeline and edit them before assigning to a member.

---

### Q6 — Build Order

> **Question**: Is the build order right: memberships, then rosters and goals, then coach tools?

**Answer: Yes — follow the 3-stage Epic `OHT-33` rollout order (contracts & leakage tests first at each stage).**

1. **J9 (`OHT-44`) — Product decisions & multi-organization membership**
   - Record decisions (this document).
   - `OrganizationMembership` (`userId`, `organizationId`, `role`, `status`), migrating existing users and composite foreign keys.
   - Active organization on `Session`, enforced by guards and `withTenantContext`.
   - Existing users can accept an invite (keeping their personal workspace); members can leave an organization immediately.
   - Workspace switcher in the sidebar and organizations list on `/profile`.
   - Per-organization `UserProfile`, `AiWeeklyInsight` (unique per user, organization, and week), and AI jobs.
2. **J10 (`OHT-48`) — Coach rosters, goals linked to habits & per-coach sharing**
   - `CoachMemberAssignment` (`organizationId`, `coachId`, `memberId`), many-to-many. Invites record the coach; admins can assign members.
   - Scope coach dashboard, Program Insights, and coach RLS policies to the coach's own roster; admins keep org-wide `k >= 5` aggregates.
   - First-class `Goal` model (optional org/coach) + `Habit.goalId` and `Habit.coachId` with RLS; migrate existing profile goals.
   - Goal endpoints for members and coaches.
   - Per-coach `SharingConsent` including `FULL_HABITS`, manageable per coach on `/profile`.
3. **J11 (`OHT-51`) — Coach tools, goal progress & unified `/today`**
   - Coach Console: member roster, member detail (set goals, add habits, follow progress), "Needs Attention" list, reusable goal templates, AI draft habits, coach approval of habit adjustments.
   - `/goals` grouped into Personal and Coach-assigned with progress rolled up from linked habits and org/coach filters.
   - `/habits` showing life area, goal, and coach/source badges.
   - Unified cross-org `/today` with source badges, filters, and member self-read RLS.

Note: Independent parallel tracks already merged/owned by Fadel (`OHT-34`, `OHT-35`, `OHT-37`) and Yahya (`OHT-38`, `OHT-39`, `OHT-40`) handle RLS hardening for `LifeArea`/`OrganizationInvite`, scheduled Program Insights, private life areas, frequency schema cleanup, `/settings`, and splitting goals out of `/profile`.
