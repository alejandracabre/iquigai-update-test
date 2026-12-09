-- Companies: one Company per real company, shared by every card at it.
-- The data copy runs here, inside the migration, so every database gets the
-- same copy on deploy and no separate script runs against production.
--
-- Grouping rules (src/lib/company-groups.ts runs the same rules, and its test
-- checks the shared host list below matches SHARED_HOSTS):
-- 1. Same website domain is one company. A website on a shared host
--    (LinkedIn, GitHub, Notion, job boards and the like) is not a domain.
-- 2. A card without a domain joins a domain company when its name or an alias
--    matches that company's names or aliases, exactly one company matches,
--    and HQ, funding round, funding amount and investors do not conflict.
-- 3. Other cards group by normalized name. A name group whose cards differ on
--    HQ, funding or investors is split into one company per card.
-- 4. Each company field takes the most recently updated card's value.
--
-- The old company columns on "Record" and the "drafts" JSON column stay for
-- one release. The app no longer reads or writes them. A later migration
-- drops them.

-- Helpers, only for this migration.
CREATE FUNCTION pg_temp.crm_host(website TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE AS $$
  SELECT NULLIF(regexp_replace(regexp_replace(regexp_replace(lower(btrim(coalesce(website, ''))), '^[a-z]+://', ''), '^www\.', ''), '[/?#:].*$', ''), '')
$$;

CREATE FUNCTION pg_temp.crm_domain(website TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE AS $$
  SELECT CASE
    WHEN h IS NULL OR position('.' IN h) = 0 THEN NULL
    WHEN EXISTS (SELECT 1 FROM unnest(ARRAY['linkedin.com', 'github.com', 'github.io', 'notion.site', 'notion.so', 'medium.com', 'substack.com', 'wixsite.com', 'webflow.io', 'vercel.app', 'netlify.app', 'carrd.co', 'linktr.ee', 'greenhouse.io', 'boards.greenhouse.io', 'lever.co', 'jobs.lever.co', 'ashbyhq.com', 'myworkdayjobs.com', 'workable.com', 'bamboohr.com', 'smartrecruiters.com', 'wellfound.com', 'ycombinator.com']) AS s WHERE h = s OR right(h, length(s) + 1) = '.' || s) THEN NULL
    ELSE h
  END
  FROM (SELECT pg_temp.crm_host(website) AS h) AS x
$$;

CREATE FUNCTION pg_temp.crm_shared(website TEXT) RETURNS BOOLEAN LANGUAGE SQL IMMUTABLE AS $$
  SELECT h IS NOT NULL AND EXISTS (SELECT 1 FROM unnest(ARRAY['linkedin.com', 'github.com', 'github.io', 'notion.site', 'notion.so', 'medium.com', 'substack.com', 'wixsite.com', 'webflow.io', 'vercel.app', 'netlify.app', 'carrd.co', 'linktr.ee', 'greenhouse.io', 'boards.greenhouse.io', 'lever.co', 'jobs.lever.co', 'ashbyhq.com', 'myworkdayjobs.com', 'workable.com', 'bamboohr.com', 'smartrecruiters.com', 'wellfound.com', 'ycombinator.com']) AS s WHERE h = s OR right(h, length(s) + 1) = '.' || s)
  FROM (SELECT pg_temp.crm_host(website) AS h) AS x
$$;

CREATE FUNCTION pg_temp.crm_name_key(name TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE AS $$
  SELECT regexp_replace(
    regexp_replace(lower(coalesce(name, '')), '(?<![[:alnum:]_])(inc|ltd|llc|corp|corporation|sas|gmbh|co|limited)(?![[:alnum:]_])\.?', '', 'g'),
    '[^a-z0-9]', '', 'g')
$$;

CREATE FUNCTION pg_temp.crm_norm(value TEXT) RETURNS TEXT LANGUAGE SQL IMMUTABLE AS $$
  SELECT lower(regexp_replace(btrim(coalesce(value, '')), '\s+', ' ', 'g'))
$$;

CREATE FUNCTION pg_temp.crm_json(value TEXT, kind TEXT) RETURNS JSONB LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE parsed JSONB;
BEGIN
  IF value IS NULL OR btrim(value) = '' THEN
    RETURN CASE WHEN kind = 'array' THEN '[]'::jsonb ELSE '{}'::jsonb END;
  END IF;
  parsed := value::jsonb;
  IF jsonb_typeof(parsed) = kind THEN RETURN parsed; END IF;
  RETURN CASE WHEN kind = 'array' THEN '[]'::jsonb ELSE '{}'::jsonb END;
EXCEPTION WHEN others THEN
  RETURN CASE WHEN kind = 'array' THEN '[]'::jsonb ELSE '{}'::jsonb END;
END
$$;

-- New tables and columns
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "domain" TEXT,
    "aliases" TEXT NOT NULL DEFAULT '[]',
    "website" TEXT,
    "companyLinkedin" TEXT,
    "description" TEXT,
    "hq" TEXT,
    "employees" TEXT,
    "pmCount" TEXT,
    "remotePolicy" TEXT,
    "fundingRound" TEXT,
    "fundingAmount" TEXT,
    "fundingDate" TIMESTAMP(3),
    "investors" TEXT,
    "careersUrl" TEXT,
    "jobBoard" TEXT,
    "jobBoardSlug" TEXT,
    "jobBoardGuessed" BOOLEAN NOT NULL DEFAULT false,
    "jobBoardUrl" TEXT,
    "jobBoardPath" TEXT,
    "openRoles" TEXT,
    "openRolesUrl" TEXT,
    "openPmRoles" INTEGER,
    "rolesCheckedAt" TIMESTAMP(3),
    "researchSource" TEXT,
    "companyFit" INTEGER,
    "fieldMeta" TEXT NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Draft" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "personId" TEXT,
    "gmailDraftId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'app',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Draft_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Record" ADD COLUMN "companyId" TEXT;
ALTER TABLE "Person" ADD COLUMN "companyId" TEXT;
ALTER TABLE "RoleAlert" ADD COLUMN "companyId" TEXT;

-- Step 1: one row per card with its keys
CREATE TEMP TABLE crm_card AS
SELECT
  r.id,
  COALESCE(NULLIF(btrim(r.company), ''), btrim(r.name)) AS cname,
  NULLIF(btrim(r.company), '') IS NOT NULL AS has_company,
  pg_temp.crm_domain(r.website) AS domain,
  pg_temp.crm_json(r.aliases, 'array') AS aliases,
  pg_temp.crm_norm(r.hq) AS hq,
  pg_temp.crm_norm(r."fundingRound") AS funding_round,
  pg_temp.crm_norm(r."fundingAmount") AS funding_amount,
  pg_temp.crm_norm(r.investors) AS investors,
  r."updatedAt" AS updated_at,
  NULL::TEXT AS gkey
FROM "Record" r;

UPDATE crm_card SET gkey = 'd:' || domain WHERE domain IS NOT NULL;

-- Name keys of each domain company (card names and aliases)
CREATE TEMP TABLE crm_domain_name AS
SELECT DISTINCT c.domain, k.key
FROM crm_card c
CROSS JOIN LATERAL (
  SELECT pg_temp.crm_name_key(c.cname) AS key
  UNION
  SELECT pg_temp.crm_name_key(a) FROM jsonb_array_elements_text(c.aliases) AS a
) AS k
WHERE c.domain IS NOT NULL AND k.key <> '';

-- Step 2: cards without a domain join exactly one matching domain company
-- when HQ, funding and investors do not conflict
WITH card_keys AS (
  SELECT c.id, k.key
  FROM crm_card c
  CROSS JOIN LATERAL (
    SELECT pg_temp.crm_name_key(c.cname) AS key
    UNION
    SELECT pg_temp.crm_name_key(a) FROM jsonb_array_elements_text(c.aliases) AS a
  ) AS k
  WHERE c.gkey IS NULL AND k.key <> ''
),
matches AS (
  SELECT ck.id, min(dn.domain) AS domain, count(DISTINCT dn.domain) AS n
  FROM card_keys ck
  JOIN crm_domain_name dn ON dn.key = ck.key
  GROUP BY ck.id
),
joinable AS (
  SELECT m.id, m.domain
  FROM matches m
  JOIN crm_card c ON c.id = m.id
  WHERE m.n = 1
    AND NOT EXISTS (
      SELECT 1 FROM (VALUES ('hq'), ('funding_round'), ('funding_amount'), ('investors')) AS f(field)
      WHERE (CASE f.field WHEN 'hq' THEN c.hq WHEN 'funding_round' THEN c.funding_round WHEN 'funding_amount' THEN c.funding_amount ELSE c.investors END) <> ''
        AND EXISTS (
          SELECT 1 FROM crm_card d WHERE d.domain = m.domain
            AND (CASE f.field WHEN 'hq' THEN d.hq WHEN 'funding_round' THEN d.funding_round WHEN 'funding_amount' THEN d.funding_amount ELSE d.investors END) <> ''
        )
        AND NOT EXISTS (
          SELECT 1 FROM crm_card d WHERE d.domain = m.domain
            AND (CASE f.field WHEN 'hq' THEN d.hq WHEN 'funding_round' THEN d.funding_round WHEN 'funding_amount' THEN d.funding_amount ELSE d.investors END)
              = (CASE f.field WHEN 'hq' THEN c.hq WHEN 'funding_round' THEN c.funding_round WHEN 'funding_amount' THEN c.funding_amount ELSE c.investors END)
        )
    )
)
UPDATE crm_card c SET gkey = 'd:' || j.domain FROM joinable j WHERE c.id = j.id;

-- Step 3: the rest group by normalized name, split when they conflict
UPDATE crm_card SET gkey = 'n:' || COALESCE(NULLIF(pg_temp.crm_name_key(cname), ''), 'id:' || id) WHERE gkey IS NULL;

WITH conflicted AS (
  SELECT gkey FROM crm_card WHERE gkey LIKE 'n:%' GROUP BY gkey
  HAVING count(DISTINCT NULLIF(hq, '')) > 1
      OR count(DISTINCT NULLIF(funding_round, '')) > 1
      OR count(DISTINCT NULLIF(funding_amount, '')) > 1
      OR count(DISTINCT NULLIF(investors, '')) > 1
)
UPDATE crm_card c SET gkey = 'c:' || c.id FROM conflicted x WHERE c.gkey = x.gkey;

-- Step 4: create the companies. Each field takes the newest card's value.
CREATE TEMP TABLE crm_group AS
SELECT
  gkey,
  'co_' || substr(md5(gkey), 1, 22) AS id,
  (SELECT c2.cname FROM crm_card c2 WHERE c2.gkey = c.gkey ORDER BY c2.has_company DESC, c2.updated_at DESC, c2.id COLLATE "C" LIMIT 1) AS name,
  CASE WHEN gkey LIKE 'd:%' THEN substr(gkey, 3) END AS domain
FROM crm_card c
GROUP BY gkey;

INSERT INTO "Company" (
  "id", "name", "nameKey", "domain", "aliases",
  "website", "companyLinkedin", "description", "hq", "employees", "pmCount", "remotePolicy", "fundingRound", "fundingAmount", "fundingDate", "investors", "careersUrl", "jobBoard", "jobBoardSlug", "jobBoardGuessed", "jobBoardUrl", "jobBoardPath", "openRoles", "openRolesUrl", "openPmRoles", "rolesCheckedAt", "researchSource", "companyFit",
  "fieldMeta", "createdAt", "updatedAt"
)
SELECT
  g.id,
  g.name,
  pg_temp.crm_name_key(g.name),
  g.domain,
  COALESCE((
    SELECT jsonb_agg(DISTINCT n ORDER BY n)::TEXT FROM (
      SELECT btrim(a) AS n FROM crm_card c, jsonb_array_elements_text(c.aliases) AS a WHERE c.gkey = g.gkey
      UNION
      SELECT c.cname FROM crm_card c WHERE c.gkey = g.gkey
    ) AS names
    WHERE n <> '' AND lower(n) <> lower(g.name)
  ), '[]'),
  (SELECT r."website" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."website") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."companyLinkedin" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."companyLinkedin") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."description" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."description") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."hq" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."hq") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."employees" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."employees") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."pmCount" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."pmCount") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."remotePolicy" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."remotePolicy") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."fundingRound" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."fundingRound") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."fundingAmount" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."fundingAmount") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."fundingDate" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND r."fundingDate" IS NOT NULL ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."investors" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."investors") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."careersUrl" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."careersUrl") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."jobBoard" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."jobBoard") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."jobBoardSlug" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."jobBoardSlug") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."jobBoardGuessed" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND r."jobBoardGuessed" IS NOT NULL ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."jobBoardUrl" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."jobBoardUrl") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."jobBoardPath" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."jobBoardPath") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."openRoles" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."openRoles") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."openRolesUrl" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."openRolesUrl") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."openPmRoles" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND r."openPmRoles" IS NOT NULL ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."rolesCheckedAt" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND r."rolesCheckedAt" IS NOT NULL ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."researchSource" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND btrim(r."researchSource") <> '' ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  (SELECT r."companyFit" FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey AND r."companyFit" IS NOT NULL ORDER BY r."updatedAt" DESC, r.id COLLATE "C" LIMIT 1),
  COALESCE((
    SELECT jsonb_object_agg(e.key, e.value ORDER BY r."updatedAt", r.id COLLATE "C")::TEXT
    FROM "Record" r
    JOIN crm_card c ON c.id = r.id
    CROSS JOIN LATERAL jsonb_each(pg_temp.crm_json(r."fieldMeta", 'object')) AS e
    WHERE c.gkey = g.gkey AND e.key = ANY(ARRAY['website', 'companyLinkedin', 'description', 'hq', 'employees', 'pmCount', 'remotePolicy', 'fundingRound', 'fundingAmount', 'fundingDate', 'investors', 'careersUrl', 'jobBoard', 'jobBoardSlug', 'jobBoardGuessed', 'jobBoardUrl', 'jobBoardPath', 'openRoles', 'openRolesUrl', 'openPmRoles', 'rolesCheckedAt', 'researchSource', 'companyFit'])
  ), '{}'),
  (SELECT min(r."createdAt") FROM "Record" r JOIN crm_card c ON c.id = r.id WHERE c.gkey = g.gkey),
  CURRENT_TIMESTAMP
