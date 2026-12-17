import { describe, expect, it } from 'vitest'
import { agentTranscript } from '../../../../../../src/lib/execute/jobs/ee/agent/agent-transcript'

describe('agentTranscript.saveOf — the stored history stays on the server', () => {
    it('sends only the turn when the server kept the stored history to itself', () => {
        const turnMessages = [{ role: 'assistant', content: 'done' }]
        const turnUiMessages = [{ role: 'assistant', parts: [] }]

        const save = agentTranscript.saveOf({
            config: { storedMessageCount: 65, previousUiMessages: new Array(65).fill({ role: 'user' }) },
            turnMessages,
            turnUiMessages,
        })

        expect(save).toEqual({
            turn: { baseMessageCount: 65, messages: turnMessages, baseUiMessageCount: 65, uiMessages: turnUiMessages },
        })
    })

    it('falls back to the full history when an older server still sends it', () => {
        const history = [{ role: 'user', content: 'hi' }]
        const uiHistory = [{ role: 'user', parts: [] }]
        const turnMessages = [{ role: 'assistant', content: 'hello' }]
        const turnUiMessages = [{ role: 'assistant', parts: [] }]

        const save = agentTranscript.saveOf({
            config: { allMessages: history, previousUiMessages: uiHistory },
            turnMessages,
            turnUiMessages,
        })

        expect(save).toEqual({
            messages: [...history, ...turnMessages],
            uiMessages: [...uiHistory, ...turnUiMessages],
        })
    })
})

describe('agentTranscript.storedMessageCountOf', () => {
    it('reads the count the server reports instead of the history length', () => {
        expect(agentTranscript.storedMessageCountOf({ config: { storedMessageCount: 65, previousUiMessages: [] } })).toBe(65)
    })

    it('counts the history when an older server sends it without a count', () => {
        expect(agentTranscript.storedMessageCountOf({ config: { allMessages: [{}, {}, {}], previousUiMessages: [] } })).toBe(3)
    })
})
