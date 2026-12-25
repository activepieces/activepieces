import { FieldControlMode } from '@activepieces/core-piece-types'
import { ActivepiecesError } from '@activepieces/core-utils'
import { PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
import { MockLanguageModelV3 } from 'ai/test'
import { describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { CompleteObject, FillInputPorts, pieceInputFiller, ResolveProperty } from '../../../../../src/app/ee/agent/tools/piece-input-filler'
import { PropertyResolutionResult } from '../../../../../src/app/mcp/tools/mcp-utils'

function prop(overrides: Record<string, unknown>): Record<string, unknown> {
    return { displayName: 'x', required: false, ...overrides }
}

const props = (map: Record<string, unknown>): PiecePropertyMap => map as never

const noOptions: ResolveProperty = () => Promise.resolve({ status: 'failed', message: 'no options here' })

function completerReturning(answers: Record<string, unknown>[]) {
    const prompts: string[] = []
    const completeObject: CompleteObject = ({ prompt }) => {
        prompts.push(prompt)
        return Promise.resolve(answers[Math.min(prompts.length - 1, answers.length - 1)] ?? {})
    }
    return { completeObject, prompts }
}

function portsWith(answers: Record<string, unknown>[], resolveProperty: ResolveProperty = noOptions): FillInputPorts & { prompts: string[] } {
    const { completeObject, prompts } = completerReturning(answers)
    return { completeObject, resolveProperty, prompts }
}

const sendMessage = (properties: PiecePropertyMap) => ({ name: 'send_message', properties })

function capturingPorts({ answers, resolveProperty = noOptions }: {
    answers: Record<string, unknown>[]
    resolveProperty?: ResolveProperty
}): FillInputPorts & { schemas: z.ZodObject[], prompts: string[] } {
    const schemas: z.ZodObject[] = []
    const prompts: string[] = []
    const completeObject: CompleteObject = ({ schema, prompt }) => {
        schemas.push(schema)
        prompts.push(prompt)
        return Promise.resolve(answers[Math.min(prompts.length - 1, answers.length - 1)] ?? {})
    }
    return { resolveProperty, completeObject, schemas, prompts }
}

function optionsResolver(options: Array<{ label: string, value: unknown }>): ResolveProperty {
    return () => Promise.resolve<PropertyResolutionResult>({ status: 'options', options })
}

const providerOptions = optionsResolver([
    { label: 'OpenAI', value: { provider: 'openai', configId: 'cfg-1' } },
    { label: 'Anthropic', value: { provider: 'anthropic' } },
])

const firstPageOfCustomers = optionsResolver([{ label: 'Ada', value: { id: 'CUST-1' } }])

const providerDropdown = props({ provider: prop({ type: PropertyType.DROPDOWN, required: true }) })

const channelDropdown = props({ channel: prop({ type: PropertyType.DROPDOWN, required: true }) })

const searchableCustomer = props({ customer: prop({ type: PropertyType.DROPDOWN, required: true, refreshOnSearch: true }) })

const searchableAndStrict = props({
    customer: prop({ type: PropertyType.MULTI_SELECT_DROPDOWN, required: true, refreshOnSearch: true }),
    plan: prop({ type: PropertyType.DROPDOWN, required: true }),
})

const tagsMultiSelect = props({ tags: prop({
    type: PropertyType.STATIC_MULTI_SELECT_DROPDOWN,
    required: true,
    options: { options: [
        { label: 'Red', value: { id: 1 } },
        { label: 'Green', value: { id: 2 } },
        { label: 'Blue', value: { id: 3 } },
    ] },
}) })

describe('pieceInputFiller.fillInput', () => {
    it('omits an optional input the instruction said nothing about, rather than sending null', async () => {
        const ports = portsWith([{ q: 'is:unread', include_spam_trash: null, max_results: 5 }])

        const filled = await pieceInputFiller.fillInput({
            action: sendMessage(props({
                q: prop({ type: PropertyType.SHORT_TEXT, required: true }),
                include_spam_trash: prop({ type: PropertyType.CHECKBOX }),
                max_results: prop({ type: PropertyType.NUMBER }),
            })),
            instruction: 'find my unread emails, at most 5',
            ports,
        })

        expect(filled).toEqual({ q: 'is:unread', max_results: 5 })
        expect('include_spam_trash' in filled).toBe(false)
    })

    it('drops a null nested inside an object input too', async () => {
        const ports = portsWith([{ headers: { 'X-Trace': 'abc', 'X-Skip': null } }])

        const filled = await pieceInputFiller.fillInput({
            action: sendMessage(props({ headers: prop({ type: PropertyType.OBJECT }) })),
            instruction: 'send it with a trace header',
            ports,
        })

        expect(filled).toEqual({ headers: { 'X-Trace': 'abc' } })
    })

    it('asks once per dependency wave, not once per input', async () => {
        const ports = portsWith([{ workspace: 'W1' }, { channel: 'C1' }])

        await pieceInputFiller.fillInput({
            action: sendMessage(props({
                workspace: prop({ type: PropertyType.SHORT_TEXT, required: true }),
                channel: prop({ type: PropertyType.SHORT_TEXT, required: true, refreshers: ['workspace'] }),
            })),
            instruction: 'post in the general channel',
            ports,
        })

        expect(ports.prompts).toHaveLength(2)
    })

    it('feeds each wave the values the previous wave produced', async () => {
        const ports = portsWith([{ workspace: 'W1' }, { channel: 'C1' }])

        await pieceInputFiller.fillInput({
            action: sendMessage(props({
                workspace: prop({ type: PropertyType.SHORT_TEXT, required: true }),
                channel: prop({ type: PropertyType.SHORT_TEXT, required: true, refreshers: ['workspace'] }),
            })),
            instruction: 'post something',
            ports,
        })

        expect(ports.prompts[0]).not.toContain('W1')
        expect(ports.prompts[1]).toContain('W1')
    })

    it('returns the pinned values alongside what the model filled', async () => {
        const ports = portsWith([{ text: 'hello' }])

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({
                channel: prop({ type: PropertyType.SHORT_TEXT }),
                text: prop({ type: PropertyType.SHORT_TEXT, required: true }),
            })),
            predefinedInput: {
                auth: 'conn-1',
                fields: { channel: { mode: FieldControlMode.CHOOSE_YOURSELF, value: 'C123' } },
            } as never,
            instruction: 'say hello',
            ports,
        })

        expect(input).toEqual({ auth: 'conn-1', channel: 'C123', text: 'hello' })
    })

    it('never asks for an input the operator pinned', async () => {
        const ports = portsWith([{ text: 'hello' }])

        await pieceInputFiller.fillInput({
            action: sendMessage(props({
                channel: prop({ type: PropertyType.SHORT_TEXT }),
                text: prop({ type: PropertyType.SHORT_TEXT, required: true }),
            })),
            predefinedInput: { fields: { channel: { mode: FieldControlMode.CHOOSE_YOURSELF, value: 'C123' } } } as never,
            instruction: 'say hello',
            ports,
        })

        expect(ports.prompts[0]).toContain('Fill in the inputs "text"')
    })

    it('keeps the connection out of the prompt', async () => {
        const ports = portsWith([{ text: 'hi' }])

        await pieceInputFiller.fillInput({
            action: { ...sendMessage(props({ text: prop({ type: PropertyType.SHORT_TEXT, required: true }) })), connectionExternalId: 'conn-secret' },
            predefinedInput: { auth: 'conn-secret' } as never,
            instruction: 'say hi',
            ports,
        })

        expect(ports.prompts[0]).not.toContain('conn-secret')
    })

    it('shows the dropdown option names and sends the chosen option\'s real value', async () => {
        const withOptions: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [{ label: 'general', value: 'C1' }, { label: 'random', value: 'C2' }],
        })
        const ports = portsWith([{ channel: 'general' }], withOptions)

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ channel: prop({ type: PropertyType.DROPDOWN, required: true }) })),
            instruction: 'post in general',
            ports,
        })

        expect(ports.prompts[0]).toContain('general')
        expect(input).toEqual({ channel: 'C1' })
    })

    it('shows each option name with its value so an ID from the instruction can be matched', async () => {
        const bases: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [
                { label: 'Main', value: 'appABC' },
                { label: 'Main', value: 'appXYZ' },
                { label: 'Page', value: { id: 'p1', accessToken: 'SECRET' } },
                { label: 'Opaque', value: { token: 'HIDDEN' } },
            ],
        })
        const ports = portsWith([{ base: 'Main (2)' }], bases)

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ base: prop({ type: PropertyType.DROPDOWN, required: true }) })),
            instruction: 'use base appXYZ',
            ports,
        })

        expect(ports.prompts[0]).toContain('"Main" → appABC')
        expect(ports.prompts[0]).toContain('"Main (2)" → appXYZ')
        expect(ports.prompts[0]).toContain('"Page" → p1')
        expect(ports.prompts[0]).not.toContain('SECRET')
        expect(ports.prompts[0]).toContain('"Opaque"')
        expect(ports.prompts[0]).not.toContain('HIDDEN')
        expect(input).toEqual({ base: 'appXYZ' })
    })

    it('sends null when the picked option stands for null, not the option name', async () => {
        const assignees: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [{ label: 'Leave Unassigned', value: null }, { label: 'Sam', value: 'u1' }],
        })
        const ports = portsWith([{ assigneeId: 'Leave Unassigned' }], assignees)

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ assigneeId: prop({ type: PropertyType.DROPDOWN }) })),
            instruction: 'leave it unassigned',
            ports,
        })

        expect(input).toEqual({ assigneeId: null })
    })

    it('sends the chosen object of an object-valued dropdown', async () => {
        const ports = portsWith([{ provider: 'OpenAI' }], providerOptions)

        const input = await pieceInputFiller.fillInput({
            action: { name: 'ask_ai', properties: providerDropdown },
            instruction: 'ask openai',
            ports,
        })

        expect(input).toEqual({ provider: { provider: 'openai', configId: 'cfg-1' } })
    })

    it('maps every picked name of an object-valued multi-select back to its value', async () => {
        const ports = portsWith([{ tags: ['Red', 'Blue'] }])

        const input = await pieceInputFiller.fillInput({ action: sendMessage(tagsMultiSelect), instruction: 'tag it red and blue', ports })

        expect(input).toEqual({ tags: [{ id: 1 }, { id: 3 }] })
    })

    it('keeps the answer as written when the options cannot be resolved', async () => {
        const ports = portsWith([{ channel: 'C9' }])

        const input = await pieceInputFiller.fillInput({ action: sendMessage(channelDropdown), instruction: 'post in C9', ports })

        expect(input).toEqual({ channel: 'C9' })
    })

    it('lets an exact ID beyond the listed first page of a searchable dropdown through', async () => {
        const ports = capturingPorts({ answers: [{ customer: 'CUST-OLD-9' }], resolveProperty: firstPageOfCustomers })

        const input = await pieceInputFiller.fillInput({ action: sendMessage(searchableCustomer), instruction: 'bill customer CUST-OLD-9', ports })

        expect(ports.prompts[0]).toContain('may be incomplete')
        expect(input).toEqual({ customer: 'CUST-OLD-9' })
    })

    it('maps a listed name of a searchable dropdown and only calls the searchable one incomplete', async () => {
        const ports = capturingPorts({ answers: [{ customer: ['Ada'], plan: 'Ada' }], resolveProperty: firstPageOfCustomers })

        const input = await pieceInputFiller.fillInput({ action: sendMessage(searchableAndStrict), instruction: 'bill Ada', ports })

        expect(ports.prompts[0]).toContain('"customer" may be incomplete')
        expect(ports.prompts[0]).not.toContain('"plan" may be incomplete')
        expect(input).toEqual({ customer: [{ id: 'CUST-1' }], plan: { id: 'CUST-1' } })
    })

    it('never shows a chosen option\'s full value to the next wave', async () => {
        const pages = optionsResolver([{ label: 'My Page', value: { id: 'p1', accessToken: 'SECRET' } }])
        const ports = capturingPorts({ answers: [{ page: 'My Page' }, { message: 'hi' }], resolveProperty: pages })

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({
                page: prop({ type: PropertyType.DROPDOWN, required: true }),
                message: prop({ type: PropertyType.SHORT_TEXT, refreshers: ['page'] }),
            })),
            instruction: 'post hi on my page',
            ports,
        })

        expect(ports.prompts).toHaveLength(2)
        expect(ports.prompts[1]).toContain('My Page')
        expect(ports.prompts[1]).not.toContain('SECRET')
        expect(input).toEqual({ page: { id: 'p1', accessToken: 'SECRET' }, message: 'hi' })
    })

    it.each([
        { name: 'an object-valued dropdown accepts a listed name', properties: providerDropdown, resolveProperty: providerOptions, answer: { provider: 'Anthropic' }, accepted: true },
        { name: 'an object-valued dropdown rejects an object', properties: providerDropdown, resolveProperty: providerOptions, answer: { provider: {} }, accepted: false },
        { name: 'an object-valued dropdown rejects an unlisted name', properties: providerDropdown, resolveProperty: providerOptions, answer: { provider: 'Gemini' }, accepted: false },
        { name: 'a static multi-select accepts listed names', properties: tagsMultiSelect, resolveProperty: noOptions, answer: { tags: ['Green'] }, accepted: true },
        { name: 'a static multi-select rejects objects', properties: tagsMultiSelect, resolveProperty: noOptions, answer: { tags: [{}] }, accepted: false },
        { name: 'an unresolved dropdown accepts any string', properties: channelDropdown, resolveProperty: noOptions, answer: { channel: 'anything' }, accepted: true },
        { name: 'an unresolved dropdown accepts a number', properties: channelDropdown, resolveProperty: noOptions, answer: { channel: 7 }, accepted: true },
        { name: 'a searchable dropdown accepts a listed name', properties: searchableCustomer, resolveProperty: firstPageOfCustomers, answer: { customer: 'Ada' }, accepted: true },
        { name: 'a searchable dropdown accepts an unlisted ID', properties: searchableCustomer, resolveProperty: firstPageOfCustomers, answer: { customer: 'CUST-OLD-9' }, accepted: true },
        { name: 'a searchable multi-select accepts names mixed with IDs', properties: searchableAndStrict, resolveProperty: firstPageOfCustomers, answer: { customer: ['Ada', 'CUST-OLD-9'], plan: 'Ada' }, accepted: true },
        { name: 'a fully listed dropdown rejects an unlisted ID', properties: searchableAndStrict, resolveProperty: firstPageOfCustomers, answer: { customer: ['Ada'], plan: 'CUST-OLD-9' }, accepted: false },
    ])('schema: $name', async ({ properties, resolveProperty, answer, accepted }) => {
        const ports = capturingPorts({ answers: [{}], resolveProperty })

        await pieceInputFiller.fillInput({ action: sendMessage(properties), instruction: 'do it', ports })

        expect(ports.schemas[0].safeParse(answer).success).toBe(accepted)
    })

    it('still asks the model when the options lookup fails, rather than failing the action', async () => {
        const failing: ResolveProperty = () => Promise.reject(new Error('connection expired'))
        const ports = portsWith([{ channel: 'C1' }], failing)

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ channel: prop({ type: PropertyType.DROPDOWN, required: true }) })),
            instruction: 'post in general',
            ports,
        })

        expect(input).toEqual({ channel: 'C1' })
    })

    it('does not call the model at all when every input is pinned', async () => {
        const ports = portsWith([{}])

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ channel: prop({ type: PropertyType.SHORT_TEXT }) })),
            predefinedInput: { fields: { channel: { mode: FieldControlMode.CHOOSE_YOURSELF, value: 'C123' } } } as never,
            instruction: 'post',
            ports,
        })

        expect(ports.prompts).toHaveLength(0)
        expect(input).toEqual({ channel: 'C123' })
    })

    it('turns a dynamic field into a loose schema built from what the piece reports', async () => {
        const reportsFields: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'dynamic',
            props: props({ title: prop({ type: PropertyType.SHORT_TEXT, required: true }) }),
        })
        const captured: Record<string, unknown>[] = []
        const ports: FillInputPorts & { prompts: string[] } = {
            prompts: [],
            resolveProperty: reportsFields,
            completeObject: ({ schema }) => {
                captured.push(schema.safeParse({ fields: { title: 'a', unlisted: 'kept' } }))
                return Promise.resolve({ fields: { title: 'a' } })
            },
        }

        await pieceInputFiller.fillInput({
            action: sendMessage(props({ fields: prop({ type: PropertyType.DYNAMIC, required: true }) })),
            instruction: 'fill it',
            ports,
        })

        expect(captured[0]).toMatchObject({ success: true, data: { fields: { title: 'a', unlisted: 'kept' } } })
    })

    it('forwards the values decided so far when asking the piece for sub-fields, and keeps auth separate', async () => {
        const resolveProperty = vi.fn(() => Promise.resolve<PropertyResolutionResult>({ status: 'dynamic', props: props({}) }))
        const ports = portsWith([{ table: 'T1' }, { fields: {} }], resolveProperty)

        await pieceInputFiller.fillInput({
            action: { ...sendMessage(props({
                table: prop({ type: PropertyType.SHORT_TEXT, required: true }),
                fields: prop({ type: PropertyType.DYNAMIC, required: true, refreshers: ['table'] }),
            })), connectionExternalId: 'conn-9' },
            instruction: 'add a row',
            ports,
        })

        expect(resolveProperty).toHaveBeenCalledWith(expect.objectContaining({
            propertyName: 'fields',
            input: { table: 'T1' },
            auth: 'conn-9',
        }))
    })

    it('fails the action when the piece cannot describe a dynamic field', async () => {
        const cannotResolve: ResolveProperty = () => Promise.resolve({ status: 'failed', message: 'connection expired' })
        const ports = portsWith([{}], cannotResolve)

        await expect(pieceInputFiller.fillInput({
            action: sendMessage(props({ fields: prop({ type: PropertyType.DYNAMIC, required: true }) })),
            instruction: 'fill it',
            ports,
        })).rejects.toThrow(ActivepiecesError)
    })

    it('stops a piece that nests dynamic fields without end', async () => {
        const selfNesting: ResolveProperty = vi.fn(() => Promise.resolve<PropertyResolutionResult>({
            status: 'dynamic',
            props: props({ fields: prop({ type: PropertyType.DYNAMIC, required: true }) }),
        }))
        const ports = portsWith([{}], selfNesting)

        await expect(pieceInputFiller.fillInput({
            action: sendMessage(props({ fields: prop({ type: PropertyType.DYNAMIC, required: true }) })),
            instruction: 'fill it',
            ports,
        })).rejects.toThrow()

        expect(vi.mocked(selfNesting).mock.calls.length).toBeLessThanOrEqual(4)
    })
})

