-- Earlier rows may have source links without a label in their detail text.
-- Recover their author and exact UTC report timestamp from the actual message.
WITH missing_evidence AS (
  SELECT DISTINCT ON (r."memoryId", r."detailIndex")
    r."memoryId", r."detailIndex",
    jsonb_build_object(
      'detailIndex', r."detailIndex",
      'role', msg.role,
      'reportedAt', to_char(msg."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    ) AS evidence
  FROM "memory_reference" r
  JOIN "memory" mem ON mem.id = r."memoryId"
  JOIN "message" msg ON msg.id = r."messageId" AND msg."chatId" = r."chatId"
  WHERE r."detailIndex" >= 0
    AND r."detailIndex" < jsonb_array_length(mem.details)
    AND msg.role IN ('user', 'assistant')
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(mem."detailEvidence") e
      WHERE (e->>'detailIndex')::integer = r."detailIndex"
    )
  ORDER BY r."memoryId", r."detailIndex", (msg.role = 'user') DESC, msg."createdAt", msg.id
)
UPDATE "memory" mem SET "detailEvidence" = (
  SELECT jsonb_agg(evidence ORDER BY (evidence->>'detailIndex')::integer)
  FROM (
    SELECT jsonb_array_elements(mem."detailEvidence") AS evidence
    UNION ALL
    SELECT missing_evidence.evidence FROM missing_evidence WHERE "memoryId" = mem.id
  ) combined
)
WHERE EXISTS (
  SELECT 1 FROM missing_evidence WHERE "memoryId" = mem.id
);
