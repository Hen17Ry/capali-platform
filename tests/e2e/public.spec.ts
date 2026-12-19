import { expect, horizontalOverflow, test } from './fixtures'

/** Parcours public : navigation, langues, menu mobile au clavier, absence de contenu coupé sur petit écran. */
test.describe('visiteur', () => {
  test('de l’accueil au profil d’un mentor, puis en anglais, sans donnée privée', async ({
    page,
  }) => {
    await page.goto('/')
    await page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Mentorat' })
      .click()
    await expect(page).toHaveURL(/\/mentors$/)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

    await page.locator('main a[href^="/mentors/"]').first().click()
    await expect(page).toHaveURL(/\/mentors\/[\w-]+$/)
    // Profil public : ni adresse email ni numéro de téléphone (données privées).
    const text = await page.locator('main').innerText()
    expect(text).not.toMatch(/@(demo|e2e)\.capali\.invalid/)
    expect(text).not.toMatch(/\+\d{6,}/)
    await expect(page.getByRole('link', { name: /connecter/i }).first()).toBeVisible()

    await page.getByRole('button', { name: 'EN' }).first().click()
    await expect(page).toHaveURL(/\/en\/mentors\/[\w-]+$/)
    await expect(page.locator('html')).toHaveAttribute('lang', /^en/)
  })

  test('menu mobile : ouverture au clavier, focus dans le menu, Échap rend le focus', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 740 })
    await page.goto('/')
    const toggle = page.locator('button[aria-controls="main-nav"]')
    await expect(toggle).toHaveAccessibleName('Ouvrir le menu')
    await toggle.focus()
    await page.keyboard.press('Enter')
    await expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const firstLink = page
      .getByRole('navigation', { name: 'Navigation principale' })
      .getByRole('link', { name: 'Mentorat' })
    await expect(firstLink).toBeFocused()

    await page.keyboard.press('Escape')
    await expect(toggle).toBeFocused()
    await expect(toggle).toHaveAttribute('aria-expanded', 'false')
    // Menu fermé : ses liens sortent de l'ordre de tabulation.
    await expect(firstLink).toBeHidden()
  })

  for (const path of [
    '/',
    '/mentors',
    '/resources',
    '/events',
    '/forum',
    '/orientation',
    '/auth/login',
    '/auth/register',
  ]) {
    test(`320 px : rien n'est coupé sur ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 700 })
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const { offenders } = await horizontalOverflow(page)
      expect(offenders).toEqual([])
    })
  }

  test('le retour d’un paiement non confirmé n’affiche jamais un don réussi', async ({ page }) => {
    // Réponse du serveur simulée : le prestataire n'a pas encore confirmé (aucune transaction réelle).
    await page.route('**/api/donate/verify', (route) =>
      route.fulfill({ json: { status: 'pending' } })
    )
    await page.goto('/donate/success?session_id=cs_test_e2e_pending')
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(
      'Paiement en cours de confirmation'
    )
    await expect(page.getByText('Merci pour votre don !')).toHaveCount(0)
  })
})
