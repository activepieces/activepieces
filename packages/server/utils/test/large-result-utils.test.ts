import { describe, expect, it } from 'vitest'
import { largeResultUtils, MAX_TOOL_RESULT_BYTES, MAX_TOOL_RESULT_CHARS } from '../src/large-result-utils'

function gmailSearchOutput(messageCount: number) {
    return {
        found: true,
        results: {
            count: messageCount,
            messages: Array.from({ length: messageCount }, (_, index) => ({
                id: `msg-${index}`,
                subject: `Subject number ${index}`,
                from: { text: `sender-${index}@example.com` },
                date: '2026-08-17T15:49:40.000Z',
                headerLines: Array.from({ length: 40 }, (_, line) => ({
                    key: `header-${line}`,
                    line: `ARC-Seal: ${'b'.repeat(1_200)}`,
                })),
                html: `<html>${'h'.repeat(200_000)}</html>`,
                text: 't'.repeat(120_000),
                textAsHtml: 'a'.repeat(120_000),
            })),
        },
    }
}

describe('largeResultUtils.fitToBudget', () => {
    const wrapAsToolResult = (json: string) => JSON.stringify({ content: [{ type: 'text', text: `✅ Find Email completed.\n\n${json}` }] })

    it('keeps every record of a Gmail search, subjects and senders intact', () => {
        const fitted = largeResultUtils.fitToBudget({
            value: gmailSearchOutput(5),
            maxBytes: MAX_TOOL_RESULT_BYTES,
            wrap: wrapAsToolResult,
        })

        expect(fitted).not.toBeNull()
        for (let index = 0; index < 5; index++) {
            expect(fitted).toContain(`Subject number ${index}`)
            expect(fitted).toContain(`sender-${index}@example.com`)
        }
    })

    it('measures the wrapped form, so escaping cannot push the result over budget', () => {
        const quoteHeavy = { rows: Array.from({ length: 400 }, (_, index) => ({ note: `"${'q'.repeat(900)}" ${index}` })) }
        const fitted = largeResultUtils.fitToBudget({
            value: quoteHeavy,
            maxBytes: MAX_TOOL_RESULT_BYTES,
            wrap: wrapAsToolResult,
        })

        expect(fitted).not.toBeNull()
        expect(Buffer.byteLength(fitted as string, 'utf8')).toBeLessThanOrEqual(MAX_TOOL_RESULT_BYTES)
    })

    it('returns null when no rung fits, rather than a mangled prefix', () => {
        const wide = Object.fromEntries(Array.from({ length: 50_000 }, (_, index) => [`key-${index}`, index]))
        expect(largeResultUtils.fitToBudget({ value: wide, maxBytes: MAX_TOOL_RESULT_BYTES, wrap: wrapAsToolResult })).toBeNull()
    })

    it('shows a circular payload with the loop marked instead of refusing it', () => {
        const circular: Record<string, unknown> = { id: 'row-1', blob: 'c'.repeat(400_000) }
        circular['self'] = circular
        const fitted = largeResultUtils.fitToBudget({ value: circular, maxBytes: MAX_TOOL_RESULT_BYTES, wrap: wrapAsToolResult })

        expect(fitted).toContain('row-1')
        expect(fitted).toContain('[circular]')
    })
})

describe('largeResultUtils.shrinkValue', () => {
    it('marks how much of a string was cut', () => {
        const shrunk = largeResultUtils.shrinkValue({
            value: { short: 'hi', long: 'a'.repeat(5_000) },
            limits: { maxStringLength: 2_000, maxArrayItems: 20 },
        }) as Record<string, string>

        expect(shrunk.short).toBe('hi')
        expect(shrunk.long).toBe(`${'a'.repeat(1_600)}…[3000 chars omitted]${'a'.repeat(400)}`)
    })

    it('says how many array items it left out', () => {
        const shrunk = largeResultUtils.shrinkValue({
            value: Array.from({ length: 50 }, (_, index) => index),
            limits: { maxStringLength: 2_000, maxArrayItems: 20 },
        }) as unknown[]

        expect(shrunk).toHaveLength(21)
        expect(shrunk[20]).toBe('…and 30 more items')
    })

    it('leaves a value that is already within the limits untouched', () => {
        const value = { a: { b: { c: 'value' } }, list: [1, 2] }
        expect(largeResultUtils.shrinkValue({ value, limits: { maxStringLength: 2_000, maxArrayItems: 20 } })).toEqual(value)
    })
})

