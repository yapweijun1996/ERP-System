CREATE TABLE "stock_valuation_consumption" (
	"master_fn" text NOT NULL,
	"company_fn" text NOT NULL,
	"issue_layer_id" bigint NOT NULL,
	"source_layer_id" bigint NOT NULL,
	"qty" numeric(18, 4) NOT NULL,
	"value" numeric(22, 2) NOT NULL,
	"returned_qty" numeric(18, 4) DEFAULT '0' NOT NULL,
	CONSTRAINT "ck_stock_valuation_consumption" CHECK ("stock_valuation_consumption"."qty" > 0 and "stock_valuation_consumption"."value" >= 0 and "stock_valuation_consumption"."returned_qty" between 0 and "stock_valuation_consumption"."qty")
);
--> statement-breakpoint
ALTER TABLE "company" DROP CONSTRAINT "ck_company_inventory_costing";--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" DROP CONSTRAINT "ck_stock_valuation_method";--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD COLUMN "source_line_id" bigint;--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD COLUMN "remaining_qty" numeric(18, 4);--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD COLUMN "remaining_value" numeric(22, 2);--> statement-breakpoint
ALTER TABLE "stock_valuation_consumption" ADD CONSTRAINT "stock_valuation_consumption_issue_layer_id_stock_valuation_layer_id_fk" FOREIGN KEY ("issue_layer_id") REFERENCES "public"."stock_valuation_layer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_valuation_consumption" ADD CONSTRAINT "stock_valuation_consumption_source_layer_id_stock_valuation_layer_id_fk" FOREIGN KEY ("source_layer_id") REFERENCES "public"."stock_valuation_layer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_valuation_consumption" ON "stock_valuation_consumption" USING btree ("master_fn","company_fn","issue_layer_id","source_layer_id");--> statement-breakpoint
CREATE INDEX "idx_stock_valuation_fifo_open" ON "stock_valuation_layer" USING btree ("master_fn","company_fn","product_id","id") WHERE "stock_valuation_layer"."remaining_qty" > 0;--> statement-breakpoint
CREATE INDEX "idx_stock_valuation_source_line" ON "stock_valuation_layer" USING btree ("master_fn","company_fn","source_line_id") WHERE "stock_valuation_layer"."source_line_id" is not null;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "ck_company_inventory_costing" CHECK ("company"."inventory_costing_method" in ('standard', 'average', 'fifo'));--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD CONSTRAINT "ck_stock_valuation_remaining" CHECK (
    ("stock_valuation_layer"."remaining_qty" is null and "stock_valuation_layer"."remaining_value" is null) or
    ("stock_valuation_layer"."costing_method" = 'fifo' and "stock_valuation_layer"."qty" > 0
      and "stock_valuation_layer"."remaining_qty" is not null and "stock_valuation_layer"."remaining_value" is not null
      and "stock_valuation_layer"."remaining_qty" between 0 and "stock_valuation_layer"."qty" and "stock_valuation_layer"."remaining_value" >= 0
      and ("stock_valuation_layer"."remaining_qty" > 0 or "stock_valuation_layer"."remaining_value" = 0))
  );--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD CONSTRAINT "ck_stock_valuation_method" CHECK ("stock_valuation_layer"."costing_method" in ('standard', 'average', 'fifo'));