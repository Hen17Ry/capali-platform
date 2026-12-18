import { html, htmlToText, type SafeHtml } from './html'
import { button, heading, infoBox, layout, link, list, paragraph, quote, signature, small, strong, type LayoutOptions } from './layout'

export interface RenderedEmail {
  subject: string
  html: string
  text: string
}

interface Ctx {
  appUrl: string
}

function build(subject: string, content: SafeHtml, options: LayoutOptions): RenderedEmail {
  const rendered = layout(content, options)
  return { subject, html: rendered, text: htmlToText(rendered) }
}

const url = (ctx: Ctx, path: string) => `${ctx.appUrl}${path}`

// ─── Compte ────────────────────────────────────────────────────────────────

export function welcomeEmail(ctx: Ctx, p: { name: string }) {
  return build('Bienvenue sur CAP ALI ! 🎉', html`
${heading(`Bienvenue dans la communauté CAP ALI, ${p.name} ! 👋`)}
${paragraph('Nous sommes ravis de t\'accueillir. La plateforme t\'accompagne tout au long de ton parcours : études, orientation, installation en France.')}
${paragraph('Pour bien démarrer :')}
${list([
    html`Passer le ${link('test d\'orientation gratuit', url(ctx, '/orientation'))}`,
    html`Découvrir les ${link('ressources', url(ctx, '/resources'))}`,
    html`Trouver un ${link('mentor', url(ctx, '/dashboard/mentors'))}`,
    html`Échanger sur le ${link('forum', url(ctx, '/forum'))}`,
  ])}
${button('Accéder à mon espace', url(ctx, '/dashboard'))}
${signature()}`, { appUrl: ctx.appUrl, preheader: 'Ton compte CAP ALI est prêt.' })
}

export function emailVerificationEmail(ctx: Ctx, p: { name: string, link: string }) {
  return build('Confirmez votre adresse email', html`
${heading('Confirmez votre adresse email')}
${paragraph(html`Bonjour ${strong(p.name)},`)}
${paragraph('Pour activer toutes les fonctionnalités de CAP ALI (mentorat, forum, messagerie), confirmez votre adresse email. Ce lien est valable 48 heures.')}
${button('Confirmer mon adresse', p.link)}
${small(html`Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>${p.link}`)}
${small('Vous n\'êtes pas à l\'origine de cette inscription ? Ignorez simplement cet email.')}`,
  { appUrl: ctx.appUrl, preheader: 'Un clic pour activer votre compte.' })
}

export function passwordResetEmail(ctx: Ctx, p: { name: string, link: string }) {
  return build('Réinitialisation de votre mot de passe', html`
${heading('Réinitialisation de mot de passe')}
${paragraph(html`Bonjour ${strong(p.name)},`)}
${paragraph('Nous avons reçu une demande de réinitialisation du mot de passe de votre compte. Ce lien est valable 1 heure et ne peut servir qu\'une fois.')}
${button('Choisir un nouveau mot de passe', p.link)}
${small(html`Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br>${p.link}`)}
${small('Vous n\'avez rien demandé ? Ignorez cet email : votre mot de passe reste inchangé.')}`,
  { appUrl: ctx.appUrl })
}

export function securityAlertEmail(ctx: Ctx, p: { details: string }) {
  return build('Alerte de sécurité sur votre compte', html`
${heading('Activité sensible sur votre compte')}
${paragraph(p.details)}
${paragraph('Si vous êtes à l\'origine de cette action, vous n\'avez rien à faire. Sinon, réinitialisez immédiatement votre mot de passe et contactez-nous.')}
${button('Réinitialiser mon mot de passe', url(ctx, '/auth/forgot-password'))}`, { appUrl: ctx.appUrl })
}

export function accountDeletedEmail(ctx: Ctx, p: { name: string }) {
  return build('Votre compte CAP ALI a été supprimé', html`
${heading('Votre compte a été supprimé')}
${paragraph(html`Bonjour ${strong(p.name)},`)}
${paragraph('Comme vous l\'avez demandé, votre compte et vos données personnelles ont été supprimés. Vos anciennes contributions publiques (forum) sont désormais anonymes.')}
${paragraph('Merci d\'avoir fait partie de la communauté. Vous serez toujours le bienvenu.')}
${signature()}`, { appUrl: ctx.appUrl, reason: 'Dernier message lié à votre ancien compte CAP ALI.' })
}

