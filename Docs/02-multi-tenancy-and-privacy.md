# 2. Multi-Tenancy & Privacy Architecture

Multi-tenant isolation and member privacy form the primary security boundary of the platform. Coaches and admins must see anonymised, aggregated tenant trends—never individual habit entries or notes unless a member explicitly opts in.

---

## Tenant & Role Model

| Tenant Type | Allowed Roles | Visibility Rules |
| :--- | :--- | :--- |
| `personal` | `member` (self-owner) | Full access to own profile, habits, check-ins, and AI insights. |
| `organisation` | `member` | Full access to own data only. Can optionally toggle sharing consent with their tenant's coaches. |
| `organisation` | `coach`, `admin` | Access **only** to anonymised, tenant-wide aggregated metrics and AI Program Insights. Never sees individual check-ins or notes unless an active `sharing_consents` opt-in exists. |

---

## Defense-in-Depth Enforcement (3 Layers)

### Layer 1: JWT & Request Tenant Context
- Access tokens carry `sub` (user ID), `tid` (tenant ID), and `role`.
- Every authenticated request resolves an immutable `TenantContext` record from the validated JWT claims.
- `tenant_id` is **never** accepted from request bodies, route parameters, or query strings for scoping data access.

### Layer 2: PostgreSQL Row-Level Security (RLS)
- Every tenant-scoped table contains `tenant_id UUID NOT NULL`.
- At the start of each database transaction/unit of work, the API sets transaction-local session variables:
  - `SET LOCAL app.current_tenant_id = '<uuid>';`
  - `SET LOCAL app.current_user_id = '<uuid>';`
  - `SET LOCAL app.current_role = '<role>';`
- PostgreSQL RLS policies enforce two guarantees at the database level:
  1. **Tenant Isolation**: Cross-tenant reads and writes are impossible even if an application query omits a `WHERE tenant_id = ...` filter.
  2. **Role Isolation**: `coach` and `admin` roles are blocked by RLS from `SELECT`ing raw rows in `habits` or `habit_check_ins` unless a matching active `sharing_consents` record permits it.

### Layer 3: Aggregation & k-Anonymity Guardrails
- Coach/admin dashboard queries execute through dedicated aggregation queries or `SECURITY DEFINER` SQL views/functions that return only counts, averages, and bucketed distributions.
- **k-Anonymity Threshold (`k >= 5`)**: If a tenant has fewer than 5 active participants in a reporting window, granular score distributions and area breakdowns are suppressed with an `"Insufficient participants for anonymised breakdown"` response so coaches cannot infer an individual member's behaviour.
- **Zero-PII Coach AI Prompts**: Program Insights sends *only* aggregate percentages, participation rates, and period-over-period deltas to the AI provider—never member names, emails, job titles, notes, or individual habit rows.

---

## Member Sharing Consent

- Managed via the `sharing_consents` table (`scope`: `none | summary_only | full_habits`, plus `granted_at` and `revoked_at`).
- Default state for all members is `none` (private).
- Revoking consent sets `revoked_at` immediately, and subsequent coach requests/RLS checks stop surfacing shared details at once.
