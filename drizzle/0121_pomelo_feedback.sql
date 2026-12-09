CREATE TABLE "feedback_reference" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "feedback_reference_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"master_fn" text NOT NULL,
	"company_fn" text NOT NULL,
	"source" text NOT NULL,
	"submitter" text NOT NULL,
	"kind" text NOT NULL,
	"subject" text NOT NULL,
	"idempotency_hash" text NOT NULL,
	"payload_digest" text NOT NULL,
	"evidence_summary" text NOT NULL,
	"ticket_id" text,
	"ticket_number" text,
	"status" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_feedback_reference_source" CHECK ("feedback_reference"."source" in ('human', 'agent')),
	CONSTRAINT "ck_feedback_reference_kind" CHECK ("feedback_reference"."kind" in ('bug', 'feedback', 'question')),
	CONSTRAINT "ck_feedback_reference_subject" CHECK (char_length("feedback_reference"."subject") between 1 and 200),
	CONSTRAINT "ck_feedback_reference_evidence" CHECK (char_length("feedback_reference"."evidence_summary") <= 160),
	CONSTRAINT "ck_feedback_reference_receipt" CHECK (
    ("feedback_reference"."ticket_id" is null and "feedback_reference"."ticket_number" is null and "feedback_reference"."status" is null)
    or ("feedback_reference"."ticket_id" is not null and "feedback_reference"."ticket_number" is not null and "feedback_reference"."status" is not null)
  )
);
--> statement-breakpoint
ALTER TABLE "feedback_reference" ADD CONSTRAINT "fk_feedback_reference_company" FOREIGN KEY ("master_fn","company_fn") REFERENCES "public"."company"("master_fn","company_fn") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_feedback_reference_submitter_key" ON "feedback_reference" USING btree ("master_fn","company_fn","source","submitter","idempotency_hash");--> statement-breakpoint
CREATE INDEX "idx_feedback_reference_company" ON "feedback_reference" USING btree ("master_fn","company_fn","id");--> statement-breakpoint
CREATE INDEX "idx_feedback_reference_submitter" ON "feedback_reference" USING btree ("master_fn","company_fn","source","submitter","id");