-- Custom SQL migration file, put your code below! --
-- Jusqu'ici, la suspension d'un compte renseignait deleted_at (aucune suppression RGPD n'existait).
-- On déplace ces dates vers suspended_at : deleted_at est désormais réservé aux comptes supprimés et anonymisés.
UPDATE "users" SET "suspended_at" = "deleted_at", "deleted_at" = NULL WHERE "deleted_at" IS NOT NULL;
