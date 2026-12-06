import { infraCheck } from '../../../../src/app/upgrades/checks/infra-check'

describe('create_extension privilege', () => {
    it('passes only for a superuser', () => {
        expect(infraCheck.createExtensionMatches({ superuser: true, canCreate: false })).toEqual([])
    })

    it('reports that CREATE on the database covers trusted extensions only', () => {
        const [match] = infraCheck.createExtensionMatches({ superuser: false, canCreate: true })
        expect(match.detail).toContain('trusted extensions only')
    })

    it('reports a role that cannot create extensions at all', () => {
        const [match] = infraCheck.createExtensionMatches({ superuser: false, canCreate: false })
        expect(match.detail).toContain('cannot create extensions')
    })
})