FROM crm_group g;

UPDATE "Record" r SET "companyId" = g.id FROM crm_card c JOIN crm_group g ON g.gkey = c.gkey WHERE c.id = r.id;

-- Step 5: a person joins a company when all their cards are at that company
UPDATE "Person" p SET "companyId" = x.company_id
FROM (
  SELECT pl."personId", min(r."companyId") AS company_id
  FROM "PersonLink" pl JOIN "Record" r ON r.id = pl."recordId"
  GROUP BY pl."personId"
  HAVING count(DISTINCT r."companyId") = 1
) AS x
WHERE p.id = x."personId";

-- Step 6: role alerts belong to the company. Duplicates keep the oldest.
UPDATE "RoleAlert" a SET "companyId" = r."companyId" FROM "Record" r WHERE r.id = a."recordId";
DELETE FROM "RoleAlert" a WHERE a."companyId" IS NULL;
DELETE FROM "RoleAlert" a
USING "RoleAlert" b
WHERE a."companyId" = b."companyId" AND a.url = b.url
  AND (a."createdAt" > b."createdAt" OR (a."createdAt" = b."createdAt" AND a.id COLLATE "C" > b.id COLLATE "C"));
ALTER TABLE "RoleAlert" DROP CONSTRAINT "RoleAlert_recordId_fkey";
DROP INDEX "RoleAlert_recordId_url_key";
ALTER TABLE "RoleAlert" ALTER COLUMN "recordId" DROP NOT NULL;

