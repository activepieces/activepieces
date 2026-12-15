import { ApId, ApResourceKind, isNil, isObject, Permission, tryCatch } from '@activepieces/core-utils'
import { AgentPageContext, AppConnectionStatus, FlowRunStatus, flowStructureUtil, PLATFORM_ADMIN_PAGE_KIND, PlatformRole, ResourcePageContext, ROUTE_PAGE_KIND, RoutePageContext } from '@activepieces/shared'
import { ModelMessage, TextPart } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { flowService } from '../../../flows/flow/flow.service'
import { flowRunService } from '../../../flows/flow-run/flow-run-service'
import { flowVersionService } from '../../../flows/flow-version/flow-version.service'
import { resolvePermissionChecker } from '../../../mcp/mcp-permissions'
import { platformAdminApi } from '../../../mcp/platform-admin/platform-admin-api'
import { tableService } from '../../../tables/table/table.service'
import { userService } from '../../../user/user-service'

async function build({ pageContext, userId, log }: BuildParams): Promise<PageNote | null> {
    if (isNil(pageContext)) {
        return null
    }
    if (pageContext.kind === PLATFORM_ADMIN_PAGE_KIND) {
        return buildAdminNote({ doc: pageContext.doc, userId, log })
    }
    if (pageContext.kind === ROUTE_PAGE_KIND) {
        return buildRouteNote({ pageContext, userId, log })
    }
    const page = PAGES[pageContext.kind]
    const checker = await resolvePermissionChecker({ userId, projectId: pageContext.projectId, log })
    if (!isNil(checker.check(page.permission, NOTE_PREFIX))) {
        return null
    }
    const description = await page.describe({ pageContext, log })
    return { part: { type: 'text', text: format({ pageContext, description }), providerOptions: NOTE_MARKER }, readsData: true }
}

async function buildAdminNote({ doc, userId, log }: { doc: string | undefined, userId: string, log: FastifyBaseLogger }): Promise<PageNote | null> {
    const { data: user } = await tryCatch(() => userService(log).getOneOrFail({ id: userId }))
    if (user?.platformRole !== PlatformRole.ADMIN) {
        return null
    }
    const knownDoc = !isNil(doc) && platformAdminApi.docs().includes(doc) ? doc : null
    const page = isNil(knownDoc) ? 'a Platform Admin page' : `the Platform Admin page with guide ${quote(knownDoc)}`
    return { part: note(`they were looking at ${page}`), readsData: false }
}

async function buildRouteNote({ pageContext, userId, log }: { pageContext: RoutePageContext, userId: string, log: FastifyBaseLogger }): Promise<PageNote | null> {
    const { route, params = {}, filters, stepName } = pageContext
    const details = await describeParams({ params, stepName, userId, log })
    if (isNil(details)) {
        return null
    }
    const path = fillRoute({ route, params })
    return { part: note(`they were on the page ${quote(path)}${details.text}${formatFilters(filters)}`), readsData: details.readsData }
}

async function describeParams({ params, stepName, userId, log }: { params: Record<string, string>, stepName: string | undefined, userId: string, log: FastifyBaseLogger }): Promise<ParamDetails | null> {
    const resolvable = Object.entries(params).flatMap(([name, id]) => {
        const resolver = PARAM_RESOLVERS[name]
        return isNil(resolver) ? [] : [{ resolver, id }]
    })
    if (resolvable.length === 0) {
        return { text: '', readsData: false }
    }
    const projectId = params.projectId
    if (isNil(projectId)) {
        return null
    }
    const checker = await resolvePermissionChecker({ userId, projectId, log })
    const denied = resolvable.some(({ resolver }) => !isNil(checker.check(resolver.permission, NOTE_PREFIX)))
    if (denied) {
        return null
    }
    const texts = await Promise.all(resolvable.map(({ resolver, id }) => resolver.describe({ id, projectId, stepName, log })))
    return { text: texts.join(''), readsData: true }
}

function fillRoute({ route, params }: { route: string, params: Record<string, string> }): string {
    return route.split('/').flatMap((segment) => {
        if (!segment.startsWith(':')) {
            return [segment]
        }
        const value = params[segment.replace(/^:|\?$/g, '')]
        return isNil(value) ? [] : [value]
    }).join('/')
}

async function describeRun({ id, projectId, stepName, log }: ParamDescribeParams): Promise<string> {
    const { data: run } = await tryCatch(() => flowRunService(log).getOne({ id, projectId }))
    if (isNil(run)) {
        return ''
    }
    const flowName = run.flowVersion?.displayName
    const flow = isNil(flowName) ? '' : ` of flow ${quote(flowName)}`
    const failed = isNil(run.failedStep) ? '' : `, failed at step ${quote(run.failedStep.displayName)} (${run.failedStep.name})`
    const selected = await describeSelectedStep({ flowVersionId: run.flowVersionId, stepName, log })
    return ` (run${flow}, status ${run.status}${failed}${selected})`
}

async function describeSelectedStep({ flowVersionId, stepName, log }: { flowVersionId: string, stepName: string | undefined, log: FastifyBaseLogger }): Promise<string> {
    if (isNil(stepName)) {
        return ''
    }
    const { data: flowVersion } = await tryCatch(() => flowVersionService(log).getOne(flowVersionId))
    const step = isNil(flowVersion) ? undefined : flowStructureUtil.getStep(stepName, flowVersion.trigger)
    return isNil(step) ? '' : `, with step ${quote(step.displayName)} (${step.name}) selected`
}

