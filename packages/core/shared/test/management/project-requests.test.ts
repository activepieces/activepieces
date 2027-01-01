import { describe, expect, it } from 'vitest'
import { CreatePlatformProjectRequest, UpdateProjectPlatformRequest } from '../../src'

describe('project name', () => {
    it.each(['', '   '])('refuses a blank name (%j)', (displayName) => {
        expect(UpdateProjectPlatformRequest.safeParse({ displayName }).success).toBe(false)
        expect(CreatePlatformProjectRequest.safeParse({ displayName }).success).toBe(false)
    })

    it('saves the name without the spaces around it', () => {
        expect(UpdateProjectPlatformRequest.parse({ displayName: ' Acme ' }).displayName).toBe('Acme')
    })
})
