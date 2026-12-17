CREATE TYPE "public"."payment_attempt_provider" AS ENUM('stripe', 'kkiapay');--> statement-breakpoint
CREATE TYPE "public"."payment_attempt_status" AS ENUM('pending', 'succeeded', 'failed', 'expired', 'refunded', 'partially_refunded', 'needs_review');--> statement-breakpoint
CREATE TYPE "public"."payment_purpose" AS ENUM('donation', 'event_ticket');--> statement-breakpoint
ALTER TYPE "public"."payment_status" ADD VALUE 'refunded';--> statement-breakpoint
ALTER TYPE "public"."donation_status" ADD VALUE 'refunded';--> statement-breakpoint
CREATE TABLE "payment_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"reference" varchar(40) NOT NULL,
	"provider" "payment_attempt_provider" NOT NULL,
	"purpose" "payment_purpose" NOT NULL,
	"donation_id" uuid,
	"attendee_id" uuid,
	"amount" integer NOT NULL,
	"currency" varchar(3) NOT NULL,
	"status" "payment_attempt_status" DEFAULT 'pending' NOT NULL,
	"provider_reference" varchar(255),
	"provider_payment_id" varchar(255),
	"amount_refunded" integer DEFAULT 0 NOT NULL,
	"failure_reason" varchar(300),
	"check_count" integer DEFAULT 0 NOT NULL,
	"last_checked_at" timestamp,
	"next_check_at" timestamp,
	"confirmed_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_attempts_reference_unique" UNIQUE("reference"),
	CONSTRAINT "payment_attempts_provider_reference_unique" UNIQUE("provider_reference")
);
--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid,
	"source" varchar(20) NOT NULL,
	"type" varchar(50) NOT NULL,
	"provider_reference" varchar(255),
	"detail" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_donation_id_donations_id_fk" FOREIGN KEY ("donation_id") REFERENCES "public"."donations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_attendee_id_event_attendees_id_fk" FOREIGN KEY ("attendee_id") REFERENCES "public"."event_attendees"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_attempt_id_payment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."payment_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "payment_attempts_due_idx" ON "payment_attempts" USING btree ("status","next_check_at");--> statement-breakpoint
CREATE INDEX "payment_attempts_donation_idx" ON "payment_attempts" USING btree ("donation_id");--> statement-breakpoint
CREATE INDEX "payment_attempts_attendee_idx" ON "payment_attempts" USING btree ("attendee_id");--> statement-breakpoint
CREATE INDEX "payment_attempts_payment_id_idx" ON "payment_attempts" USING btree ("provider_payment_id");--> statement-breakpoint
CREATE INDEX "payment_events_attempt_idx" ON "payment_events" USING btree ("attempt_id","created_at");--> statement-breakpoint
CREATE INDEX "payment_events_reference_idx" ON "payment_events" USING btree ("provider_reference");