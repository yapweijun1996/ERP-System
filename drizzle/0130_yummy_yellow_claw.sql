CREATE TABLE "customer_receipt" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "customer_receipt_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"master_fn" text NOT NULL,
	"company_fn" text NOT NULL,
	"customer_id" bigint NOT NULL,
	"doc_no" text NOT NULL,
	"received_date" date NOT NULL,
	"currency" text NOT NULL,
	"method" text NOT NULL,
	"reference" text NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"allocated_amount" numeric(18, 2) DEFAULT '0' NOT NULL,
	"status" text DEFAULT 'posted' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"reversed_date" date,
	"reversal_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_customer_receipt_amount" CHECK ("customer_receipt"."amount" > 0 and "customer_receipt"."allocated_amount" >= 0 and "customer_receipt"."allocated_amount" <= "customer_receipt"."amount"),
	CONSTRAINT "ck_customer_receipt_method" CHECK ("customer_receipt"."method" in ('bank', 'cash')),
	CONSTRAINT "ck_customer_receipt_status" CHECK (("customer_receipt"."status" = 'posted' and "customer_receipt"."reversed_date" is null and "customer_receipt"."reversal_reason" is null)
    or ("customer_receipt"."status" = 'reversed' and "customer_receipt"."reversed_date" is not null and "customer_receipt"."reversal_reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "receivable_settlement" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "receivable_settlement_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"master_fn" text NOT NULL,
	"company_fn" text NOT NULL,
	"receipt_id" bigint,
	"credit_note_id" bigint,
	"invoice_id" bigint,
	"settlement_date" date NOT NULL,
	"amount" numeric(18, 2) NOT NULL,
	"refund_method" text,
	"refund_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_receivable_settlement_source" CHECK (num_nonnulls("receivable_settlement"."receipt_id", "receivable_settlement"."credit_note_id") = 1),
	CONSTRAINT "ck_receivable_settlement_amount" CHECK ("receivable_settlement"."amount" > 0),
	CONSTRAINT "ck_receivable_settlement_target" CHECK (("receivable_settlement"."invoice_id" is not null and "receivable_settlement"."refund_method" is null and "receivable_settlement"."refund_reference" is null)
    or ("receivable_settlement"."invoice_id" is null and "receivable_settlement"."credit_note_id" is not null and "receivable_settlement"."refund_method" is not null
      and "receivable_settlement"."refund_method" in ('bank', 'cash') and "receivable_settlement"."refund_reference" is not null))
);
--> statement-breakpoint
ALTER TABLE "sales_credit_note" ALTER COLUMN "return_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_credit_note_line" ALTER COLUMN "return_line_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_credit_note_line" ALTER COLUMN "product_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "sales_credit_limit_mode" text DEFAULT 'block' NOT NULL;--> statement-breakpoint
ALTER TABLE "invoice" ADD COLUMN "applied_amount" numeric(18, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_credit_note" ADD COLUMN "reason" text;--> statement-breakpoint
ALTER TABLE "sales_credit_note" ADD COLUMN "settled_amount" numeric(18, 2) DEFAULT '0' NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_credit_note_line" ADD COLUMN "order_line_id" bigint;--> statement-breakpoint
ALTER TABLE "sales_credit_note_line" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "customer_receipt" ADD CONSTRAINT "customer_receipt_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receivable_settlement" ADD CONSTRAINT "receivable_settlement_receipt_id_customer_receipt_id_fk" FOREIGN KEY ("receipt_id") REFERENCES "public"."customer_receipt"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receivable_settlement" ADD CONSTRAINT "receivable_settlement_credit_note_id_sales_credit_note_id_fk" FOREIGN KEY ("credit_note_id") REFERENCES "public"."sales_credit_note"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receivable_settlement" ADD CONSTRAINT "receivable_settlement_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoice"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_customer_receipt_docno" ON "customer_receipt" USING btree ("master_fn","company_fn","doc_no");--> statement-breakpoint
CREATE INDEX "idx_customer_receipt_customer" ON "customer_receipt" USING btree ("master_fn","company_fn","customer_id","id");--> statement-breakpoint
CREATE INDEX "idx_receivable_settlement_receipt" ON "receivable_settlement" USING btree ("master_fn","company_fn","receipt_id","id");--> statement-breakpoint
CREATE INDEX "idx_receivable_settlement_credit" ON "receivable_settlement" USING btree ("master_fn","company_fn","credit_note_id","id");--> statement-breakpoint
CREATE INDEX "idx_receivable_settlement_invoice" ON "receivable_settlement" USING btree ("master_fn","company_fn","invoice_id","id");--> statement-breakpoint
ALTER TABLE "sales_credit_note_line" ADD CONSTRAINT "sales_credit_note_line_order_line_id_sales_order_line_id_fk" FOREIGN KEY ("order_line_id") REFERENCES "public"."sales_order_line"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_invoice_customer_status" ON "invoice" USING btree ("master_fn","company_fn","customer_id","status","id");--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "ck_company_sales_credit_limit_mode" CHECK ("company"."sales_credit_limit_mode" in ('warn', 'block'));--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "ck_invoice_applied_amount" CHECK ("invoice"."applied_amount" >= 0 and "invoice"."applied_amount" <= "invoice"."total_amount");--> statement-breakpoint
ALTER TABLE "sales_credit_note" ADD CONSTRAINT "ck_sales_credit_note_settled" CHECK ("sales_credit_note"."settled_amount" >= 0 and "sales_credit_note"."settled_amount" <= "sales_credit_note"."total_amount");--> statement-breakpoint
ALTER TABLE "sales_credit_note_line" ADD CONSTRAINT "ck_sales_credit_note_line_source" CHECK ("sales_credit_note_line"."return_line_id" is not null or "sales_credit_note_line"."order_line_id" is not null);