CREATE TABLE "designs" (
	"key" text PRIMARY KEY NOT NULL,
	"check_id" uuid,
	"spec" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "photo_checks" DROP CONSTRAINT "photo_checks_user_id_users_id_fk";
--> statement-breakpoint
ALTER TABLE "photo_checks" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "photo_checks" ADD COLUMN "requester" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "spec" jsonb;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "tier" text;--> statement-breakpoint
ALTER TABLE "designs" ADD CONSTRAINT "designs_check_id_photo_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."photo_checks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "photo_checks" ADD CONSTRAINT "photo_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photo_checks_source_idx" ON "photo_checks" USING btree ("source_url","created_at");--> statement-breakpoint
CREATE INDEX "photo_checks_requester_idx" ON "photo_checks" USING btree ("requester","created_at");