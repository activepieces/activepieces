import { FieldControlMode } from '@activepieces/core-piece-types'
import { ActivepiecesError } from '@activepieces/core-utils'
import { PiecePropertyMap, PropertyType } from '@activepieces/pieces-framework'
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

    it('offers an object-valued dropdown as an enum of option names and sends the chosen object', async () => {
        const providers: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [
                { label: 'OpenAI', value: { provider: 'openai', configId: 'cfg-1' } },
                { label: 'Anthropic', value: { provider: 'anthropic' } },
            ],
        })
        const schemas: z.ZodObject[] = []
        const ports: FillInputPorts = {
            resolveProperty: providers,
            completeObject: ({ schema }) => {
                schemas.push(schema)
                return Promise.resolve({ provider: 'OpenAI' })
            },
        }

        const input = await pieceInputFiller.fillInput({
            action: { name: 'ask_ai', properties: props({ provider: prop({ type: PropertyType.DROPDOWN, required: true }) }) },
            instruction: 'ask openai',
            ports,
        })

        expect(schemas[0].safeParse({ provider: 'Anthropic' }).success).toBe(true)
        expect(schemas[0].safeParse({ provider: {} }).success).toBe(false)
        expect(schemas[0].safeParse({ provider: 'Gemini' }).success).toBe(false)
        expect(input).toEqual({ provider: { provider: 'openai', configId: 'cfg-1' } })
    })

    it('maps every picked name of an object-valued multi-select back to its value', async () => {
        const schemas: z.ZodObject[] = []
        const ports: FillInputPorts = {
            resolveProperty: noOptions,
            completeObject: ({ schema }) => {
                schemas.push(schema)
                return Promise.resolve({ tags: ['Red', 'Blue'] })
            },
        }

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ tags: prop({
                type: PropertyType.STATIC_MULTI_SELECT_DROPDOWN,
                required: true,
                options: { options: [
                    { label: 'Red', value: { id: 1 } },
                    { label: 'Green', value: { id: 2 } },
                    { label: 'Blue', value: { id: 3 } },
                ] },
            }) })),
            instruction: 'tag it red and blue',
            ports,
        })

        expect(schemas[0].safeParse({ tags: ['Green'] }).success).toBe(true)
        expect(schemas[0].safeParse({ tags: [{}] }).success).toBe(false)
        expect(input).toEqual({ tags: [{ id: 1 }, { id: 3 }] })
    })

    it('keeps the open dropdown schema when the options cannot be resolved', async () => {
        const schemas: z.ZodObject[] = []
        const ports: FillInputPorts = {
            resolveProperty: noOptions,
            completeObject: ({ schema }) => {
                schemas.push(schema)
                return Promise.resolve({ channel: 'C9' })
            },
        }

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ channel: prop({ type: PropertyType.DROPDOWN, required: true }) })),
            instruction: 'post in C9',
            ports,
        })

        expect(schemas[0].safeParse({ channel: 'anything' }).success).toBe(true)
        expect(schemas[0].safeParse({ channel: 7 }).success).toBe(true)
        expect(input).toEqual({ channel: 'C9' })
    })

    it('keeps a searchable dropdown open to an exact ID beyond the listed first page', async () => {
        const firstPage: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [{ label: 'Ada', value: 'CUST-1' }],
        })
        const schemas: z.ZodObject[] = []
        const prompts: string[] = []
        const ports: FillInputPorts = {
            resolveProperty: firstPage,
            completeObject: ({ schema, prompt }) => {
                schemas.push(schema)
                prompts.push(prompt)
                return Promise.resolve({ customer: 'CUST-OLD-9' })
            },
        }

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({ customer: prop({ type: PropertyType.DROPDOWN, required: true, refreshOnSearch: true }) })),
            instruction: 'bill customer CUST-OLD-9',
            ports,
        })

        expect(schemas[0].safeParse({ customer: 'Ada' }).success).toBe(true)
        expect(schemas[0].safeParse({ customer: 'CUST-OLD-9' }).success).toBe(true)
        expect(prompts[0]).toContain('may be incomplete')
        expect(input).toEqual({ customer: 'CUST-OLD-9' })
    })

    it('maps a listed name of a searchable dropdown to its value and keeps a fully listed one strict', async () => {
        const firstPage: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [{ label: 'Ada', value: { id: 'CUST-1' } }],
        })
        const schemas: z.ZodObject[] = []
        const prompts: string[] = []
        const ports: FillInputPorts = {
            resolveProperty: firstPage,
            completeObject: ({ schema, prompt }) => {
                schemas.push(schema)
                prompts.push(prompt)
                return Promise.resolve({ customer: 'Ada', plan: 'Ada' })
            },
        }

        const input = await pieceInputFiller.fillInput({
            action: sendMessage(props({
                customer: prop({ type: PropertyType.MULTI_SELECT_DROPDOWN, required: true, refreshOnSearch: true }),
                plan: prop({ type: PropertyType.DROPDOWN, required: true }),
            })),
            instruction: 'bill Ada',
            ports,
        })

        expect(schemas[0].safeParse({ customer: ['Ada', 'CUST-OLD-9'], plan: 'Ada' }).success).toBe(true)
        expect(schemas[0].safeParse({ customer: ['Ada'], plan: 'CUST-OLD-9' }).success).toBe(false)
        expect(prompts[0]).toContain('"customer" may be incomplete')
        expect(prompts[0]).not.toContain('"plan" may be incomplete')
        expect(input).toEqual({ customer: { id: 'CUST-1' }, plan: { id: 'CUST-1' } })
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

    it('never sends an unknown dropdown answer through raw', async () => {
        const withOptions: ResolveProperty = () => Promise.resolve<PropertyResolutionResult>({
            status: 'options',
            options: [{ label: 'general', value: { id: 'C1' } }],
        })
        const ports = portsWith([{ channel: '{{connections[\'x\']}}' }], withOptions)

        const resolved = await pieceInputFiller.fillInput({
            action: sendMessage(props({ channel: prop({ type: PropertyType.DROPDOWN, required: true }) })),
            instruction: 'post somewhere',
            ports,
        })

        expect(JSON.stringify(resolved)).not.toContain('{{')
    })

    it('never sends an unknown multi-select answer through raw, while still mapping the known ones', async () => {
        const ports = portsWith([{ tags: ['Red', '{{connections[\'x\']}}'] }])

        const resolved = await pieceInputFiller.fillInput({
            action: sendMessage(props({ tags: prop({
                type: PropertyType.STATIC_MULTI_SELECT_DROPDOWN,
                required: true,
                options: { options: [{ label: 'Red', value: { id: 1 } }] },
            }) })),
            instruction: 'tag it',
            ports,
        })

        expect(JSON.stringify(resolved)).not.toContain('{{')
        expect(Array.isArray(resolved['tags']) && resolved['tags'][0]).toEqual({ id: 1 })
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