function formatFilters(filters: Record<string, string[]> | undefined): string {
    const parts = Object.entries(filters ?? {}).flatMap(([key, values]) => {
        const checked = values.filter(isCheckedValue)
        return checked.length === 0 ? [] : [`${key} ${checked.map(quote).join(', ')}`]
    })
    return parts.length === 0 ? '' : `, filtered by ${parts.join('; ')}`
}

function isCheckedValue(value: string): boolean {
    return ApId.safeParse(value).success || ISO_DATE.safeParse(value).success || KNOWN_STATUSES.has(value)
}

function note(seen: string): TextPart {
    return { type: 'text', text: `${NOTE_PREFIX} When the user sent this message, ${seen}. They may be on another page now.`, providerOptions: NOTE_MARKER }
}

function isNote(part: unknown): boolean {
    return isObject(part)
        && isObject(part.providerOptions)
        && isObject(part.providerOptions.activepieces)
        && part.providerOptions.activepieces.pageContextNote === true
}

function isLatestIn({ note, messages }: { note: TextPart, messages: ModelMessage[] }): boolean {
    return notesIn(messages).at(-1) === note.text
}

function ensureVisible({ note, messages }: { note: TextPart | null, messages: ModelMessage[] }): ModelMessage[] {
    if (isNil(note) || notesIn(messages).includes(note.text)) {
        return messages
    }
    const lastUser = messages.reduce((found, message, index) => message.role === 'user' ? index : found, -1)
    if (lastUser === -1) {
        return messages
    }
    return messages.map((message, index) => index === lastUser && message.role === 'user'
        ? { ...message, content: [note, ...(typeof message.content === 'string' ? [{ type: 'text' as const, text: message.content }] : message.content)] }
        : message)
}

function notesIn(messages: ModelMessage[]): string[] {
    return messages.flatMap((message) => {
        if (message.role !== 'user' || typeof message.content === 'string') {
            return []
        }
        return message.content.flatMap((part) => part.type === 'text' && isNote(part) ? [part.text] : [])
    })
}

function format({ pageContext, description }: { pageContext: ResourcePageContext, description: PageDescription }): string {
    const name = isNil(description.name) ? '' : ` ${quote(description.name)}`
    const step = isNil(description.step) ? '' : `, with step ${quote(description.step.displayName)} (${description.step.name}) selected`
    return `${NOTE_PREFIX} When the user sent this message, they were looking at ${pageContext.kind}${name} (id ${pageContext.id}) in project ${pageContext.projectId}${step}. They may be on another page now.`
}

async function describeFlow({ pageContext: { id, projectId, stepName }, log }: DescribeParams): Promise<PageDescription> {
    const { data: flow } = await tryCatch(() => flowService(log).getOnePopulated({ id, projectId }))
    if (isNil(flow)) {
        return UNKNOWN_PAGE
    }
    const step = isNil(stepName) ? undefined : flowStructureUtil.getStep(stepName, flow.version.trigger)
    return {
        name: flow.version.displayName,
        step: isNil(step) ? null : { name: step.name, displayName: step.displayName },
    }
}

async function describeTable({ pageContext: { id, projectId } }: DescribeParams): Promise<PageDescription> {
    const { data: table } = await tryCatch(() => tableService.getOneOrThrow({ id, projectId }))
    return { name: table?.name ?? null, step: null }
}

function quote(text: string): string {
    const capped = text.length > MAX_NAME_LENGTH ? `${text.slice(0, MAX_NAME_LENGTH)}…` : text
    return JSON.stringify(capped)
}

const PAGES: Record<ApResourceKind, PageKind> = {
    [ApResourceKind.FLOW]: { permission: Permission.READ_FLOW, describe: describeFlow },
    [ApResourceKind.TABLE]: { permission: Permission.READ_TABLE, describe: describeTable },
}

const PARAM_RESOLVERS: Partial<Record<string, ParamResolver>> = {
    runId: { permission: Permission.READ_RUN, describe: describeRun },
}

const KNOWN_STATUSES = new Set<string>([...Object.values(FlowRunStatus), ...Object.values(AppConnectionStatus)])

const ISO_DATE = z.iso.datetime()

const NOTE_PREFIX = '[Page context]'

const NOTE_MARKER = { activepieces: { pageContextNote: true } }

const MAX_NAME_LENGTH = 100

const UNKNOWN_PAGE: PageDescription = { name: null, step: null }

type BuildParams = {
    pageContext: AgentPageContext | undefined
    userId: string
    log: FastifyBaseLogger
}

type DescribeParams = {
    pageContext: ResourcePageContext
    log: FastifyBaseLogger
}

type PageKind = {
    permission: Permission
    describe: (params: DescribeParams) => Promise<PageDescription>
}

type ParamDescribeParams = {
    id: string
    projectId: string
    stepName: string | undefined
    log: FastifyBaseLogger
}

type ParamResolver = {
    permission: Permission
    describe: (params: ParamDescribeParams) => Promise<string>
}

type ParamDetails = {
    text: string
    readsData: boolean
}

type PageNote = {
    part: TextPart
    readsData: boolean
}

type PageDescription = {
    name: string | null
    step: { name: string, displayName: string } | null
}

export const agentPageContextNote = { build, isNote, isLatestIn, ensureVisible }
