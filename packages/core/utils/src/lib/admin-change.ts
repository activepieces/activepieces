import { z } from 'zod'

const AdminChangeParam = z.union([z.string(), z.number(), z.object({ key: z.string() })])

export const AdminChangeText = z.object({
    key: z.string(),
    params: z.record(z.string(), AdminChangeParam).optional(),
})
export type AdminChangeText = z.infer<typeof AdminChangeText>

export const AdminChangeValue = z.discriminatedUnion('type', [
    z.object({ type: z.literal('text'), text: z.string() }),
    z.object({ type: z.literal('switch'), on: z.boolean() }),
    z.object({ type: z.literal('number'), value: z.number() }),
    z.object({ type: z.literal('limit'), value: z.number().nullable() }),
    z.object({ type: z.literal('color'), hex: z.string().nullable() }),
    z.object({ type: z.literal('projectColor'), color: z.string() }),
    z.object({ type: z.literal('list'), items: z.array(z.union([z.string(), AdminChangeText])), total: z.number() }),
    z.object({ type: z.literal('secret'), last4: z.string() }),
    z.object({ type: z.literal('time'), at: z.string().nullable() }),
    z.object({ type: z.literal('label'), label: AdminChangeText }),
])
export type AdminChangeValue = z.infer<typeof AdminChangeValue>

export const AdminChangeRow = z.object({
    label: AdminChangeText,
    from: AdminChangeValue.optional(),
    to: AdminChangeValue,
})
export type AdminChangeRow = z.infer<typeof AdminChangeRow>

export const AdminChangeGroup = z.object({
    title: AdminChangeText.optional(),
    rows: z.array(AdminChangeRow),
})
export type AdminChangeGroup = z.infer<typeof AdminChangeGroup>

export const AdminChangeRisk = z.enum(['destructive', 'access', 'setting', 'cosmetic'])
export type AdminChangeRisk = z.infer<typeof AdminChangeRisk>

export const AdminChangeSummary = z.object({
    v: z.literal(1),
    risk: AdminChangeRisk,
    headline: AdminChangeText,
    done: AdminChangeText,
    verb: AdminChangeText,
    consequences: z.array(AdminChangeText),
    warning: z.boolean(),
    groups: z.array(AdminChangeGroup),
    page: z.string(),
})
export type AdminChangeSummary = z.infer<typeof AdminChangeSummary>

export const ADMIN_CHANGE_NOT_SHOWN = 'This change was not shown to the user and did not run'

export function adminChangeMeaning(summary: AdminChangeSummary | undefined): unknown {
    return summary && { ...summary, groups: summary.groups.map((group) => ({ ...group, rows: group.rows.filter((row) => row.to.type !== 'time') })) }
}
