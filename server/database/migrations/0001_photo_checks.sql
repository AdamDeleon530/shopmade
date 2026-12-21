CREATE TABLE "photo_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"source_url" text,
	"result" jsonb NOT NULL,
	"dims" jsonb,
	"model" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "check_id" uuid;--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "answers" jsonb;--> statement-breakpoint
ALTER TABLE "photo_checks" ADD CONSTRAINT "photo_checks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "photo_checks_user_idx" ON "photo_checks" USING btree ("user_id","created_at");--> statement-breakpoint
ALTER TABLE "plans" ADD CONSTRAINT "plans_check_id_photo_checks_id_fk" FOREIGN KEY ("check_id") REFERENCES "public"."photo_checks"("id") ON DELETE set null ON UPDATE no action;