-- Custom SQL migration file, put your code below! --
-- La vérification d'email devient obligatoire pour les nouveaux comptes. Les comptes existants, déjà actifs
-- avant cette règle, sont considérés comme vérifiés pour ne pas bloquer leurs utilisateurs.
UPDATE "users" SET "email_verified_at" = "created_at" WHERE "email_verified_at" IS NULL;
