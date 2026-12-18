import { describe, expect, it } from 'vitest'
import { forumReplyRecipients, MAX_MENTIONS_PER_POST } from '~~/server/utils/forum'

/** Mentions dans le forum (cahier des charges §4.4) : qui reçoit un avis de réponse ou de mention. */
const thread = { authorId: 'alice', authorName: 'Alice Martin' }
const participants = [
  { authorId: 'eloise', authorName: 'Éloïse Dossou' },
  { authorId: 'koffi', authorName: 'Koffi Agbo' },
]
const recipients = (content: string, replyAuthorId = 'koffi') => {
  const { replyRecipients, mentionRecipients } = forumReplyRecipients({ thread, participants, replyAuthorId, content })
  return { reply: [...replyRecipients].sort(), mention: [...mentionRecipients].sort() }
}

describe('forumReplyRecipients', () => {
  it('sans mention : seul l\'auteur de la discussion est prévenu', () => {
    expect(recipients('Merci pour ces conseils.')).toEqual({ reply: ['alice'], mention: [] })
  })

  it('mention par prénom ou nom complet, sans tenir compte des accents ni de la casse', () => {
    expect(recipients('Merci @eloise !').mention).toEqual(['eloise'])
    expect(recipients('Merci @ÉloïseDossou').mention).toEqual(['eloise'])
    expect(recipients('@ALICE tu avais raison').mention).toEqual(['alice'])
  })

  it('un membre qui ne participe pas à la discussion ne peut pas être mentionné', () => {
    expect(recipients('@Mireille regarde ça').mention).toEqual([])
  })

  it('on ne se mentionne pas soi-même, et l\'auteur qui répond à sa discussion n\'est pas prévenu', () => {
    expect(recipients('Je réponds, @Koffi', 'koffi').mention).toEqual([])
    expect(recipients('Mise à jour @Alice', 'alice')).toEqual({ reply: [], mention: [] })
  })

  it(`au plus ${MAX_MENTIONS_PER_POST} mentions prises en compte par message`, () => {
    const filler = Array.from({ length: MAX_MENTIONS_PER_POST }, (_, i) => `@inconnu${i}`).join(' ')
    expect(recipients(`${filler} @Eloise`).mention).toEqual([])
  })
})
