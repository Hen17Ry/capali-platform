import { ACCOUNTS, E2E_PASSWORD, NEW_ACCOUNT_PASSWORD } from './env'
import { expect, loginAs, test } from './fixtures'

const DONE_TITLE = 'Vérifiez votre boîte de réception'

test.describe('inscription et connexion', () => {
  test('AUTH-05 : le profil mentor ouvre le formulaire étendu et crée une candidature à examiner', async ({
    page,
  }) => {
    const email = `mentor.${Date.now()}@e2e.capali.invalid`
    await page.goto('/auth/register?profil=mentor')
    await expect(page.getByRole('radio', { name: /^Mentor/ })).toBeChecked()

    await page.getByLabel('Nom complet').fill('Mireille Nouvelle-Mentore')
    await page.getByLabel('Ville en France').fill('Lille')
    // Le domaine devient obligatoire pour un mentor : l'étape suivante le réclame.
    await page.getByRole('button', { name: 'Continuer', exact: true }).click()
    await expect(page.getByRole('main').getByRole('alert')).toBeVisible()
    await page.getByLabel(/Domaine/).fill('Comptabilité')
    await page.getByRole('button', { name: 'Continuer', exact: true }).click()

    // Étape 2 : champs propres aux mentors (sujets, disponibilité, capacité, format, motivation).
    await expect(page.getByRole('group', { name: /Sur quoi pouvez-vous aider/ })).toBeVisible()
    await expect(page.getByLabel(/Nombre maximum de mentoré/)).toBeVisible()
    await page.getByRole('checkbox', { name: /Logement/ }).check({ force: true })
    await page.getByRole('checkbox', { name: /distance/ }).check({ force: true })
    await page
      .getByLabel(/motive/)
      .fill('Aider les étudiants qui arrivent à Lille comme on m’a aidée à mon arrivée.')
    await page.getByRole('button', { name: 'Continuer', exact: true }).click()

    await page.getByLabel('Email').fill(email)
    await page.getByRole('textbox', { name: 'Mot de passe *', exact: true }).fill(NEW_ACCOUNT_PASSWORD)
    await page.getByRole('textbox', { name: 'Confirmer le mot de passe *' }).fill(NEW_ACCOUNT_PASSWORD)
    await page.getByRole('checkbox', { name: /conditions/i }).check()
    await page.getByRole('button', { name: 'Créer mon compte' }).click()

    await expect(page.getByRole('heading', { name: DONE_TITLE })).toBeVisible()
    await expect(
      page.getByText(/Profil mentor : il sera visible dans l'annuaire après validation/)
    ).toBeVisible()

    // Côté équipe : la candidature attend l'examen, avec le domaine et la motivation saisis.
    await page.context().clearCookies()
    await loginAs(page, 'admin')
    const pending = await page.request.get('/api/admin/mentors?filter=pending')
    const candidate = (
      (await pending.json()).data as Array<{
        userEmail: string
        userDomain: string
        motivation: string
      }>
    ).find((item) => item.userEmail === email)
    expect(candidate).toMatchObject({ userDomain: 'Comptabilité' })
    expect(candidate?.motivation).toContain('Lille')
  })

  test('une adresse déjà inscrite reçoit la même réponse qu’une nouvelle (pas d’énumération des comptes)', async ({
    page,
  }) => {
    await page.goto('/auth/register')
    await page.getByRole('radio', { name: /^Nouvel arrivant/ }).check({ force: true })
    await page.getByLabel('Nom complet').fill('Quelqu’un d’autre')
    await page.getByRole('button', { name: 'Continuer', exact: true }).click()
    await page.getByRole('button', { name: 'Continuer', exact: true }).click()
    await page.getByLabel('Email').fill(ACCOUNTS.member)
    await page.getByRole('textbox', { name: 'Mot de passe *', exact: true }).fill(NEW_ACCOUNT_PASSWORD)
    await page.getByRole('textbox', { name: 'Confirmer le mot de passe *' }).fill(NEW_ACCOUNT_PASSWORD)
    await page.getByRole('checkbox', { name: /conditions/i }).check()
    await page.getByRole('button', { name: 'Créer mon compte' }).click()

    await expect(page.getByRole('heading', { name: DONE_TITLE })).toBeVisible()
    await expect(
      page.getByText('Vous avez déjà un compte ? Cet email vous indique comment vous connecter.')
    ).toBeVisible()
    await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)
  })

  test('Google : proposé seulement s’il est configuré, présent dès le HTML, et lance le parcours OAuth', async ({ page }) => {
    const providers = await (await page.request.get('/api/auth/providers')).json() as { data: { google: boolean } }
    const html = await (await page.request.get('/auth/login')).text()
    // Le HTML rendu par le serveur suit la configuration (pas d'apparition tardive qui décale la page).
    expect(html.includes('Continuer avec Google')).toBe(providers.data.google)
    test.skip(!providers.data.google, 'Connexion Google non configurée dans cet environnement')

    await page.goto('/auth/login')
    const authorize = page.waitForRequest(request => request.url().includes('client_id=') && request.url().includes('code_challenge='))
    await page.getByRole('button', { name: 'Continuer avec Google' }).click()
    const url = new URL((await authorize).url())
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/api\/auth\/google\/callback$/)
  })

  test('connexion : erreur compréhensible, puis accès à l’espace membre', async ({ page }) => {
    await page.goto('/auth/login')

    await page.getByLabel('Email').fill(ACCOUNTS.member)
    await page.getByLabel('Mot de passe', { exact: true }).fill('mauvais-mot-de-passe')
    await page.getByRole('button', { name: 'Se connecter' }).click()
    await expect(page.getByRole('main').getByRole('alert')).toHaveText('Email ou mot de passe incorrect.')
    await expect(page).toHaveURL(/\/auth\/login/)

    await page.getByLabel('Mot de passe', { exact: true }).fill(E2E_PASSWORD)
    await page.getByRole('button', { name: 'Se connecter' }).click()
    // Espace membre ; un profil encore incomplet est d'abord conduit au formulaire de profil.
    await expect(page).toHaveURL(/\/dashboard(\/profile\?require_completion=1)?$/)
    const me = await page.request.get('/api/auth/me')
    expect(me.status()).toBe(200)
    expect(JSON.stringify(await me.json())).toContain('Yao Membre')
  })
})
