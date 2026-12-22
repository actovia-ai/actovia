ALTER TABLE "memory" ADD COLUMN "detailEvidence" jsonb DEFAULT '[]'::jsonb NOT NULL;
--> statement-breakpoint
-- Preserve report dates and authors independently of editable fact text.
UPDATE "memory" mem
SET "detailEvidence" = (
  SELECT COALESCE(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'detailIndex', (d.ordinality - 1)::integer,
    'role', CASE origin[1] WHEN 'User reported' THEN 'user' ELSE 'assistant' END,
    'reportedOn', origin[2]
  )) ORDER BY d.ordinality), '[]'::jsonb)
  FROM jsonb_array_elements_text(mem.details) WITH ORDINALITY d(value, ordinality)
  CROSS JOIN LATERAL regexp_match(d.value,
    '^\[(User reported|Assistant replied)(?: · ([0-9]{4}-[0-9]{2}-[0-9]{2}))?(?: · message [^\]]+)?\]') AS origin
  WHERE origin[1] IS NOT NULL
),
details = (
  SELECT jsonb_agg(regexp_replace(d.value,
    '^\[(User reported|Assistant replied)(?: · [0-9]{4}-[0-9]{2}-[0-9]{2})?(?: · message [^\]]+)?\][[:space:]]*',
    '') ORDER BY d.ordinality)
  FROM jsonb_array_elements_text(mem.details) WITH ORDINALITY d(value, ordinality)
)
WHERE EXISTS (
  SELECT 1 FROM jsonb_array_elements_text(mem.details) AS d(value)
  WHERE d.value ~ '^\[(User reported|Assistant replied)(?: · [0-9]{4}-[0-9]{2}-[0-9]{2})?(?: · message [^\]]+)?\]'
);
