CREATE TABLE "pomelo_session" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"csrf_hash" text NOT NULL,
	"tenant_key" text NOT NULL,
	"database_name" text NOT NULL,
	"master_fn" text NOT NULL,
	"active_company_fn" text NOT NULL,
	"user_id" bigint NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"idle_expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_pomelo_session_idle_expiry" ON "pomelo_session" USING btree ("idle_expires_at");