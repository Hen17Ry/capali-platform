ALTER TABLE "mentorship_requests" ADD COLUMN "closed_at" timestamp;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD COLUMN "closed_by" uuid;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD COLUMN "close_reason" text;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD CONSTRAINT "mentorship_requests_closed_by_users_id_fk" FOREIGN KEY ("closed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;