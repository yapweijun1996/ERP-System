ALTER TABLE "sales_quotation" DROP CONSTRAINT "ck_sales_quotation_status";--> statement-breakpoint
DROP INDEX "uq_sales_quotation_enquiry";--> statement-breakpoint
ALTER TABLE "sales_order" ADD COLUMN "price_list_id" bigint;--> statement-breakpoint
ALTER TABLE "sales_order_line" ADD COLUMN "tax_facts" jsonb;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "previous_revision_id" bigint;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "issued_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "converted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "warehouse_id" bigint;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD COLUMN "price_list_id" bigint;--> statement-breakpoint
ALTER TABLE "sales_quotation_line" ADD COLUMN "tax_facts" jsonb;--> statement-breakpoint
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_price_list_id_sales_price_list_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."sales_price_list"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD CONSTRAINT "sales_quotation_previous_revision_id_sales_quotation_id_fk" FOREIGN KEY ("previous_revision_id") REFERENCES "public"."sales_quotation"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD CONSTRAINT "sales_quotation_warehouse_id_warehouse_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD CONSTRAINT "sales_quotation_price_list_id_sales_price_list_id_fk" FOREIGN KEY ("price_list_id") REFERENCES "public"."sales_price_list"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sales_quotation_previous" ON "sales_quotation" USING btree ("master_fn","company_fn","previous_revision_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sales_quotation_enquiry" ON "sales_quotation" USING btree ("master_fn","company_fn","enquiry_id") WHERE "sales_quotation"."previous_revision_id" is null;--> statement-breakpoint
ALTER TABLE "sales_quotation" ADD CONSTRAINT "ck_sales_quotation_status" CHECK ("sales_quotation"."status" in ('draft', 'sent', 'accepted', 'converted', 'rejected', 'expired', 'superseded'));