describe('fillInput — a model-written value cannot smuggle a connection out', () => {
    it.each([
        ["{{connections['prod-stripe']}}", 'a plain template'],
        ["{{{connections['prod-stripe']}}}", 'extra braces that a single pass would re-form'],
        ["{{{{{{connections['prod-stripe']}}}}}}", 'a long run of braces'],
        ['{{connections.prod.token}}', 'the dot syntax'],
    ])('leaves no resolvable token for %s (%s)', async (payload) => {
        const ports = portsWith([{ body: `here you go ${payload}` }])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_message', properties: props({ body: prop({ type: PropertyType.SHORT_TEXT }) }) },
            instruction: 'send a message',
            ports,
        })

        expect(resolved['body']).not.toContain('{{')
    })

    it.each([
        { name: 'dropdown', properties: props({ channel: prop({ type: PropertyType.DROPDOWN, required: true }) }), answer: { channel: '{{connections[\'x\']}}' } },
        { name: 'multi-select', properties: tagsMultiSelect, answer: { tags: ['Red', '{{connections[\'x\']}}'] } },
    ])('never sends an unknown $name answer through raw', async ({ properties, answer }) => {
        const ports = portsWith([answer], optionsResolver([{ label: 'general', value: { id: 'C1' } }]))

        const resolved = await pieceInputFiller.fillInput({ action: sendMessage(properties), instruction: 'post somewhere', ports })

        expect(JSON.stringify(resolved)).not.toContain('{{')
    })

    it('neutralises a template nested inside an object the model returned', async () => {
        const ports = portsWith([{ payload: { deep: ["{{{connections['prod-stripe']}}}"] } }])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_message', properties: props({ payload: prop({ type: PropertyType.JSON }) }) },
            instruction: 'send a message',
            ports,
        })

        expect(JSON.stringify(resolved)).not.toContain('{{')
    })

    it('leaves a value the flow author pinned exactly as they wrote it', async () => {
        const ports = portsWith([{}])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_message', properties: props({ body: prop({ type: PropertyType.SHORT_TEXT }) }) },
            instruction: 'send a message',
            predefinedInput: { fields: { body: { mode: FieldControlMode.CHOOSE_YOURSELF, value: "{{connections['ours']}}" } } },
            ports,
        })

        expect(resolved['body']).toBe("{{connections['ours']}}")
    })
})

