ALTER TABLE "company" ADD COLUMN "stock_count_approval_threshold" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "inventory_adjustment" ADD COLUMN "approval_threshold" numeric(18, 2);--> statement-breakpoint
ALTER TABLE "inventory_adjustment" ADD COLUMN "approval_requested_by_user_id" bigint;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD COLUMN "lot_id" bigint;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD COLUMN "serial_id" bigint;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD COLUMN "tracking_code" text;--> statement-breakpoint
ALTER TABLE "inventory_adjustment" ADD CONSTRAINT "inventory_adjustment_approval_requested_by_user_id_app_user_user_id_fk" FOREIGN KEY ("approval_requested_by_user_id") REFERENCES "public"."app_user"("user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD CONSTRAINT "inventory_adjustment_line_lot_id_inventory_lot_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."inventory_lot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD CONSTRAINT "inventory_adjustment_line_serial_id_inventory_serial_id_fk" FOREIGN KEY ("serial_id") REFERENCES "public"."inventory_serial"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "ck_company_stock_count_threshold" CHECK ("company"."stock_count_approval_threshold" >= 0);--> statement-breakpoint
ALTER TABLE "inventory_adjustment_line" ADD CONSTRAINT "ck_inventory_adjustment_line_tracking" CHECK ("inventory_adjustment_line"."serial_id" is null or
    ("inventory_adjustment_line"."lot_id" is null and "inventory_adjustment_line"."system_qty" in (0, 1) and "inventory_adjustment_line"."counted_qty" in (0, 1)));