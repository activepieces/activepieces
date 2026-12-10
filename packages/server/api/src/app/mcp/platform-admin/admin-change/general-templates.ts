import { AdminChangeGroup, AdminChangeRow, AdminChangeText, AdminChangeValue, isNil } from '@activepieces/core-utils'
import { PieceSelectorConfig, PieceSelectorTabConfig, PieceSelectorTabSection, PlatformThemeColors, UpdatePlatformRequestBody } from '@activepieces/shared'
import { assertPersonalProjectsCanBeTurnedOff, platformService } from '../../../platform/platform.service'
import { AdminChangeTemplate, kit, SETTING_KEYS } from './admin-change-kit'

const { k, text, row, group, summary, value } = kit

function pinnedRows({ before, after, nameOf }: { before: string[], after: string[] | undefined, nameOf: (name: string) => string }): (AdminChangeRow | null)[] {
    if (isNil(after)) {
        return []
    }
    const added = after.filter((name) => !before.includes(name)).map(nameOf)
    const removed = before.filter((name) => !after.includes(name)).map(nameOf)
    return [row(text(k.pin), undefined, added.length > 0 ? kit.list(added) : undefined), row(text(k.unpin), undefined, removed.length > 0 ? kit.list(removed) : undefined)]
}

function tabTitle(tab: PieceSelectorTabConfig): string | AdminChangeText {
    return tab.kind === 'BUILTIN' && !isNil(tab.builtinTab) ? text(BUILTIN_TABS[tab.builtinTab]) : tab.title ?? ''
}

function tabName(tab: PieceSelectorTabConfig): AdminChangeText['params'] {
    return { tab: tabTitle(tab) }
}

function iconOf(icon: string | undefined): AdminChangeValue {
    return isNil(icon) ? value.label(k.valueNotSet) : value.text(icon)
}

function tabOrderRow({ before, after }: { before: PieceSelectorTabConfig[], after: PieceSelectorTabConfig[] }): AdminChangeRow | null {
    const idsIn = (tabs: PieceSelectorTabConfig[], others: PieceSelectorTabConfig[]) => tabs.filter((tab) => others.some((other) => other.id === tab.id)).map((tab) => tab.id)
    return kit.same(idsIn(before, after), idsIn(after, before)) ? null : row(text(k.tabOrder), kit.list(before.map(tabTitle)), kit.list(after.map(tabTitle)))
}

function pickerRows({ before, after, nameOf }: { before: PieceSelectorConfig | null | undefined, after: PieceSelectorConfig | null | undefined, nameOf: (name: string) => string }): (AdminChangeRow | null)[] {
    if (after === undefined) {
        return []
    }
    if (after === null) {
        return [isNil(before) ? null : row(text(k.pickerLayout), undefined, value.label(k.valueDefaultLayout))]
    }
    const piecesOf = (tab: PieceSelectorTabConfig) => kit.list([...(tab.pieceNames ?? []).map(nameOf), ...(tab.sections ?? []).map((section) => sectionLine({ section, nameOf }))])
    const beforeTabs = new Map((before?.tabs ?? []).map((tab) => [tab.id, tab]))
    const afterIds = new Set(after.tabs.map((tab) => tab.id))
    const removed = [...beforeTabs.values()].filter((tab) => !afterIds.has(tab.id)).map((tab) => row(text(k.tabNamed, tabName(tab)), undefined, value.label(k.valueRemoved)))
    return [...after.tabs.flatMap((tab) => {
        const old = beforeTabs.get(tab.id)
        const label = text(k.tabNamed, tabName(old ?? tab))
        if (isNil(old)) {
            return [row(label, undefined, piecesOf(tab))]
        }
        return [
            row(label, value.text(old.title ?? ''), kit.defined(tab.title, value.text)),
            row(label, value.label(old.hidden ? k.valueHidden : k.valueShown), value.label(tab.hidden ? k.valueHidden : k.valueShown)),
            row(label, piecesOf(old), piecesOf(tab)),
            row(text(k.tabIcon, tabName(old)), iconOf(old.icon), iconOf(tab.icon)),
        ]
    }), ...removed, tabOrderRow({ before: before?.tabs ?? [], after: after.tabs })]
}

function sectionLine({ section, nameOf }: { section: PieceSelectorTabSection, nameOf: (name: string) => string }): string {
    return section.pieceNames.length === 0 ? section.title : `${section.title}: ${section.pieceNames.map(nameOf).join(', ')}`
}