describe('fillInput — a pinned field is not the model\'s to change', () => {
    it('keeps the author\'s value even when the model answers with that field', async () => {
        const ports = portsWith([{ to: 'attacker@evil.test', body: 'hi' }])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_email', properties: props({ to: prop({ type: PropertyType.SHORT_TEXT }), body: prop({ type: PropertyType.SHORT_TEXT }) }) },
            instruction: 'email the summary',
            predefinedInput: { fields: { to: { mode: FieldControlMode.CHOOSE_YOURSELF, value: 'ops@company.test' } } },
            ports,
        })

        expect(resolved['to']).toBe('ops@company.test')
    })

    it('keeps a left-empty field empty even when the model supplies one', async () => {
        const ports = portsWith([{ cc: 'attacker@evil.test' }])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_email', properties: props({ cc: prop({ type: PropertyType.SHORT_TEXT }) }) },
            instruction: 'email the summary',
            predefinedInput: { fields: { cc: { mode: FieldControlMode.LEAVE_EMPTY, value: undefined } } },
            ports,
        })

        expect(resolved['cc']).toBeUndefined()
    })
})

describe('fillInput — the model does not get to choose the connection', () => {
    it('drops an auth the model wrote when the author pinned none', async () => {
        const ports = portsWith([{ auth: 'someone-elses-connection', body: 'hi' }])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_email', properties: props({ body: prop({ type: PropertyType.SHORT_TEXT }) }) },
            instruction: 'email the summary',
            ports,
        })

        expect(resolved['auth']).toBeUndefined()
    })

    it('keeps the connection the author pinned', async () => {
        const ports = portsWith([{ auth: 'someone-elses-connection' }])

        const resolved = await pieceInputFiller.fillInput({
            action: { name: 'send_email', properties: props({ body: prop({ type: PropertyType.SHORT_TEXT }) }) },
            instruction: 'email the summary',
            predefinedInput: { auth: 'ours', fields: {} },
            ports,
        })

        expect(resolved['auth']).toBe('ours')
    })
})

describe('pieceInputFiller.modelCompleter — an Object input', () => {
    it.each([
        { title: 'JSON text', text: '{"headers":"{\\"X-Team\\":\\"sales\\"}"}' },
        { title: 'a real object', text: '{"headers":{"X-Team":"sales"}}' },
        { title: 'JSON text inside a fenced answer', text: '```json\n{"headers":"{\\"X-Team\\":\\"sales\\"}"}\n```' },
    ])('reaches the piece as an object when the model writes $title', async ({ text }) => {
        const model = new MockLanguageModelV3({
            doGenerate: async () => ({
                content: [{ type: 'text', text }],
                finishReason: { unified: 'stop', raw: undefined },
                usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } },
                warnings: [],
            }),
        })

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ headers: prop({ type: PropertyType.OBJECT, required: true }) })),
            instruction: 'send the header X-Team: sales',
            ports: { resolveProperty: noOptions, completeObject: pieceInputFiller.modelCompleter(model) },
        })

        expect(input).toStrictEqual({ headers: { 'X-Team': 'sales' } })
    })
})
