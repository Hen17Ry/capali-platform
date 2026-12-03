ALTER TABLE "users" ADD COLUMN "terms_accepted_at" timestamp;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspended_at" timestamp;--> statement-breakpoint
ALTER TABLE "event_attendees" ADD CONSTRAINT "event_attendees_transaction_id_unique" UNIQUE("transaction_id");--> statement-breakpoint
ALTER TABLE "donations" ADD CONSTRAINT "donations_transaction_id_unique" UNIQUE("transaction_id");