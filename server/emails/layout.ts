import { html, raw, safeUrl, type SafeHtml } from './html'

/** Charte graphique CAP ALI (vert #1B6B3A, Inter). Styles en ligne : seule option fiable dans les clients mail. */
const COLORS = { green: '#1B6B3A', text: '#334155', heading: '#0f172a', muted: '#64748b', border: '#e2e8f0', box: '#eef7f2', page: '#f1f5f9' }
const FONT = 'Inter, Helvetica, Arial, sans-serif'

export interface LayoutOptions {
  appUrl: string
  preheader?: string
  /** Lien de désinscription (newsletters et alertes) : affiché en pied de page. */
  unsubscribeUrl?: string
  /** Raison de l'envoi, affichée en pied de page. */
  reason?: string
}

export function layout(content: SafeHtml, options: LayoutOptions): string {
  const reason = options.reason ?? 'Vous recevez cet email car vous avez un compte sur la plateforme CAP ALI.'
  return html`<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>CAP ALI</title>
</head>
<body style="margin:0;padding:0;background-color:${COLORS.page};font-family:${FONT};">
${options.preheader ? html`<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${options.preheader}</div>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${COLORS.page};padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;">
<tr><td style="padding:32px 32px 8px 32px;text-align:center;">
<img src="${safeUrl(`${options.appUrl}/logo.png`)}" width="96" alt="CAP ALI" style="display:inline-block;width:96px;height:auto;border:0;">
</td></tr>
<tr><td style="padding:16px 32px 8px 32px;font-size:16px;line-height:1.6;color:${COLORS.text};">
${content}
</td></tr>
<tr><td style="padding:8px 32px 32px 32px;">
<hr style="border:none;border-top:1px solid ${COLORS.border};margin:24px 0;">
<p style="margin:0;font-size:13px;line-height:1.5;color:${COLORS.muted};text-align:center;">
${reason}<br>
<a href="${safeUrl(options.appUrl)}" style="color:${COLORS.green};text-decoration:none;font-weight:600;">CAP ALI</a> · Tracer le chemin de l'avenir
${options.unsubscribeUrl ? html`<br><a href="${safeUrl(options.unsubscribeUrl)}" style="color:${COLORS.muted};">Se désinscrire</a>` : ''}
</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`.value
}

export const heading = (text: string) =>
  html`<h1 style="margin:0 0 20px 0;font-size:22px;line-height:1.3;font-weight:700;color:${COLORS.heading};">${text}</h1>`

export const paragraph = (content: string | SafeHtml) =>
  html`<p style="margin:0 0 16px 0;">${content}</p>`

export const strong = (text: string) => html`<strong>${text}</strong>`

export const button = (label: string, url: string) =>
  html`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px 0;"><tr><td style="border-radius:8px;background-color:${COLORS.green};">
<a href="${safeUrl(url)}" style="display:inline-block;padding:14px 24px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${label}</a>
</td></tr></table>`

export const infoBox = (rows: Array<[string, string]>) =>
  html`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px 0;background-color:${COLORS.box};border-radius:8px;">
<tr><td style="padding:16px 20px;">${rows.map(([label, value]) => html`<p style="margin:4px 0;"><strong>${label} :</strong> ${value}</p>`)}</td></tr></table>`

export const quote = (text: string) =>
  html`<blockquote style="margin:0 0 20px 0;padding:12px 16px;border-left:4px solid ${COLORS.green};background-color:${COLORS.page};white-space:pre-line;">${text}</blockquote>`

export const list = (items: SafeHtml[]) =>
  html`<ul style="margin:0 0 24px 0;padding-left:20px;">${items.map(item => html`<li style="margin-bottom:8px;">${item}</li>`)}</ul>`

export const link = (label: string, url: string) =>
  html`<a href="${safeUrl(url)}" style="color:${COLORS.green};font-weight:600;">${label}</a>`

export const small = (content: string | SafeHtml) =>
  html`<p style="margin:0 0 16px 0;font-size:13px;color:${COLORS.muted};">${content}</p>`

export const signature = () => paragraph(html`À très vite !<br>${strong('L\'équipe CAP ALI')}`)

export { raw }
