CREATE TABLE "diagram_reads" (
	"image_key" text PRIMARY KEY NOT NULL,
	"result" jsonb NOT NULL,
	"model" text NOT NULL,
	"requester" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "diagram_reads_requester_idx" ON "diagram_reads" USING btree ("requester","created_at");--> statement-breakpoint
CREATE INDEX "diagram_reads_created_idx" ON "diagram_reads" USING btree ("created_at");