describe('largeResultUtils.boundToolResult', () => {
    const contentOf = (result: unknown): Array<Record<string, unknown>> => {
        if (typeof result !== 'object' || result === null || !('content' in result) || !Array.isArray(result.content)) throw new Error('not an envelope')
        return result.content
    }
    const noticeOf = (result: unknown): string => String(contentOf(result)[0]['text'])
    const shownChars = (result: unknown): number => contentOf(result).reduce((sum, part) => sum + (typeof part['text'] === 'string' ? part['text'].length : 0), 0)
    const textResult = (text: string) => ({ content: [{ type: 'text', text }] })
    const saveInto = (saved: string[]) => async ({ json }: { json: string }) => {
        saved.push(json)
        return 'file_1'
    }

    it('returns a result under the budget as the same object', async () => {
        const result = textResult('x'.repeat(39_000))
        expect(await largeResultUtils.boundToolResult({ result })).toBe(result)
    })

    it('cuts plain text to the budget, keeping head and tail', async () => {
        const bounded = await largeResultUtils.boundToolResult({ result: textResult(`HEAD${'x'.repeat(80_000)}TAIL`) })
        const text = String(contentOf(bounded)[1]['text'])

        expect(shownChars(bounded)).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
        expect(shownChars(bounded)).toBeGreaterThan(MAX_TOOL_RESULT_CHARS - 1_000)
        expect(text.startsWith('HEAD')).toBe(true)
        expect(text.endsWith('TAIL')).toBe(true)
        expect(text).toMatch(/…\[\d+ chars omitted\]/)
    })

    it('cuts JSON text structurally, so every record survives', async () => {
        const rows = Array.from({ length: 30 }, (_, index) => ({ id: `row-${index}`, body: 'b'.repeat(5_000) }))
        const bounded = await largeResultUtils.boundToolResult({ result: textResult(JSON.stringify({ rows })) })
        const shown = JSON.parse(String(contentOf(bounded)[1]['text']))

        expect(shown.rows).toHaveLength(30)
        expect(shown.rows[29].id).toBe('row-29')
        expect(shownChars(bounded)).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
    })

    it('parses JSON held in a string field and describes its shape', async () => {
        const saved: string[] = []
        const photos = Array.from({ length: 5_000 }, (_, index) => ({ id: index, title: `photo ${index}` }))
        const bounded = await largeResultUtils.boundToolResult({ result: { url: 'https://example.com', content: JSON.stringify(photos) }, save: saveInto(saved) })

        expect(JSON.parse(saved[0])).toEqual({ url: 'https://example.com', content: photos })
        expect(noticeOf(bounded)).toContain('read inputs.data (an object {url: string, content: array(5000)})')
        expect(JSON.parse(String(contentOf(bounded)[1]['text'])).content[0]).toEqual({ id: 0, title: 'photo 0' })
    })

    it('leaves image parts untouched and does not count them', async () => {
        const image = { type: 'image', data: 'i'.repeat(500_000), mimeType: 'image/png' }
        const small = { content: [{ type: 'text', text: 'caption' }, image] }
        expect(await largeResultUtils.boundToolResult({ result: small })).toBe(small)

        const bounded = await largeResultUtils.boundToolResult({ result: { content: [{ type: 'text', text: 's'.repeat(60_000) }, image] } })
        expect(contentOf(bounded)).toContain(image)
    })

    it('saves only when it cuts, and tells the model how to read the file', async () => {
        const saved: string[] = []
        await largeResultUtils.boundToolResult({ result: textResult('small'), save: saveInto(saved) })
        expect(saved).toHaveLength(0)

        const text = 'line\n'.repeat(20_000)
        const bounded = await largeResultUtils.boundToolResult({ result: textResult(text), save: saveInto(saved) })

        expect(JSON.parse(saved[0])).toBe(text)
        expect(noticeOf(bounded)).toMatch(/^\[Output cut: showing about \d+ of 100000 chars\. /)
        expect(noticeOf(bounded)).toContain(`Full output is saved as file file_1: to use the rest, call ap_run_code with inputFileIds:["file_1"] and read inputs.data (a string of ${text.length} chars; search or slice it as a string). Do not repeat this call to get it.]`)
    })

    it('says the output was not saved when there is no save or the save fails', async () => {
        const result = textResult('n'.repeat(80_000))
        const failing = async (): Promise<string | null> => {
            throw new Error('storage down')
        }
        for (const bounded of [await largeResultUtils.boundToolResult({ result }), await largeResultUtils.boundToolResult({ result, save: failing })]) {
            expect(noticeOf(bounded)).toContain('Not saved: narrow the request (filter, fewer fields, a page).]')
        }
    })

    it('keeps control fields and drops structuredContent on a cut', async () => {
        const result = {
            content: [{ type: 'text', text: 'summary' }],
            structuredContent: { rows: 'r'.repeat(60_000) },
            billedAtCost: true,
            producedFiles: [{ fileId: 'f1' }],
            isError: true,
            _meta: { connectionLabel: 'Work' },
        }
        const bounded = await largeResultUtils.boundToolResult({ result })

        expect(bounded).toMatchObject({ billedAtCost: true, producedFiles: [{ fileId: 'f1' }], isError: true, _meta: { connectionLabel: 'Work' } })
        expect(bounded).not.toHaveProperty('structuredContent')
    })

    it('keeps many small parts within the budget', async () => {
        const parts = Array.from({ length: 5_000 }, (_, index) => ({ type: 'text', text: `part ${index} ${'p'.repeat(40)}` }))
        expect(shownChars(await largeResultUtils.boundToolResult({ result: { content: parts } }))).toBeLessThanOrEqual(MAX_TOOL_RESULT_CHARS)
    })

    it('handles a circular result', async () => {
        const circular: Record<string, unknown> = { id: 'row-1', blob: 'c'.repeat(400_000) }
        circular['self'] = circular
        const bounded = await largeResultUtils.boundToolResult({ result: circular })
        expect(JSON.stringify(bounded)).toContain('[circular]')
    })
})
