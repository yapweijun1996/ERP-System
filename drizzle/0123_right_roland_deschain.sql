ALTER TABLE "stock_transfer_line" ADD COLUMN "from_bin_id" bigint;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD COLUMN "to_bin_id" bigint;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD COLUMN "lot_id" bigint;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD COLUMN "serial_id" bigint;--> statement-breakpoint
ALTER TABLE "sales_order" ADD COLUMN "warehouse_id" bigint;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD COLUMN "warehouse_id" bigint;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD CONSTRAINT "stock_transfer_line_from_bin_id_warehouse_bin_id_fk" FOREIGN KEY ("from_bin_id") REFERENCES "public"."warehouse_bin"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD CONSTRAINT "stock_transfer_line_to_bin_id_warehouse_bin_id_fk" FOREIGN KEY ("to_bin_id") REFERENCES "public"."warehouse_bin"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD CONSTRAINT "stock_transfer_line_lot_id_inventory_lot_id_fk" FOREIGN KEY ("lot_id") REFERENCES "public"."inventory_lot"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_transfer_line" ADD CONSTRAINT "stock_transfer_line_serial_id_inventory_serial_id_fk" FOREIGN KEY ("serial_id") REFERENCES "public"."inventory_serial"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_order" ADD CONSTRAINT "sales_order_warehouse_id_warehouse_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouse"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_order" ADD CONSTRAINT "purchase_order_warehouse_id_warehouse_id_fk" FOREIGN KEY ("warehouse_id") REFERENCES "public"."warehouse"("id") ON DELETE no action ON UPDATE no action;