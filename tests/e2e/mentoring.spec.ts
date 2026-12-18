import { E2E_PASSWORD } from './env'
import { api, expect, loginAs, test } from './fixtures'

interface PublicMentor {
  id: string
  name: string
}

async function mentorId(page: import('@playwright/test').Page, name: string) {
  const response = await page.request.get('/api/mentors?perPage=50')
  const mentor = ((await response.json()).data as PublicMentor[]).find((item) => item.name === name)
  expect(mentor, `mentor ${name}`).toBeTruthy()
  return mentor!.id
}

const REQUEST_MESSAGE =
  'Bonjour, je prépare mon arrivée à Lyon en septembre et je cherche des conseils pour le logement, ' +
  'l’ouverture d’un compte bancaire et les premières démarches administratives.'

test.describe('mentorat', () => {
  test('demande de mentorat, puis règle d’une seule demande active expliquée sur un autre profil', async ({
    page,
  }) => {
    await loginAs(page, 'newMember')
    const aicha = await mentorId(page, 'Aïcha Dossou')
    await page.goto(`/dashboard/mentors/${aicha}`)
    await page.getByRole('button', { name: 'Demander un mentorat' }).first().click()

    const dialog = page.getByRole('dialog')
    const send = dialog.getByRole('button', { name: 'Envoyer la demande' })
    await dialog.getByLabel(/Votre message/).fill('Trop court.')
    await expect(send).toBeDisabled() // 100 caractères au moins
    await dialog.getByLabel(/Votre message/).fill(REQUEST_MESSAGE)
    await send.click()
    await expect(page.getByRole('note')).toContainText('Vous avez déjà une demande avec ce mentor')

    // Un autre mentor : la règle est expliquée et aucune demande ne peut partir.
    const koffi = await mentorId(page, 'Koffi Agbodjan')
    await page.goto(`/dashboard/mentors/${koffi}`)
    await expect(page.getByRole('note')).toContainText(
      'Vous avez déjà une demande active (en attente ou mentorat en cours)'
    )
    await expect(page.getByRole('button', { name: 'Demander un mentorat' })).toHaveCount(0)

    await page.goto('/dashboard/requests')
    await expect(
      page.getByText('Une seule demande active à la fois (en attente ou mentorat en cours).')
    ).toBeVisible()
    // Le message envoyé est replié sous « Mon message ».
    await page.getByText('Mon message', { exact: true }).click()
    await expect(page.getByText(REQUEST_MESSAGE)).toBeVisible()
  })

  test('MEN-15 : un mentorat clôturé reste consultable, avec son motif, en lecture seule', async ({
    page,
  }) => {
    await loginAs(page, 'member')
    await page.goto('/dashboard/requests')
    const closed = page
      .getByRole('listitem')
      .filter({ hasText: 'Objectif atteint : titre de séjour obtenu.' })
    await expect(closed).toContainText('Terminée')
    await closed.getByRole('link', { name: 'Relire la conversation' }).click()
    await expect(
      page.getByText(
        'Ce mentorat est terminé : la conversation reste lisible mais vous ne pouvez plus envoyer de messages.'
      )
    ).toBeVisible()
    await expect(page.getByLabel('Votre message')).toHaveCount(0)

    // Côté mentor : la relation figure dans l'historique.
    await page.context().clearCookies()
    const login = await api(page, 'POST', '/api/auth/login', {
      email: 'koffi.agbodjan@demo.capali.invalid',
      password: E2E_PASSWORD,
    })
    expect(login.status()).toBe(200)
    await page.goto('/dashboard/mentorship')
    await page.getByRole('tab', { name: /Historique/ }).click()
    await expect(page.getByRole('tabpanel')).toContainText('Yao Membre')
  })

  test('messagerie : un message envoyé apparaît dans la conversation et chez le mentor', async ({
    page,
  }) => {
    const text = `Merci pour la liste des résidences (${Date.now()}).`
    await loginAs(page, 'member')
    await page.goto('/dashboard/requests')
    await page.getByRole('link', { name: 'Ouvrir la conversation' }).first().click()
    await page.getByLabel('Votre message').fill(text)
    await page.getByRole('button', { name: 'Envoyer' }).click()
    await expect(page.getByText(text)).toBeVisible()
    await expect(page.getByLabel('Votre message')).toHaveValue('')
    const conversation = new URL(page.url()).pathname

    await page.context().clearCookies()
    await loginAs(page, 'mentor')
    await page.goto(conversation)
    await expect(page.getByText(text)).toBeVisible()
  })

  test('forum : une réponse publiée apparaît sous la discussion', async ({ page }) => {
    const reply = `Le quartier de la Guillotière est bien desservi (${Date.now()}).`
    await loginAs(page, 'member')
    await page.goto('/forum')
    await page
      .getByRole('link', { name: 'Quel quartier pour un étudiant à Lyon ?' })
      .first()
      .click()
    await page.getByLabel('Ajouter une réponse').fill(reply)
    await page.getByRole('button', { name: 'Répondre', exact: true }).last().click()
    await expect(page.getByText(reply)).toBeVisible()
    await page.reload()
    await expect(page.getByText(reply)).toBeVisible()
  })
})
