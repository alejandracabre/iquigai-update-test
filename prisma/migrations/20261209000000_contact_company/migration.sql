-- Contacts with no company take the company of their cards, when every card
-- they are linked to is at the same company. Contacts on cards at two or more
-- companies, or on no card, are left alone. The data copy runs here, inside
-- the migration, so no separate script runs against production.
-- src/lib/contact-fixes.ts companySuggestion() follows the same rule.
--
-- The old "company" text on a contact is filled from the company name only
-- when it is empty, so search keeps finding the contact by company.

UPDATE "Person" p
SET "companyId" = x.company_id,
    "company" = COALESCE(NULLIF(btrim(p."company"), ''), c."name")
FROM (
  SELECT pl."personId" AS person_id, min(r."companyId") AS company_id
  FROM "PersonLink" pl
  JOIN "Record" r ON r.id = pl."recordId"
  GROUP BY pl."personId"
  HAVING count(DISTINCT r."companyId") = 1
) AS x
JOIN "Company" c ON c.id = x.company_id
WHERE p.id = x.person_id
  AND p."companyId" IS NULL;
