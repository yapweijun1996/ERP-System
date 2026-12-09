CREATE TABLE "stock_valuation_layer" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stock_valuation_layer_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"master_fn" text NOT NULL,
	"company_fn" text NOT NULL,
	"movement_id" bigint,
	"product_id" bigint NOT NULL,
	"warehouse_id" bigint,
	"qty" numeric(18, 4) NOT NULL,
	"unit_cost" numeric(22, 8) NOT NULL,
	"value" numeric(22, 2) NOT NULL,
	"costing_method" text NOT NULL,
	"journal_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_stock_valuation_method" CHECK ("stock_valuation_layer"."costing_method" in ('standard', 'average'))
);
--> statement-breakpoint
ALTER TABLE "company" ADD COLUMN "inventory_costing_method" text DEFAULT 'average' NOT NULL;--> statement-breakpoint
ALTER TABLE "product" ADD COLUMN "inventory_value" numeric(22, 2);--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD CONSTRAINT "stock_valuation_layer_movement_id_stock_movement_id_fk" FOREIGN KEY ("movement_id") REFERENCES "public"."stock_movement"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD CONSTRAINT "stock_valuation_layer_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_valuation_layer" ADD CONSTRAINT "stock_valuation_layer_warehouse_id_warehouse_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_stock_valuation_movement" ON "stock_valuation_layer" USING btree ("master_fn","company_fn","movement_id");--> statement-breakpoint
CREATE INDEX "idx_stock_valuation_product" ON "stock_valuation_layer" USING btree ("master_fn","company_fn","product_id","id");--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "ck_company_inventory_costing" CHECK ("company"."inventory_costing_method" in ('standard', 'average'));