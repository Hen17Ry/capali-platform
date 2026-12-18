import { api, expect, loginAs, test } from './fixtures'

interface ResourceItem {
  id: string
  title: string
}

/** Profil étudiant complet (niveau, date d'arrivée, présentation), condition d'accès à l'espace membre. */
async function completeStudentProfile(page: import('@playwright/test').Page) {
  const response = await api(page, 'PATCH', '/api/user/profile', {
    educationLevel: 'Master',
    arrivalDate: '2027-09',
    presentation: 'Je prépare un master à Lyon et je cherche des conseils pour mon installation.',
  })
  expect(response.ok(), 'profil complété').toBe(true)
}

async function titlesForLevel(page: import('@playwright/test').Page, level: string) {
  const response = await page.request.get(`/api/resources?level=${level}&perPage=50`)
  return ((await response.json()).data as ResourceItem[]).map((item) => item.title)
}

test.describe('espace membre', () => {
  test('RES-07 : profil à compléter d’abord, puis ressources de l’étape du membre, et d’elle seule', async ({
    page,
  }) => {
    await loginAs(page, 'newMember') // pré-départ, profil incomplet
    await page.goto('/dashboard')
    // Le cahier des charges demande un profil complet avant la mise en relation : l'espace y conduit d'abord.
    await expect(page).toHaveURL(/\/dashboard\/profile\?require_completion=1/)
    await page.locator('#profile-educationLevel').selectOption('Master')
    await page.locator('#profile-arrivalDate').fill('2027-09')
    await page
      .locator('#profile-presentation-student')
      .fill('Je prépare un master à Lyon et je cherche des conseils pour mon installation.')
    await page.getByRole('button', { name: 'Enregistrer le profil' }).click()
    await expect(page).toHaveURL(/\/dashboard$/)

    const section = page.getByRole('region', { name: 'Ressources pour votre étape' })
    await expect(section.getByRole('listitem').first()).toBeVisible()
    const shown = (await section.getByRole('listitem').allInnerTexts()).map((text) => text.trim())
    const predeparture = await titlesForLevel(page, 'predeparture')
    for (const item of shown) expect(predeparture.some((title) => item.includes(title))).toBe(true)
    await expect(
      section.getByRole('link', { name: 'Toutes les ressources de cette étape' })
    ).toHaveAttribute('href', /level=predeparture/)

    // Un nouvel arrivant voit celles du premier mois.
    await page.context().clearCookies()
    await loginAs(page, 'member')
    await completeStudentProfile(page)
    await page.goto('/dashboard')
    await expect(
      page
        .getByRole('region', { name: 'Ressources pour votre étape' })
        .getByRole('link', { name: 'Toutes les ressources de cette étape' })
    ).toHaveAttribute('href', /level=first_month/)
  })

  test('MEN-17 : 1 à 3 mentors recommandés, disponibles, menant à leur profil', async ({
    page,
  }) => {
    await loginAs(page, 'newMember')
    await completeStudentProfile(page)
    await page.goto('/dashboard')
    const heading = page.getByRole('heading', { name: 'Mentors recommandés pour vous' })
    await expect(heading).toBeVisible()
    const block = heading.locator('xpath=ancestor::div[contains(@class,"mt-12")][1]')
    const profiles = block.locator('a[href*="/dashboard/mentors/"]')
    const count = await profiles.count()
    expect(count).toBeGreaterThanOrEqual(1)
    expect(count).toBeLessThanOrEqual(3)
    // Un mentor complet (Serge Houngbo, capacité atteinte) n'est jamais recommandé.
    await expect(block.getByText('Serge Houngbo')).toHaveCount(0)
  })

  test('CNT-02 : test d’orientation sans compte, sans score, réponses gardées dans le navigateur', async ({
    page,
  }) => {
    const sent: string[] = []
    page.on('request', (request) => {
      if (request.method() !== 'GET' && request.url().includes('/api/')) sent.push(request.url())
    })
    await page.goto('/orientation')
    await expect(page.getByText(/n'a pas fait l'objet d'une validation scientifique/)).toBeVisible()
    await page.getByRole('button', { name: /Lycée & Études sup/ }).click()
    await page.getByRole('button', { name: /Commencer/ }).click()

    for (let index = 0; index < 80; index++) {
      if (await page.getByRole('heading', { name: /Ton profil/ }).isVisible()) break
      await page.locator('.opt-senior').first().click()
      await page.locator('.btn-next-senior').click()
    }
    await expect(page.getByRole('heading', { name: /Ton profil/ })).toBeVisible()
    await expect(
      page.getByText('des idées à explorer, pas un verdict', { exact: false })
    ).toBeVisible()
    // Classement entre dimensions, jamais une note ou un pourcentage de réussite.
    await expect(page.getByText(/rang \d sur 6/).first()).toBeVisible()
    expect(await page.locator('#s-result').innerText()).not.toMatch(/\d+\s?%/)
    expect(sent).toEqual([])
  })

  test('notification de mentorat accepté : visible et menant au suivi', async ({ page }) => {
    await loginAs(page, 'member')
    await page.goto('/dashboard/notifications')
    const notification = page.getByRole('link', { name: /Aïcha Dossou/ }).first()
    await expect(notification).toBeVisible()
    await notification.click()
    await expect(page).toHaveURL(/\/dashboard\/mentorship/)
  })

  test('inscription gratuite à un événement, puis refus d’une double inscription', async ({
    page,
  }) => {
    await loginAs(page, 'newMember')
    await page.goto('/events')
    await page
      .getByRole('link', { name: /Atelier : préparer son départ pour la rentrée/ })
      .first()
      .click()
    const register = page.getByRole('button', { name: "S'inscrire à l'événement" })
    await register.click()
    const dialog = page.getByRole('dialog', { name: "Inscription à l'événement" })
    await expect(dialog.getByLabel('Nom complet')).toHaveValue('Nadia Nouvelle')
    await dialog.getByRole('button', { name: "M'inscrire gratuitement" }).click()
    await expect(
      dialog.getByText('Inscription enregistrée. Vous allez recevoir un email de confirmation.')
    ).toBeVisible()

    // Seconde tentative : aucune nouvelle place n'est prise, le membre est informé qu'il est déjà inscrit.
    await page.reload()
    if (await register.isVisible()) {
      await register.click()
      await dialog.getByRole('button', { name: "M'inscrire gratuitement" }).click()
      await expect(dialog.getByRole('alert')).toHaveText('Vous êtes déjà inscrit à cet événement.')
    }
  })
})
