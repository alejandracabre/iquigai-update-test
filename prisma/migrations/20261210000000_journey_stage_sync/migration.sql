-- One-time fix for journeys that are behind the card's stage.
--
-- 1. Steps left from a pipeline move. Before moves rebuilt the journey, a
--    card moved between Job search and Fractional PM kept the other
--    pipeline's steps (for example a job card in Applied with no "Send
--    application" step of stage Applied). Those steps are rebuilt from the
--    card's own pipeline: each template step keeps the status, dates and notes
--    of the old step with the same name, steps that only exist in the old
--    pipeline are dropped, and custom steps keep their place. Same as
--    remapSteps in the app.
-- 2. Steps behind the stage. For each card past Lead (not Discarded or Lost),
--    every open, non-custom step of an earlier stage is marked done, dated
--    when the card entered its stage. The first step of the current stage is
--    ticked only where entering the stage means it happened: Applied (Send
--    application) for Job search and In progress (Intro call) for Fractional
--    PM. Same rule as a stage move in the app. Custom steps are never ticked.
--
-- Templates: the saved process steps, or the built-in ones for a pipeline
-- with none saved.
CREATE TEMP TABLE journey_tpl AS
SELECT pipeline, position, name, stage, label, furthest, interview, id AS template_id
FROM "ProcessStep"
UNION ALL
SELECT d.pipeline, d.position, d.name, d.stage, d.label, d.furthest, d.interview, 'default:' || d.pipeline || ':' || d.position
FROM (VALUES
    ('job', 0, 'Research company', 'Lead', '', '', false),
    ('job', 1, 'Networking', 'Lead', '', '', false),
    ('job', 2, 'Send application', 'Applied', '', 'Applied', false),
    ('job', 3, 'Follow up', 'Applied', '', '', false),
    ('job', 4, 'Recruiter screen', 'In progress', 'Screening', 'Screening', true),
    ('job', 5, 'Prepare hiring manager interview', 'In progress', 'Hiring manager', 'Hiring manager', false),
    ('job', 6, 'Hiring manager interview', 'In progress', 'Hiring manager', 'Hiring manager', true),
    ('job', 7, 'Prepare take home', 'In progress', 'Take home', 'Take home', false),
    ('job', 8, 'Present take home', 'In progress', 'Take home', 'Take home', true),
    ('job', 9, 'Panel', 'In progress', 'Panel', 'Panel', true),
    ('job', 10, 'Final round', 'In progress', 'Final round', 'Final round', true),
    ('job', 11, 'Culture fit', 'In progress', '', '', false),
    ('job', 12, 'Thank-you note', 'In progress', '', '', false),
    ('job', 13, 'References', 'In progress', '', '', false),
    ('job', 14, 'Negotiate offer', 'Offer', '', '', false),
    ('job', 15, 'Decide', 'Offer', '', '', false),
    ('fractional', 0, 'Research company', 'Lead', '', '', false),
    ('fractional', 1, 'Networking', 'Lead', '', '', false),
    ('fractional', 2, 'Send intro email', 'Contacted', '', '', false),
    ('fractional', 3, 'Follow up', 'Contacted', '', '', false),
    ('fractional', 4, 'Intro call', 'In progress', 'Intro call', '', true),
    ('fractional', 5, 'Prepare proposal', 'In progress', 'Proposal', '', false),
    ('fractional', 6, 'Send proposal', 'In progress', 'Proposal', '', false),
    ('fractional', 7, 'Fee negotiation', 'In progress', 'Fee negotiation', '', false),
    ('fractional', 8, 'Contract signed', 'Closed', '', '', false)
) AS d(pipeline, position, name, stage, label, furthest, interview)
WHERE NOT EXISTS (SELECT 1 FROM "ProcessStep" p WHERE p.pipeline = d.pipeline);

