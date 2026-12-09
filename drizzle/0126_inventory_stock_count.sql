ALTER TABLE "inventory_adjustment_line" ALTER COLUMN "counted_qty" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_adjustment" ADD COLUMN "kind" text DEFAULT 'adjustment' NOT NULL;--> statement-breakpoint
ALTER TABLE "inventory_adjustment" ADD COLUMN "bin_id" bigint;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD COLUMN "bin_id" bigint;--> statement-breakpoint
ALTER TABLE "inventory_adjustment" ADD CONSTRAINT "inventory_adjustment_bin_id_warehouse_bin_id_fk" FOREIGN KEY ("bin_id") REFERENCES "public"."warehouse_bin"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD CONSTRAINT "inventory_adjustment_line_bin_id_warehouse_bin_id_fk" FOREIGN KEY ("bin_id") REFERENCES "public"."warehouse_bin"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_inventory_adjustment_kind" ON "inventory_adjustment" USING btree ("master_fn","company_fn","kind","id");