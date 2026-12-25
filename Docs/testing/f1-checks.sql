-- F1 (OHT-8) database checks. Read-only: every write runs inside BEGIN ... ROLLBACK.
-- Run from the repo root (see Docs/testing/F1-manual-check.md, step 3).

\echo '--- 1. tables per schema'
SELECT table_schema, count(*) AS tables FROM information_schema.tables
WHERE table_schema IN ('public','private') AND table_type='BASE TABLE' GROUP BY 1 ORDER BY 1;
\echo '--- 2. enums'
SELECT t.typname AS enum, string_agg(e.enumlabel, ', ' ORDER BY e.enumsortorder) AS "values"
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid GROUP BY t.typname ORDER BY 1;
\echo '--- 3. users by role'
SELECT role, count(*) FROM "User" GROUP BY role ORDER BY role;
\echo '--- 4. orgs'
SELECT o.name, o.type, o.status, o.slug, u.email AS created_by,
  (SELECT count(*) FROM "LifeArea" la WHERE la."organizationId" = o.id) AS life_areas
FROM "Organization" o JOIN "User" u ON u.id = o."createdById" ORDER BY o.type, o.name;
\echo '--- 5. life areas of one org'
SELECT la.key, la.name, la."colorHex", la."sortOrder", la."isDefault", la."userId"
FROM "LifeArea" la JOIN "Organization" o ON o.id = la."organizationId"
WHERE o.name = 'TechCorp Wellbeing Program' ORDER BY la."sortOrder";
\echo '--- 6. delete rules'
SELECT conrelid::regclass AS "table", conname AS foreign_key,
  CASE confdeltype WHEN 'c' THEN 'CASCADE' WHEN 'r' THEN 'RESTRICT' WHEN 'a' THEN 'NO ACTION' WHEN 'n' THEN 'SET NULL' END AS on_delete
FROM pg_constraint WHERE contype = 'f' AND connamespace IN ('public'::regnamespace, 'private'::regnamespace) ORDER BY 1, 2;
\echo '--- T1 cross-tenant habit (expect FK error)'
BEGIN;
INSERT INTO "Habit" (id, "organizationId", "userId", "lifeAreaId", title, "updatedAt")
SELECT gen_random_uuid()::text, u."organizationId", u.id, la.id, 'Cross-tenant test', now()
FROM "User" u, "LifeArea" la JOIN "Organization" o ON o.id = la."organizationId"
WHERE u.email = 'member@techcorp.example.com' AND o.name = 'Green Energy Partners' AND la.key = 'health';
ROLLBACK;
\echo '--- T2 same-tenant habit (expect INSERT 0 1)'
BEGIN;
INSERT INTO "Habit" (id, "organizationId", "userId", "lifeAreaId", title, "updatedAt")
SELECT gen_random_uuid()::text, u."organizationId", u.id, la.id, 'Same-tenant test', now()
FROM "User" u JOIN "LifeArea" la ON la."organizationId" = u."organizationId"
WHERE u.email = 'member@techcorp.example.com' AND la.key = 'health';
\echo '--- T3 delete that life area while it has a habit (expect RESTRICT error)'
DELETE FROM "LifeArea" la USING "User" u
WHERE u.email = 'member@techcorp.example.com' AND la."organizationId" = u."organizationId" AND la.key = 'health';
ROLLBACK;
\echo '--- T4 delete an org that has members (expect FK error)'
BEGIN;
DELETE FROM "Organization" WHERE name = 'TechCorp Wellbeing Program';
ROLLBACK;
\echo '--- T5 delete a personal account (expect its personal org gone)'
BEGIN;
SELECT count(*) AS personal_orgs_before FROM "Organization" WHERE type = 'PERSONAL';
DELETE FROM "User" WHERE email = 'personal@example.com';
SELECT count(*) AS personal_orgs_after FROM "Organization" WHERE type = 'PERSONAL';
ROLLBACK;
\echo '--- T6 private life area for a user of another org (expect FK error)'
BEGIN;
INSERT INTO "LifeArea" (id, "organizationId", "userId", name, "colorHex", "sortOrder", "updatedAt")
SELECT gen_random_uuid()::text, o.id, u.id, 'Music', '#000000', 10, now()
FROM "Organization" o, "User" u
WHERE o.name = 'Green Energy Partners' AND u.email = 'member@techcorp.example.com';
ROLLBACK;