// ─── Mentorat ──────────────────────────────────────────────────────────────

export function newMentorshipRequestEmail(ctx: Ctx, p: { menteeName: string, message: string }) {
  return build('Nouvelle demande de mentorat', html`
${heading('Nouvelle demande de mentorat 🎓')}
${paragraph(html`${strong(p.menteeName)} souhaite que vous soyez son mentor. Son message :`)}
${quote(p.message)}
${paragraph('Vous avez 5 jours ouvrables pour répondre ; sans réponse, la demande sera annulée automatiquement.')}
${button('Répondre à la demande', url(ctx, '/dashboard/mentorship'))}`, { appUrl: ctx.appUrl })
}

export function mentorshipResponseEmail(ctx: Ctx, p: { mentorName: string, accepted: boolean, note?: string | null }) {
  const body = p.accepted
    ? html`
${heading('Demande acceptée ! 🎉')}
${paragraph(html`Bonne nouvelle : ${strong(p.mentorName)} a accepté votre demande de mentorat. Vous pouvez dès maintenant échanger depuis votre messagerie pour organiser votre premier rendez-vous.`)}
${button('Ouvrir la messagerie', url(ctx, '/dashboard/messages'))}`
    : html`
${heading('Mise à jour de votre demande')}
${paragraph(html`${strong(p.mentorName)} n'est pas disponible pour vous accompagner pour le moment.`)}
${p.note ? html`${paragraph('Son message :')}${quote(p.note)}` : ''}
${paragraph('Ne vous découragez pas : d\'autres mentors peuvent vous aider.')}
${button('Voir d\'autres mentors', url(ctx, '/dashboard/mentors'))}`
  return build(p.accepted ? 'Demande de mentorat acceptée 🎉' : 'Mise à jour de votre demande de mentorat', body, { appUrl: ctx.appUrl })
}

export function mentorshipExpiredEmail(ctx: Ctx, p: { mentorName: string }) {
  return build('Votre demande de mentorat a expiré', html`
${heading('Votre demande a expiré')}
${paragraph(html`${strong(p.mentorName)} n'a pas pu répondre à votre demande dans le délai de 5 jours ouvrables : elle a été annulée automatiquement.`)}
${paragraph('Vous pouvez dès maintenant envoyer une demande à un autre mentor.')}
${button('Trouver un mentor', url(ctx, '/dashboard/mentors'))}`, { appUrl: ctx.appUrl })
}

export function mentorshipClosedEmail(ctx: Ctx, p: { closedByName: string, reason?: string | null }) {
  return build('Fin de votre relation de mentorat', html`
${heading('Relation de mentorat clôturée')}
${paragraph(html`${strong(p.closedByName)} a clôturé votre relation de mentorat sur CAP ALI.`)}
${p.reason ? html`${paragraph('Motif indiqué :')}${quote(p.reason)}` : ''}
${paragraph('Merci pour ces échanges. L\'historique reste consultable dans votre espace.')}
${button('Mon espace', url(ctx, '/dashboard'))}`, { appUrl: ctx.appUrl })
}

export function mentorApplicationAcceptedEmail(ctx: Ctx, p: { name: string }) {
  return build('Votre candidature de mentor est validée ! 🎉', html`
${heading(`Félicitations ${p.name} ! 🎉`)}
${paragraph(html`Votre candidature de mentor a été ${strong('validée')} par notre équipe. Votre profil est maintenant visible des membres.`)}
${paragraph('Pensez à vérifier vos disponibilités et votre nombre maximal de mentorés dans votre profil.')}
${button('Accéder à mon espace', url(ctx, '/dashboard/mentorship'))}`, { appUrl: ctx.appUrl })
}

export function mentorApplicationRefusedEmail(ctx: Ctx, p: { name: string }) {
  return build('Votre candidature de mentor', html`
${heading('Mise à jour de votre candidature')}
${paragraph(html`Bonjour ${strong(p.name)},`)}
${paragraph('Après examen de votre profil, nous ne pouvons pas valider votre candidature de mentor pour le moment.')}
${paragraph('Merci pour votre intérêt : vous restez le bienvenu sur le forum et lors de nos événements.')}`, { appUrl: ctx.appUrl })
}

export function orientationResultEmail(ctx: Ctx, p: { name: string, profileType: string, details: string }) {
  return build('Vos résultats au test d\'orientation CAP ALI', html`
${heading('Vos résultats au test d\'orientation 🎯')}
${paragraph(html`Bonjour ${p.name}, voici le récapitulatif de votre profil :`)}
${infoBox([['Profil dominant', p.profileType]])}
${quote(p.details)}
${button('Voir les ressources recommandées', url(ctx, '/resources'))}`, { appUrl: ctx.appUrl })
}

// ─── Dons et événements ────────────────────────────────────────────────────

export function donationConfirmationEmail(ctx: Ctx, p: { amount: string, date: string }) {
  return build('Merci pour votre don ! ❤️', html`
${heading('Merci pour votre don ! ❤️')}
${paragraph('Votre générosité nous permet de continuer à accompagner les jeunes Africains dans leur parcours.')}
${infoBox([['Montant', p.amount], ['Date', p.date]])}
${signature()}`, { appUrl: ctx.appUrl, reason: 'Vous recevez cet email suite à votre don à CAP ALI.' })
}

export function eventRegistrationEmail(ctx: Ctx, p: {
  eventName: string, date: string, place: string, isPaid: boolean, amountEur: number, transactionId: string
}) {
  return build(`Inscription confirmée : ${p.eventName}`, html`
${heading('Votre inscription est confirmée ! 🎉')}
${paragraph(html`Vous êtes inscrit(e) à ${strong(p.eventName)}.`)}
${infoBox([['Date et heure', p.date], ['Lieu ou lien', p.place]])}
${p.isPaid ? html`${paragraph(strong('Reçu de paiement'))}${infoBox([
    ['Montant réglé', `${p.amountEur} €`],
    ['Référence', p.transactionId],
    ['Date', new Date().toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris' })],
  ])}` : ''}
${signature()}`, { appUrl: ctx.appUrl, reason: 'Vous recevez cet email suite à votre inscription à un événement CAP ALI.' })
}

export function eventReminderEmail(ctx: Ctx, p: { eventName: string, date: string, place: string, eventId: string }) {
  return build(`Rappel : ${p.eventName} dans 48 h`, html`
${heading('C\'est bientôt ! ⏰')}
${paragraph(html`${strong(p.eventName)} commence dans 48 heures.`)}
${infoBox([['Date et heure', p.date], ['Lieu ou lien', p.place]])}
${button('Voir l\'événement', url(ctx, `/events/${p.eventId}`))}`, { appUrl: ctx.appUrl, reason: 'Vous recevez ce rappel car vous êtes inscrit(e) à cet événement.' })
}

/**
 * Nouvelle demande d'inscription pour une adresse déjà inscrite à l'événement : seul le titulaire de l'adresse
 * reçoit l'information (rien n'est révélé ni modifié pour la personne qui a fait la demande).
 */
export function eventRegistrationNoticeEmail(ctx: Ctx, p: { eventName: string, date: string, eventId: string, resumeLink: string | null }) {
  if (!p.resumeLink) {
    return build(`Votre inscription : ${p.eventName}`, html`
${heading('Vous êtes déjà inscrit(e) ✅')}
${paragraph(html`Une nouvelle demande d'inscription à ${strong(p.eventName)} (${p.date}) a été faite avec votre adresse. Votre inscription existante est confirmée et n'a pas été modifiée.`)}
${paragraph('Si vous n\'êtes pas à l\'origine de cette demande, vous pouvez ignorer ce message.')}
${button('Voir l\'événement', url(ctx, `/events/${p.eventId}`))}`, { appUrl: ctx.appUrl, reason: 'Vous recevez ce message car votre adresse est inscrite à cet événement.' })
  }
  return build(`Reprendre votre inscription : ${p.eventName}`, html`
${heading('Reprendre votre inscription')}
${paragraph(html`Une inscription à ${strong(p.eventName)} (${p.date}) attend son paiement pour votre adresse. Pour la reprendre, utilisez le lien ci-dessous : il est valable 30 minutes et une seule fois.`)}
${button('Reprendre mon inscription', p.resumeLink)}
${paragraph('Si vous n\'êtes pas à l\'origine de cette demande, ignorez ce message : votre inscription n\'a pas été modifiée.')}`, { appUrl: ctx.appUrl, reason: 'Vous recevez ce message car une inscription à cet événement a été demandée avec votre adresse.' })
}

export function newEventAlertEmail(ctx: Ctx, p: { title: string, link: string, unsubscribeUrl: string }) {
  return build(`Nouvel événement : ${p.title}`, html`
${heading('Nouvel événement CAP ALI 📅')}
${paragraph('Nous venons de publier un événement qui pourrait vous intéresser :')}
${paragraph(strong(p.title))}
${button('Voir l\'événement', p.link)}`, {
    appUrl: ctx.appUrl,
    unsubscribeUrl: p.unsubscribeUrl,
    reason: 'Vous recevez cette alerte car les notifications par email sont activées dans votre profil.',
  })
}

export function newResourceAlertEmail(ctx: Ctx, p: { title: string, link: string, unsubscribeUrl: string }) {
  return build(`Nouvelle ressource : ${p.title}`, html`
${heading('Nouvelle ressource disponible 📚')}
${paragraph('Une nouvelle ressource vient d\'être publiée :')}
${paragraph(strong(p.title))}
${button('Lire la ressource', p.link)}`, {
    appUrl: ctx.appUrl,
    unsubscribeUrl: p.unsubscribeUrl,
    reason: 'Vous recevez cette alerte car les notifications par email sont activées dans votre profil.',
  })
}

// ─── Forum ─────────────────────────────────────────────────────────────────

export function forumReplyEmail(ctx: Ctx, p: { threadTitle: string, authorName: string, threadId: string }) {
  return build(`Nouvelle réponse : ${p.threadTitle}`, html`
${heading('Nouvelle réponse sur le forum 💬')}
${paragraph(html`${strong(p.authorName)} a répondu à votre discussion « ${p.threadTitle} ».`)}
${button('Voir la réponse', url(ctx, `/forum/${p.threadId}`))}`, { appUrl: ctx.appUrl })
}

export function forumMentionEmail(ctx: Ctx, p: { threadTitle: string, authorName: string, threadId: string }) {
  return build(`${p.authorName} vous a mentionné`, html`
${heading('On vous a mentionné 🔔')}
${paragraph(html`${strong(p.authorName)} vous a mentionné dans la discussion « ${p.threadTitle} ».`)}
${button('Voir le message', url(ctx, `/forum/${p.threadId}`))}`, { appUrl: ctx.appUrl })
}

// ─── Newsletter et administration ──────────────────────────────────────────

export function newsletterWelcomeEmail(ctx: Ctx, p: { unsubscribeUrl: string }) {
  return build('Votre inscription à la newsletter CAP ALI', html`
${heading('Merci de vous être abonné(e) ! 📰')}
${paragraph('Vous recevrez nos actualités, ressources et événements directement dans votre boîte mail.')}
${button('Visiter CAP ALI', ctx.appUrl)}`, {
    appUrl: ctx.appUrl,
    unsubscribeUrl: p.unsubscribeUrl,
    reason: 'Vous recevez cet email car vous vous êtes inscrit(e) à la newsletter CAP ALI.',
  })
}

/** Newsletter : `contentHtml` est du HTML déjà assaini (DOMPurify) côté serveur. */
export function newsletterEmail(ctx: Ctx, p: { subject: string, contentHtml: SafeHtml, unsubscribeUrl: string }) {
  return build(p.subject, html`${p.contentHtml}`, {
    appUrl: ctx.appUrl,
    unsubscribeUrl: p.unsubscribeUrl,
    reason: 'Vous recevez cet email car vous êtes inscrit(e) à la newsletter CAP ALI.',
  })
}

export function adminAlertEmail(ctx: Ctx, p: { title: string, message: string }) {
  return build(`[CAP ALI admin] ${p.title}`, html`
${heading('Alerte administrateur 🚨')}
${infoBox([['Sujet', p.title]])}
${quote(p.message)}
${button('Ouvrir le back-office', url(ctx, '/admin'))}`, { appUrl: ctx.appUrl, reason: 'Notification interne du back-office CAP ALI.' })
}
