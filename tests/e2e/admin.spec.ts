import { E2E_PASSWORD, NEW_ACCOUNT_PASSWORD } from './env'
import { api, expect, loginAs, test } from './fixtures'

test.describe('back-office', () => {
  test('valider une candidature mentor la publie dans l’annuaire', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/admin/mentors')
    const card = page
      .locator('li, article, div')
      .filter({ has: page.getByText('Bruno Candidat', { exact: true }) })
      .filter({ has: page.getByRole('button', { name: 'Valider' }) })
      .last()
    await card.getByRole('button', { name: 'Valider' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('Bruno Candidat')
    await dialog.getByRole('button', { name: 'Valider' }).click()
    await expect(dialog).toBeHidden()

    await page.goto('/mentors')
    await expect(page.getByRole('heading', { name: 'Bruno Candidat' })).toBeVisible()
  })

  test('PD-13 : suppression d’un membre refusée sans le bon mot de passe, puis effectuée et tracée', async ({
    page,
  }) => {
    // Compte créé pour ce test (aucune donnée réelle) : il sera supprimé.
    const email = `a.supprimer.${Date.now()}@e2e.capali.invalid`
    const created = await api(page, 'POST', '/api/auth/register', {
      name: 'Compte Asupprimer',
      email,
      password: NEW_ACCOUNT_PASSWORD,
      status: 'newcomer',
      acceptTerms: true,
    })
    expect(created.ok(), `${created.status()} ${await created.text()}`).toBe(true)

    await loginAs(page, 'admin')
    await page.goto('/admin/users')
    await page.getByLabel('Rechercher par nom ou adresse email').fill('Asupprimer')
    await page.getByRole('link', { name: 'Compte Asupprimer', exact: true }).click()
    await page.getByRole('button', { name: 'Supprimer le compte' }).click()

    const dialog = page.getByRole('dialog', { name: 'Supprimer définitivement ce compte' })
    const submit = dialog.getByRole('button', { name: 'Supprimer définitivement' })
    await dialog.getByLabel('Motif de la suppression').fill('Compte de test créé par erreur.')
    await dialog.getByLabel('Votre mot de passe').fill('pas-le-bon-mot-de-passe')
    await dialog.getByLabel('Saisissez SUPPRIMER pour confirmer').fill('SUPPRIMER')
    await submit.click()
    await expect(dialog.getByRole('alert')).toContainText('Mot de passe incorrect')
    await expect(dialog.getByLabel('Votre mot de passe')).toHaveAttribute('aria-invalid', 'true')

    await dialog.getByLabel('Votre mot de passe').fill(E2E_PASSWORD)
    await submit.click()
    await expect(page.getByRole('status').filter({ hasText: 'Compte supprimé' })).toBeVisible()

    const audit = await page.request.get('/api/admin/audit?action=admin.')
    const actions = ((await audit.json()).data as Array<{ action: string }>).map(
      (entry) => entry.action
    )
    expect(actions).toEqual(
      expect.arrayContaining(['admin.user_deleted', 'admin.user_delete_refused'])
    )
  })

  test('un compte administrateur n’a pas de bouton de suppression', async ({ page }) => {
    await loginAs(page, 'admin')
    await page.goto('/admin/users')
    await page.getByRole('combobox', { name: 'Rôle' }).selectOption('admin')
    await page.getByRole('link', { name: 'Béa Bureau', exact: true }).click()
    await expect(
      page.getByText('Compte administrateur : retirez d’abord le rôle pour pouvoir le supprimer.')
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Supprimer le compte' })).toHaveCount(0)
  })

  test('newsletter : annuler la confirmation n’envoie rien', async ({ page }) => {
    const sends: string[] = []
    page.on(
      'request',
      (request) => request.url().includes('/api/admin/newsletter/send') && sends.push(request.url())
    )
    await loginAs(page, 'admin')
    await page.goto('/admin/newsletter')
    await page.getByRole('button', { name: 'Rédiger une newsletter' }).click()
    const compose = page.getByRole('dialog', { name: 'Nouvelle newsletter' })
    await compose.getByLabel('Objet').fill('Nouvelles de décembre')
    await compose.getByRole('textbox', { name: 'Contenu' }).fill('Bonjour à toutes et à tous.')
    await compose.getByRole('button', { name: /^Envoyer à \d+ destinataire/ }).click()

    const confirmation = page.getByRole('dialog', { name: 'Envoyer la newsletter ?' })
    await expect(confirmation).toContainText('Un envoi ne peut pas être annulé')
    await confirmation.getByRole('button', { name: 'Annuler' }).click()
    await expect(confirmation).toBeHidden()
    expect(sends).toEqual([])
  })
})
