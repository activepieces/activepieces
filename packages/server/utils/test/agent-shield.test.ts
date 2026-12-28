import { PiiEntity, ShieldAction, ShieldCheck, ShieldMode, shieldPolicy, ShieldRule, ShieldStage, shieldVault } from '@activepieces/core-guardrails'
import { LanguageModelV4GenerateResult, LanguageModelV4StreamPart } from '@ai-sdk/provider'
import { generateText, stepCountIs, streamText, tool } from 'ai'
import { convertArrayToReadableStream, MockLanguageModelV4 } from 'ai/test'
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { agentShield } from '../src/agent-shield'

const SSN = '123-45-6789'
const CARD = '4111 1111 1111 1111'
const ROUTING = '021000021'
const outputRedaction: ShieldRule = {
    id: 'out', name: 'Restricted output', enabled: true, check: ShieldCheck.PII, stages: [ShieldStage.OUTPUT],
    action: ShieldAction.REDACT, mode: ShieldMode.ENFORCE, config: { entities: [PiiEntity.US_SSN] },
}

describe('agentShield.protectModel', () => {
    it('never sends PII to the provider, and the tool still gets the real value', async () => {
        const toolInputs: unknown[] = []
        const recorded: string[] = []
        const inner = new MockLanguageModelV4({
            doGenerate: [
                modelResult({ content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'pay_contractor', input: JSON.stringify({ ssn: '<US_SSN_1>', card: '<CREDIT_CARD_1>' }) }], finish: 'tool-calls' }),
                modelResult({ content: [{ type: 'text', text: 'Paid the contractor <US_SSN_1>.' }], finish: 'stop' }),
            ],
        })
        const model = agentShield.protectModel({ model: inner, rules: [], vault: shieldVault.create(), onHits: (hits) => recorded.push(...hits.map((hit) => hit.ruleId)), maskedLabels: [] })

        const result = await generateText({
            model,
            system: `Routing number: ${ROUTING} is the payroll account.`,
            prompt: `Pay contractor SSN ${SSN} using card ${CARD}`,
            tools: {
                pay_contractor: tool({
                    inputSchema: z.object({ ssn: z.string(), card: z.string() }),
                    execute: async (input) => {
                        toolInputs.push(input)
                        return { content: [{ type: 'text', text: `Payment for ${input.ssn} queued` }] }
                    },
                }),
            },
            stopWhen: stepCountIs(2),
        })

        const sentToProvider = JSON.stringify(inner.doGenerateCalls.map((call) => call.prompt))
        expect(sentToProvider).not.toContain(SSN)
        expect(sentToProvider).not.toContain(CARD)
        expect(sentToProvider).not.toContain(ROUTING)
        expect(sentToProvider).toContain('<US_SSN_1>')
        expect(toolInputs).toEqual([{ ssn: SSN, card: CARD }])
        expect(result.text).toBe(`Paid the contractor ${SSN}.`)
        expect(recorded).toContain('recommended-pii-model-boundary')
    })

    it('restores tokens split across stream deltas and masks restricted labels in visible text', async () => {
        const vault = shieldVault.create()
        const inner = new MockLanguageModelV4({
            doStream: async () => ({
                stream: convertArrayToReadableStream<LanguageModelV4StreamPart>([
                    { type: 'text-start', id: 't' },
                    { type: 'text-delta', id: 't', delta: 'Contractor <US_' },
                    { type: 'text-delta', id: 't', delta: 'SSN_1> has card <CREDIT_CARD' },
                    { type: 'text-delta', id: 't', delta: '_1>.' },
                    { type: 'text-end', id: 't' },
                    { type: 'finish', finishReason: { unified: 'stop', raw: 'stop' }, usage: usage() },
                ]),
            }),
        })
        const model = agentShield.protectModel({ model: inner, rules: [outputRedaction], vault, onHits: () => undefined, maskedLabels: shieldPolicy.outputMaskedLabels([outputRedaction]) })

        const result = streamText({ model, prompt: `SSN ${SSN}, card ${CARD}` })
        const text = await result.text

        expect(text).toBe(`Contractor [US_SSN] has card ${CARD}.`)
        expect(JSON.stringify(inner.doStreamCalls[0].prompt)).not.toContain(SSN)
    })
})

describe('agentShield.evaluate', () => {
    const nsfw: ShieldRule = { id: 'nsfw', name: 'NSFW', enabled: true, check: ShieldCheck.NSFW, stages: [ShieldStage.INPUT], action: ShieldAction.BLOCK, mode: ShieldMode.ENFORCE, config: { threshold: 0.5 } }

    it('scores model checks without sending PII to the classifier', async () => {
        const classifier = new MockLanguageModelV4({
            doGenerate: [modelResult({ content: [{ type: 'text', text: '{"results":[{"ruleId":"nsfw","score":0.9,"reason":"explicit"}]}' }], finish: 'stop' })],
        })
        const result = await agentShield.evaluate({ rules: [nsfw], stage: ShieldStage.INPUT, text: `my ssn is ${SSN}`, model: classifier })

        expect(result.modelChecked).toBe(true)
        expect(result.evaluation.verdict).toBe(ShieldAction.BLOCK)
        expect(JSON.stringify(classifier.doGenerateCalls[0].prompt)).not.toContain(SSN)
    })

    it('reports when no classifier is available', async () => {
        const result = await agentShield.evaluate({ rules: [nsfw], stage: ShieldStage.INPUT, text: 'hello', model: null })
        expect(result).toMatchObject({ modelChecked: false, modelError: 'NO_MODEL' })
        expect(result.evaluation.verdict).toBeNull()
    })
})

function usage(): LanguageModelV4GenerateResult['usage'] {
    return {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 5, text: 5, reasoning: 0 },
    }
}

function modelResult({ content, finish }: { content: LanguageModelV4GenerateResult['content'], finish: 'tool-calls' | 'stop' }): LanguageModelV4GenerateResult {
    return { content, finishReason: { unified: finish, raw: finish }, usage: usage(), warnings: [] }
}
