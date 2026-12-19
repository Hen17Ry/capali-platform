CREATE TYPE "public"."mentor_review_status" AS ENUM('pending', 'validated', 'refused', 'info_requested');--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'mentorship_cancelled';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'mentorship_expired';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'mentorship_closed';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'mentor_application';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'forum_mention';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'forum_moderation';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'event_reminder';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'account_security';--> statement-breakpoint
ALTER TYPE "public"."notif_type" ADD VALUE 'new_message';--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"action" varchar(80) NOT NULL,
	"target_type" varchar(40),
	"target_id" varchar(64),
	"metadata" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "notif_in_app" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "locale" varchar(5) DEFAULT 'fr' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "whatsapp" varchar(30);--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "review_status" "mentor_review_status" DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "reviewed_at" timestamp;--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "mentorship_requests" ADD COLUMN "accepted_at" timestamp;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "view_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "oauth_accounts" ADD COLUMN "email" varchar(255);--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_logs_created_idx" ON "audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_logs_target_idx" ON "audit_logs" USING btree ("target_type","target_id");--> statement-breakpoint
CREATE INDEX "audit_logs_actor_idx" ON "audit_logs" USING btree ("actor_id");--> statement-breakpoint
ALTER TABLE "mentor_profiles" ADD CONSTRAINT "mentor_profiles_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_accounts_provider_account_unique" ON "oauth_accounts" USING btree ("provider","provider_account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "oauth_accounts_user_provider_unique" ON "oauth_accounts" USING btree ("user_id","provider");--> statement-breakpoint
-- Candidatures déjà validées avant l'ajout du suivi des décisions : statut « validée », date de validation reprise.
UPDATE "mentor_profiles" SET "review_status" = 'validated', "reviewed_at" = "validated_at" WHERE "is_validated" = true;--> statement-breakpoint
-- Mises en relation antérieures : la date d'acceptation n'était pas enregistrée ; la dernière mise à jour de la
-- demande (acceptation, ou clôture pour une relation terminée) en est l'approximation la plus proche.
UPDATE "mentorship_requests" SET "accepted_at" = "updated_at" WHERE "status" IN ('accepted', 'closed') AND "accepted_at" IS NULL;