function assertOnlyStatusColors({ before, after }: { before: object | null | undefined, after: object | null | undefined }): void {
    const withoutStatus = (colors: object | null | undefined) => Object.fromEntries(Object.entries(colors ?? {}).filter(([key, color]) => key !== 'status' && !isNil(color)))
    if (after !== undefined && !kit.same(withoutStatus(before), withoutStatus(after))) {
        kit.refuse(`themeColors replaces every theme color, and only status.danger, status.warning and status.success have a setting in Platform Admin. Send the other theme colors exactly as they are now: ${JSON.stringify(withoutStatus(before))}`)
    }
}

const GROUP_HEADLINES: Record<string, (request: UpdatePlatformRequestBody, rows: AdminChangeRow[]) => Pick<Parameters<typeof summary>[0], 'headline' | 'done' | 'consequences'>> = {
    [k.groupName]: (request) => ({ headline: text(k.renamePlatform, { name: request.name ?? '' }), done: text(k.renamedPlatform, { name: request.name ?? '' }) }),
    [k.groupColors]: () => ({ headline: text(k.changeColors), done: text(k.changedColors), consequences: [text(k.everyoneSeesColors)] }),
    [k.groupPinned]: () => ({ headline: text(k.changePinned), done: text(k.changedPinned) }),
    [k.groupPicker]: (request) => request.pieceSelectorConfig === null
        ? { headline: text(k.resetPicker), done: text(k.resetPickerDone), consequences: [text(k.pickerResetLoses)] }
        : { headline: text(k.changePicker), done: text(k.changedPicker) },
    [k.groupMembers]: (_request, rows) => kit.settingsHeadline({ rows, keys: SETTING_KEYS }),
}

export const generalTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/platforms/:id': async ({ platformId, body, log }) => {
        const before = await platformService(log).getOneOrThrow(platformId)
        const request = body as UpdatePlatformRequestBody
        assertOnlyStatusColors({ before: before.themeColors, after: request.themeColors })
        if (request.autoCreatePersonalProjects === false && before.autoCreatePersonalProjects) {
            await assertPersonalProjectsCanBeTurnedOff({ platform: before, log })
        }
        const nameOf = request.pinnedPieces || request.pieceSelectorConfig ? await kit.pieceNames({ platformId, log }) : (name: string) => name
        const statusColor = (colors: PlatformThemeColors | null | undefined, tone: 'danger' | 'warning' | 'success') => value.color(colors?.status?.[tone])
        const groups = [
            group(text(k.groupName), [row(text(k.platformName), value.text(before.name), kit.defined(request.name, value.text))]),
            group(text(k.groupColors), [
                row(text(k.brandColor), value.color(before.primaryColor), kit.defined(request.primaryColor, value.color)),
                ...STATUS_TONES.map(([tone, label]) => row(text(label), statusColor(before.themeColors, tone), request.themeColors === undefined ? undefined : statusColor(request.themeColors, tone))),
            ]),
            group(text(k.groupPinned), pinnedRows({ before: before.pinnedPieces, after: request.pinnedPieces, nameOf })),
            group(text(k.groupPicker), pickerRows({ before: before.pieceSelectorConfig, after: request.pieceSelectorConfig, nameOf })),
            group(text(k.groupMembers), [row(text(k.personalProjectsForNew), value.on(before.autoCreatePersonalProjects), kit.defined(request.autoCreatePersonalProjects, value.on))]),
        ].filter((item): item is AdminChangeGroup => !isNil(item))
        const rows = groups.flatMap((item) => item.rows)
        const [only] = groups
        const described = groups.length === 1 && !isNil(only?.title)
            ? GROUP_HEADLINES[only.title.key](request, rows)
            : { headline: text(k.changePlatform, { count: rows.length }), done: text(k.changedPlatform, { count: rows.length }), consequences: [] }
        return summary({ risk: 'cosmetic', page: '/platform/general', verb: text(k.verbSave), changes: true, groups: groups.length === 1 ? [{ rows }] : groups, ...described })
    },
}

const STATUS_TONES = [['danger', k.dangerColor], ['warning', k.warningColor], ['success', k.successColor]] as const

const BUILTIN_TABS: Record<NonNullable<PieceSelectorTabConfig['builtinTab']>, string> = {
    EXPLORE: k.tabExplore,
    APPS: k.tabApps,
    UTILITY: k.tabUtility,
    AI_AND_AGENTS: k.tabAi,
    APPROVALS: k.tabApprovals,
}
