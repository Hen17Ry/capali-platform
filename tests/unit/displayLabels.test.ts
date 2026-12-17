import { describe, expect, it } from 'vitest'
import { MENTOR_TOPICS, mentorModesLabel, mentorTopicLabel } from '~/utils/mentorTopics'
import { userStatusLabel } from '~/utils/userStatus'

describe('mentorTopicLabel', () => {
  it("traduit les sujets proposés à l'inscription", () => {
    expect(mentorTopicLabel('vie_quotidienne')).toBe('Vie quotidienne')
    expect(mentorTopicLabel('administratif')).toBe('Démarches administratives')
  })

  it('rend tel quel un sujet libre saisi par le mentor', () => {
    expect(mentorTopicLabel('Rédaction de CV')).toBe('Rédaction de CV')
  })

  it('a un libellé pour chaque valeur proposée, sans doublon', () => {
    const values = MENTOR_TOPICS.map((topic) => topic.value)
    expect(new Set(values).size).toBe(values.length)
    for (const value of values) expect(mentorTopicLabel(value)).not.toBe(value)
  })
})

describe('mentorModesLabel', () => {
  it("décrit le format d'accompagnement en texte", () => {
    expect(mentorModesLabel({ acceptsRemote: true, acceptsInperson: true })).toBe(
      'À distance ou en présentiel'
    )
    expect(mentorModesLabel({ acceptsRemote: false, acceptsInperson: true })).toBe('En présentiel')
    expect(mentorModesLabel({ acceptsRemote: true, acceptsInperson: false })).toBe('À distance')
  })
})

describe('userStatusLabel', () => {
  it('affiche les profils en français', () => {
    expect(userStatusLabel('predeparture')).toBe('Pré-départ')
    expect(userStatusLabel('newcomer')).toBe('Nouvel arrivant')
    expect(userStatusLabel(null)).toBe('—')
  })
})
