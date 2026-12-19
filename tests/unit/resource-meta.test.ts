import { describe, expect, it } from 'vitest'
import { resourceCountryEnum, resourceLevelEnum, resourceThemeEnum, resourceTypeEnum } from '~~/server/db/schema/resources'
import { RESOURCE_COUNTRIES, RESOURCE_LEVELS, RESOURCE_THEMES, RESOURCE_TYPES } from '~~/app/utils/resourceMeta'

// Les filtres de l'interface doivent proposer exactement les valeurs acceptées par la base.
describe('valeurs des ressources', () => {
  it('reprennent les énumérations du schéma', () => {
    expect([...RESOURCE_THEMES]).toEqual(resourceThemeEnum.enumValues)
    expect([...RESOURCE_TYPES]).toEqual(resourceTypeEnum.enumValues)
    expect([...RESOURCE_LEVELS]).toEqual(resourceLevelEnum.enumValues)
    expect([...RESOURCE_COUNTRIES]).toEqual(resourceCountryEnum.enumValues)
  })
})
