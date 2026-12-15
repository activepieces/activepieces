import { ApResourceKind, isNil, isObject, Permission, tryCatch } from '@activepieces/core-utils'
import { AgentPageContext, AppConnectionStatus, FlowRunStatus, flowStructureUtil, PLATFORM_ADMIN_PAGE_KIND, PlatformRole, PROJECT_PAGE_KIND, ProjectPage, ProjectPageContext, ProjectPageFilters, ResourcePageContext } from '@activepieces/shared'
import { ModelMessage, TextPart } from 'ai'
import { FastifyBaseLogger } from 'fastify'
import { flowService } from '../../../flows/flow/flow.service'
import { flowRunService } from '../../../flows/flow-run/flow-run-service'
import { flowVersionService } from '../../../flows/flow-version/flow-version.service'
import { resolvePermissionChecker } from '../../../mcp/mcp-permissions'
import { platformAdminApi } from '../../../mcp/platform-admin/platform-admin-api'
import { tableService } from '../../../tables/table/table.service'
import { userService } from '../../../user/user-service'

async function build({ pageContext, userId, log }: BuildParams): Promise<TextPart | null> {
    if (isNil(pageContext)) {
        return null
    }
    if (pageContext.kind === PLATFORM_ADMIN_PAGE_KIND) {
        return buildAdminNote({ doc: pageContext.doc, userId, log })
    }
    if (pageContext.kind === PROJECT_PAGE_KIND) {
        return buildProjectPageNote({ pageContext, userId, log })
    }
    const page = PAGES[pageContext.kind]
    const checker = await resolvePermissionChecker({ userId, projectId: pageContext.projectId, log })
    if (!isNil(checker.check(page.permission, NOTE_PREFIX))) {
        return null
    }
    const description = await page.describe({ pageContext, log })
    return { type: 'text', text: format({ pageContext, description }), providerOptions: NOTE_MARKER }
}

async function buildAdminNote({ doc, userId, log }: { doc: string | undefined, userId: string, log: FastifyBaseLogger }): Promise<TextPart | null> {
    const { data: user } = await tryCatch(() => userService(log).getOneOrFail({ id: userId }))
    if (user?.platformRole !== PlatformRole.ADMIN) {
        return null
    }
    const knownDoc = !isNil(doc) && platformAdminApi.docs().includes(doc) ? doc : null
    const page = isNil(knownDoc) ? 'a Platform Admin page' : `the Platform Admin page with guide ${quote(knownDoc)}`
    return { type: 'text', text: `${NOTE_PREFIX} When the user sent this message, they were looking at ${page}. They may be on another page now.`, providerOptions: NOTE_MARKER }
}

async function buildProjectPageNote({ pageContext, userId, log }: { pageContext: ProjectPageContext, userId: string, log: FastifyBaseLogger }): Promise<TextPart | null> {
    const { page, projectId, id, stepName, filters } = pageContext
    const isRunDetail = page === ProjectPage.RUN && !isNil(id) && !isNil(projectId)
    if (isRunDetail) {
        const checker = await resolvePermissionChecker({ userId, projectId, log })
        if (!isNil(checker.check(Permission.READ_RUN, NOTE_PREFIX))) {
            return null
        }
        const run = await describeRun({ id, projectId, stepName, log })
        return note(`they were looking at run ${id}${run.flow} in project ${projectId}${run.state}`)
    }
    const item = isNil(id) ? '' : ` (id ${id})`
    const project = isNil(projectId) ? '' : ` in project ${projectId}`
    return note(`they were looking at the ${PROJECT_PAGE_NAMES[page]} page${item}${project}${formatFilters({ page, filters })}`)
}

async function describeRun({ id, projectId, stepName, log }: { id: string, projectId: string, stepName: string | undefined, log: FastifyBaseLogger }): Promise<RunDescription> {
    const { data: run } = await tryCatch(() => flowRunService(log).getOne({ id, projectId }))
    if (isNil(run)) {
        return { flow: '', state: '' }
    }
    const flowName = run.flowVersion?.displayName
    const flow = isNil(flowName) ? '' : ` of flow ${quote(flowName)}`
    const failed = isNil(run.failedStep) ? '' : `, failed at step ${quote(run.failedStep.displayName)} (${run.failedStep.name})`
    const selected = await describeSelectedStep({ flowVersionId: run.flowVersionId, stepName, log })
    return { flow, state: `, status ${run.status}${failed}${selected}` }
}

async function describeSelectedStep({ flowVersionId, stepName, log }: { flowVersionId: string, stepName: string | undefined, log: FastifyBaseLogger }): Promise<string> {
    if (isNil(stepName)) {
        return ''
    }
    const { data: flowVersion } = await tryCatch(() => flowVersionService(log).getOne(flowVersionId))
    const step = isNil(flowVersion) ? undefined : flowStructureUtil.getStep(stepName, flowVersion.trigger)
    return isNil(step) ? '' : `, with step ${quote(step.displayName)} (${step.name}) selected`
}

function formatFilters({ page, filters }: { page: ProjectPage, filters: ProjectPageFilters | undefined }): string {
    const known = KNOWN_STATUSES[page] ?? []
    const checked = { ...filters, status: filters?.status?.filter((status) => known.includes(status)) }
    const parts = Object.entries(checked).flatMap(([key, value]) => {
        if (isNil(value)) {
            return []
        }
        const values = Array.isArray(value) ? value : [value]
        return values.length === 0 ? [] : [`${key} ${values.map(quote).join(', ')}`]
    })
    return parts.length === 0 ? '' : `, filtered by ${parts.join('; ')}`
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

const PROJECT_PAGE_NAMES: Record<ProjectPage, string> = {
    [ProjectPage.RUNS]: 'Runs',
    [ProjectPage.RUN]: 'Run',
    [ProjectPage.FLOWS]: 'Flows',
    [ProjectPage.AUTOMATIONS]: 'Automations',
    [ProjectPage.CONNECTIONS]: 'Connections',
    [ProjectPage.VARIABLES]: 'Variables',
    [ProjectPage.TABLES]: 'Tables',
    [ProjectPage.AGENTS]: 'Agents',
    [ProjectPage.AGENT]: 'Agent',
    [ProjectPage.AGENT_RUNS]: 'Agent runs',
    [ProjectPage.SETTINGS]: 'Project settings',
    [ProjectPage.RELEASES]: 'Releases',
    [ProjectPage.RELEASE]: 'Release',
    [ProjectPage.APPROVALS]: 'Approvals',
    [ProjectPage.ACCOUNT_SETTINGS]: 'Account settings',
}

const KNOWN_STATUSES: Partial<Record<ProjectPage, string[]>> = {
    [ProjectPage.RUNS]: Object.values(FlowRunStatus),
    [ProjectPage.CONNECTIONS]: Object.values(AppConnectionStatus),
}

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

type RunDescription = {
    flow: string
    state: string
}

type PageDescription = {
    name: string | null
    step: { name: string, displayName: string } | null
}

export const agentPageContextNote = { build, isNote, isLatestIn, ensureVisible }
