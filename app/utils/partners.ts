/**
 * Partenaires affichés sur l'accueil. Liste volontairement vide : n'y ajouter qu'un partenaire dont l'accord
 * (nom et logo) a été confirmé par l'association. Logo : fichier dans public/partners/.
 */
export interface Partner {
  name: string
  logo: string
  url: string
}

export const PARTNERS: Partner[] = []
