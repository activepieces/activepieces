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

describe('withDeadline', () => {
    it('returns the answer that comes in time', async () => {
        await expect(infraCheck.withDeadline({ promise: Promise.resolve('redis_version:7.2.4'), ms: 1000 })).resolves.toBe('redis_version:7.2.4')
    })

    it('rejects a probe that never answers, so the report moves on', async () => {
        await expect(infraCheck.withDeadline({ promise: new Promise<string>(() => undefined), ms: 10 })).rejects.toThrow('No answer within 10 ms')
    })
})
