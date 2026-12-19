<template>
  <footer class="footer on-dark">
    <!-- Tri-color top bar -->
    <div class="footer__bar" aria-hidden="true" />

    <div class="container">
      <div class="footer__grid">
        <!-- Brand -->
        <div class="footer__brand">
          <div class="footer__logo">
            <NuxtImg format="webp" src="/logo-192.png" alt="" width="48" height="48" loading="lazy" />
            <span>CAP <strong>ALI</strong></span>
          </div>
          <p class="footer__desc">{{ $t('footer.description') }}</p>
          <div class="footer__socials">
            <a href="https://www.tiktok.com/@cap_ali" target="_blank" rel="noopener noreferrer" :aria-label="$t('footer.social', { network: 'TikTok' })" class="footer__social">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1 0-5.78c.27 0 .54.04.8.1v-3.5a6.37 6.37 0 0 0-.8-.05A6.34 6.34 0 0 0 3.15 15.3 6.34 6.34 0 0 0 9.49 21.6a6.34 6.34 0 0 0 6.34-6.34V8.7a8.16 8.16 0 0 0 3.76.92V6.69z"/></svg>
            </a>
            <a href="https://www.instagram.com/cap_ali" target="_blank" rel="noopener noreferrer" :aria-label="$t('footer.social', { network: 'Instagram' })" class="footer__social">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
            </a>
            <a href="https://www.linkedin.com/company/cap-ali" target="_blank" rel="noopener noreferrer" :aria-label="$t('footer.social', { network: 'LinkedIn' })" class="footer__social">
              <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/></svg>
            </a>
          </div>
        </div>

        <!-- Navigation -->
        <div class="footer__col">
          <h2 class="footer__col-title">{{ $t('footer.nav_title') }}</h2>
          <ul>
            <li><NuxtLinkLocale to="/#association">{{ $t('nav.about') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/mentors">{{ $t('nav.mentorship') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/resources">{{ $t('nav.resources') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/events">{{ $t('nav.events') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/forum">{{ $t('nav.forum') }}</NuxtLinkLocale></li>
          </ul>
        </div>

        <!-- Resources -->
        <div class="footer__col">
          <h2 class="footer__col-title">{{ $t('footer.resources_title') }}</h2>
          <ul>
            <li><NuxtLinkLocale to="/orientation">{{ $t('nav.orientation') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/galleries">{{ $t('nav.gallery') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/auth/register?profil=mentor">{{ $t('pathways.links.become_mentor') }}</NuxtLinkLocale></li>
            <li><button type="button" class="footer__link-button" @click="openDonation">{{ $t('nav.donate') }}</button></li>
            <li><a :href="`mailto:${contactEmail}`">{{ $t('footer.contact_us') }}</a></li>
          </ul>
        </div>

        <!-- Legal -->
        <div class="footer__col">
          <h2 class="footer__col-title">{{ $t('footer.legal_title') }}</h2>
          <ul>
            <li><NuxtLinkLocale to="/politique-confidentialite">{{ $t('footer.privacy') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/conditions-utilisation">{{ $t('footer.terms') }}</NuxtLinkLocale></li>
            <li><NuxtLinkLocale to="/mentions-legales">{{ $t('footer.legal_notices') }}</NuxtLinkLocale></li>
          </ul>
        </div>
      </div>

      <div class="footer__bottom">
        <p>{{ $t('footer.copyright', { year: new Date().getFullYear() }) }}</p>
        <p class="footer__made">{{ $t('footer.made_with') }}</p>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
const { contactEmail } = useLegalInfo()
const { open: openDonation } = useDonationModal()
</script>

<style scoped>
.footer { background: var(--neutral-900); color: var(--neutral-300); padding-top: 0; }

.footer__bar { height: 4px; background: linear-gradient(90deg, var(--green-500) 33%, var(--gold-400) 33% 66%, var(--red-500) 66%); }

.footer__grid { display: grid; grid-template-columns: 2fr 1fr 1fr 1fr; gap: var(--space-10); padding: var(--space-16) 0 var(--space-12); }

/* Brand */
.footer__logo { display: flex; align-items: center; gap: var(--space-3); margin-bottom: var(--space-4); }
.footer__logo img { width: 48px; height: 48px; border-radius: var(--radius-full); }
.footer__logo span { font-family: var(--font-serif); font-size: var(--text-xl); color: var(--neutral-0); }
.footer__logo strong { color: var(--gold-400); }

.footer__desc { font-size: var(--text-sm); line-height: 1.7; color: var(--neutral-400); margin-bottom: var(--space-6); max-width: 320px; }

.footer__socials { display: flex; gap: var(--space-3); }
.footer__social { width: 44px; height: 44px; border-radius: var(--radius-full); background: rgba(255,255,255,0.06); display: flex; align-items: center; justify-content: center; color: var(--neutral-400); transition: all var(--transition-base); }
.footer__social:hover { background: var(--green-500); color: var(--neutral-0); }

/* Columns */
.footer__col-title { font-size: var(--text-sm); font-weight: 600; color: var(--neutral-0); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: var(--space-4); }
.footer__col ul { display: flex; flex-direction: column; gap: var(--space-2); }
.footer__col a, .footer__link-button { font-size: var(--text-sm); color: #c9cdc9; transition: color var(--transition-fast); display: inline-block; padding: 6px 0; }
.footer__link-button { text-align: left; }
.footer__col a:hover, .footer__link-button:hover { color: var(--gold-300); text-decoration: underline; text-underline-offset: 3px; }

/* Bottom */
.footer__bottom { display: flex; justify-content: space-between; align-items: center; padding: var(--space-6) 0; border-top: 1px solid rgba(255,255,255,0.08); font-size: var(--text-sm); color: var(--neutral-400); }

.footer__made { color: var(--neutral-400); }

@media (max-width: 768px) {
  .footer__grid { grid-template-columns: 1fr 1fr; gap: var(--space-8); }
  .footer__brand { grid-column: 1 / -1; }
  .footer__bottom { flex-direction: column; gap: var(--space-2); text-align: center; }
}

@media (max-width: 480px) {
  .footer__grid { grid-template-columns: 1fr 1fr; gap: var(--space-8) var(--space-6); padding-top: var(--space-12); }
  .footer__brand { grid-column: 1 / -1; }
}
</style>
