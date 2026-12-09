CREATE TABLE "inventory_reorder_rule" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inventory_reorder_rule_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"master_fn" text NOT NULL,
	"company_fn" text NOT NULL,
	"product_id" bigint NOT NULL,
	"warehouse_id" bigint NOT NULL,
	"supplier_id" bigint NOT NULL,
	"min_qty" numeric(18, 4) NOT NULL,
	"max_qty" numeric(18, 4) NOT NULL,
	"multiple_qty" numeric(18, 4) DEFAULT '1' NOT NULL,
	"unit_cost" numeric(18, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ck_inventory_reorder_values" CHECK ("inventory_reorder_rule"."min_qty" >= 0 and "inventory_reorder_rule"."max_qty" >= "inventory_reorder_rule"."min_qty" and "inventory_reorder_rule"."multiple_qty" > 0 and "inventory_reorder_rule"."unit_cost" >= 0)
);
--> statement-breakpoint
ALTER TABLE "purchase_order" DROP CONSTRAINT "ck_purchase_order_status";--> statement-breakpoint
ALTER TABLE "inventory_reorder_rule" ADD CONSTRAINT "inventory_reorder_rule_product_id_product_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."product"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reorder_rule" ADD CONSTRAINT "inventory_reorder_rule_warehouse_id_warehouse_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_reorder_rule" ADD CONSTRAINT "inventory_reorder_rule_supplier_id_supplier_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."supplier"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_inventory_reorder_position" ON "inventory_reorder_rule" USING btree ("master_fn","company_fn","product_id","warehouse_id");--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "ck_purchase_order_lifecycle" CHECK ("purchase_order"."status" in ('draft', 'pending_approval', 'open', 'received', 'rejected', 'cancelled'));