-- Cards whose saved steps belong to the other pipeline.
CREATE TEMP TABLE journey_foreign AS
SELECT r.id AS record_id, (CASE WHEN r.pipeline = 'fractional' THEN 'fractional' ELSE 'job' END) AS pipeline
FROM "Record" r
WHERE EXISTS (
  SELECT 1 FROM "JourneyStep" js
  WHERE js."recordId" = r.id AND NOT js.custom AND (
    js.stage NOT IN (SELECT t.stage FROM journey_tpl t WHERE t.pipeline = (CASE WHEN r.pipeline = 'fractional' THEN 'fractional' ELSE 'job' END))
    OR js."templateId" IN (SELECT t.template_id FROM journey_tpl t WHERE t.pipeline <> (CASE WHEN r.pipeline = 'fractional' THEN 'fractional' ELSE 'job' END))
  )
);

CREATE TEMP TABLE journey_old AS
SELECT js.* FROM "JourneyStep" js JOIN journey_foreign f ON f.record_id = js."recordId";

-- The rebuilt steps. For each name, the old step that is not open wins, then
-- the first one.
CREATE TEMP TABLE journey_new AS
WITH best AS (
  SELECT DISTINCT ON (o."recordId", lower(trim(o.name))) o.*
  FROM journey_old o
  WHERE NOT o.custom
  ORDER BY o."recordId", lower(trim(o.name)), (o.status = 'open'), o.position
)
SELECT f.record_id, t.template_id, t.name, t.stage, t.label, t.furthest, t.interview, false AS custom,
       COALESCE(b.status, 'open') AS status, b."doneAt", b."plannedAt", b.note, b.interviewer, b.questions, b.prep, b."roundId",
       t.position::numeric AS sort_key, 0 AS tie
FROM journey_foreign f
JOIN journey_tpl t ON t.pipeline = f.pipeline
LEFT JOIN best b ON b."recordId" = f.record_id AND lower(trim(b.name)) = lower(trim(t.name))
UNION ALL
SELECT c."recordId", c."templateId", c.name, c.stage, c.label, c.furthest, c.interview, true,
       c.status, c."doneAt", c."plannedAt", c.note, c.interviewer, c.questions, c.prep, c."roundId",
       (GREATEST(c.position, 0) - (row_number() OVER (PARTITION BY c."recordId" ORDER BY c.position) - 1)) - 0.5,
       c.position
FROM journey_old c
WHERE c.custom;

DELETE FROM "JourneyStep" js USING journey_foreign f WHERE js."recordId" = f.record_id;

INSERT INTO "JourneyStep" (id, "recordId", "templateId", position, name, stage, label, furthest, interview, custom, status, "doneAt", "plannedAt", note, interviewer, questions, prep, "roundId", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, n.record_id, n.template_id,
       (row_number() OVER (PARTITION BY n.record_id ORDER BY n.sort_key, n.tie) - 1)::int,
       n.name, n.stage, n.label, n.furthest, n.interview, n.custom, n.status, n."doneAt", n."plannedAt",
       n.note, n.interviewer, n.questions, n.prep, n."roundId", now(), now()
FROM journey_new n;

-- Tick the steps behind the stage.
WITH cut AS (
  SELECT r.id AS record_id, r."stageEnteredAt" AS entered, min(js.position) AS first_pos,
         ((r.pipeline = 'fractional' AND r.stage = 'In progress') OR (r.pipeline <> 'fractional' AND r.stage = 'Applied')) AS entry_done
  FROM "Record" r
  JOIN "JourneyStep" js ON js."recordId" = r.id AND NOT js.custom AND js.stage = r.stage
  WHERE r.stage NOT IN ('Lead', 'Discarded', 'Lost')
  GROUP BY r.id
)
UPDATE "JourneyStep" js
SET status = 'done',
    "doneAt" = COALESCE(js."doneAt", cut.entered),
    "updatedAt" = now()
FROM cut
WHERE js."recordId" = cut.record_id
  AND NOT js.custom
  AND js.status = 'open'
  AND (js.position < cut.first_pos OR (cut.entry_done AND js.position = cut.first_pos));

DROP TABLE journey_new;
DROP TABLE journey_old;
DROP TABLE journey_foreign;
DROP TABLE journey_tpl;
