CREATE TABLE "memory_reference" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"memoryId" uuid NOT NULL,
	"chatId" uuid NOT NULL,
	"messageId" uuid,
	"detailIndex" integer
);
--> statement-breakpoint
ALTER TABLE "memory_reference" ADD CONSTRAINT "memory_reference_memoryId_memory_id_fk" FOREIGN KEY ("memoryId") REFERENCES "public"."memory"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_reference" ADD CONSTRAINT "memory_reference_chatId_chat_id_fk" FOREIGN KEY ("chatId") REFERENCES "public"."chat"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "memory_reference" ADD CONSTRAINT "memory_reference_messageId_message_id_fk" FOREIGN KEY ("messageId") REFERENCES "public"."message"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memory_reference_memory_idx" ON "memory_reference" USING btree ("memoryId");--> statement-breakpoint
CREATE INDEX "memory_reference_chat_idx" ON "memory_reference" USING btree ("chatId");--> statement-breakpoint
CREATE INDEX "memory_reference_message_idx" ON "memory_reference" USING btree ("messageId");--> statement-breakpoint
-- Earlier builds kept message ids inside historical detail strings. Move
-- verified source ids to the index before removing them from display text.
INSERT INTO "memory_reference" ("memoryId", "chatId", "messageId", "detailIndex")
SELECT mem.id, msg."chatId", msg.id, (d.ordinality - 1)::integer
FROM "memory" mem
CROSS JOIN LATERAL jsonb_array_elements_text(mem.details) WITH ORDINALITY d(value, ordinality)
CROSS JOIN LATERAL regexp_match(d.value, '^\[(User reported|Assistant replied)( · [0-9]{4}-[0-9]{2}-[0-9]{2})? · message ([0-9a-fA-F-]{36})\]') AS origin
JOIN "message" msg ON msg.id::text = lower(origin[3]);
--> statement-breakpoint
UPDATE "memory" mem SET details = (
  SELECT jsonb_agg(regexp_replace(d.value,
    '^(\[(?:User reported|Assistant replied)(?: · [0-9]{4}-[0-9]{2}-[0-9]{2})?) · message [0-9a-fA-F-]{36}\]',
    '\1]') ORDER BY d.ordinality)
  FROM jsonb_array_elements_text(mem.details) WITH ORDINALITY d(value, ordinality)
) WHERE EXISTS (
  SELECT 1 FROM jsonb_array_elements_text(mem.details) AS d(value)
  WHERE d.value ~ '^\[(User reported|Assistant replied)( · [0-9]{4}-[0-9]{2}-[0-9]{2})? · message [0-9a-fA-F-]{36}\]'
);