-- Step 7: saved drafts move from the JSON column to the Draft table
INSERT INTO "Draft" ("id", "recordId", "type", "text", "source", "createdAt")
SELECT
  'dr_' || substr(md5(r.id || ':' || e.key), 1, 22),
  r.id,
  CASE e.key WHEN 'first touch' THEN 'email_first_touch' WHEN 'follow-up' THEN 'email_follow_up' ELSE 'cover_letter' END,
  e.value,
  'migrated',
  r."updatedAt"
FROM "Record" r
CROSS JOIN LATERAL jsonb_each_text(pg_temp.crm_json(r.drafts, 'object')) AS e
WHERE e.key IN ('first touch', 'follow-up', 'cover letter') AND btrim(coalesce(e.value, '')) <> '';

DROP TABLE crm_card;
DROP TABLE crm_domain_name;
DROP TABLE crm_group;

-- Constraints
ALTER TABLE "Record" ALTER COLUMN "companyId" SET NOT NULL;
ALTER TABLE "RoleAlert" ALTER COLUMN "companyId" SET NOT NULL;

CREATE INDEX "Company_domain_idx" ON "Company"("domain");
CREATE INDEX "Company_nameKey_idx" ON "Company"("nameKey");
CREATE INDEX "Draft_recordId_createdAt_idx" ON "Draft"("recordId", "createdAt");
CREATE INDEX "Record_companyId_idx" ON "Record"("companyId");
CREATE UNIQUE INDEX "RoleAlert_companyId_url_key" ON "RoleAlert"("companyId", "url");
CREATE INDEX "Person_companyId_idx" ON "Person"("companyId");

ALTER TABLE "Record" ADD CONSTRAINT "Record_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RoleAlert" ADD CONSTRAINT "RoleAlert_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "Record"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Person" ADD CONSTRAINT "Person_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
