/**
 * Catégories du forum (PD-12) : les 8 thèmes des ressources et « general ». Même liste que FORUM_CATEGORIES côté
 * serveur (server/utils/forum.ts), vérifiée par tests/unit/forum-categories.test.ts.
 */
export const FORUM_CATEGORY_CODES = ['general', 'logement', 'banque', 'etudes', 'emploi', 'vie_quotidienne', 'sante', 'orientation', 'droits'] as const
export type ForumCategoryCode = typeof FORUM_CATEGORY_CODES[number]
