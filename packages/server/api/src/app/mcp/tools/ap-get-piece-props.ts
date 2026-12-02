import { isNil, isObject, spreadIfDefined, tryCatch, unique } from '@activepieces/core-utils'
import { PieceMetadataModel, PiecePropertyMap } from '@activepieces/pieces-framework'
import { toolResultView } from '@activepieces/server-utils'
import { EngineResponse, EngineResponseStatus, FlowVersion, McpToolDefinition, ProjectScopedMcpServer, SampleDataFileType, WorkerJobType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { appConnectionService } from '../../app-connection/app-connection-service/app-connection-service'
import { flowService } from '../../flows/flow/flow.service'
import { sampleDataService } from '../../flows/step-run/sample-data.service'
import { getPiecePackageWithoutArchive, pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { userInteractionWatcher } from '../../workers/user-interaction-watcher'
import { mcpUtils, PropertyResolutionResult, PropSummary } from './mcp-utils'
import { pieceExpertise } from './piece-expertise'

async function describeComponent({ mcp, request, platformId, connectionLookup, pieces, log }: {
    mcp: ProjectScopedMcpServer
    request: ComponentRequest
    platformId: string
    connectionLookup: ConnectionPiecesLookup
    pieces: LoadedPieces
    log: FastifyBaseLogger
}): Promise<ComponentDescription> {
    const { pieceName, actionOrTriggerName, type, auth, flowId, input: providedInput } = request
    const requestedPiece = mcpUtils.normalizePieceName(pieceName) ?? pieceName
    const lookupByName = (componentName: string) => mcpUtils.pickPieceComponent({ piece: pieces.get(requestedPiece), pieceName: requestedPiece, componentName, componentType: type })
    const firstLookup = lookupByName(actionOrTriggerName)
    const lookup = isNil(firstLookup.closestName) ? firstLookup : lookupByName(firstLookup.closestName)
    if (lookup.error) {
        return lookup.error
    }

    const { piece, component, pieceName: normalized } = lookup
    const label = type === 'action' ? 'Action' : 'Trigger'
    const props = mcpUtils.buildPropSummaries(component.props)
    const requiresAuth = component.requireAuth && !isNil(piece.auth)

    const hasRealProject = mcpUtils.isProjectScoped(mcp)
    if (hasRealProject && requiresAuth && auth) {
        const authOwnership = validateAuthOwnership({ auth, pieceName: normalized, connectionLookup })
        if (authOwnership) {
            return authOwnership
        }
    }

    if (hasRealProject) {
        await resolvePropertyOptions({
            props,
            componentProps: component.props,
            pieceName: normalized,
            pieceVersion: piece.version,
            actionOrTriggerName: component.name,
            auth,
            flowId,
            providedInput: providedInput ?? {},
            projectId: mcp.projectId,
            platformId,
            log,
        })
    }

    const requiredInputs = mcpUtils.buildRequiredInputs({ props, providedInput })
    const exampleInput = mcpUtils.buildExampleInput({ props, providedInput })

    const aiMetadata = component.aiMetadata
    const declaredOutputFields = component.outputSchema?.fields
        ? mcpUtils.flattenOutputSchemaFields(component.outputSchema.fields)
        : []
    const sampleOutputFields = declaredOutputFields.length === 0 && type === 'trigger' && !isNil(component.sampleData)
        ? mcpUtils.deriveFieldPathsFromSample(component.sampleData)
        : []
    const outputFields = declaredOutputFields.length > 0 ? declaredOutputFields : sampleOutputFields
    const outputFieldsSource = declaredOutputFields.length > 0 ? 'declared' : 'sample'
    const wholeOutput = outputFields.length === 0 && component.outputSchema
        ? mcpUtils.describeWholeOutputSchema(component.outputSchema)
        : null
    const sampleOutput = type === 'trigger' ? compactSample(component.sampleData) : undefined

    const expertNotes = pieceExpertise.getNotes({ pieceName: normalized, actionName: component.name })
    const cardinality = mcpUtils.classifyActionCardinality(component.name)
    const textResult = {
        piece: normalized,
        name: component.name,
        displayName: component.displayName,
        description: component.description,
        requiresAuth,
        props,
    }
    const structured = {
        piece: normalized,
        name: component.name,
        displayName: component.displayName,
        description: component.description,
        requiresAuth,
        cardinality,
        ...spreadIfDefined('expertNotes', expertNotes),
        ...(aiMetadata && { aiMetadata }),
        ...(component.outputSchema && { outputSchema: component.outputSchema }),
        ...(outputFields.length > 0 && { outputFields, outputFieldsSource }),
        ...(wholeOutput && { wholeOutput }),
        ...spreadIfDefined('sampleOutput', sampleOutput),
        props,
        requiredInputs,
        exampleInput,
    }

    const descLine = component.description ? `\nDescription: ${component.description}\n` : ''
    const aiHintLine = aiMetadata?.description ? `AI hint: ${aiMetadata.description}\n` : ''
    const expertLine = isNil(expertNotes) ? '' : `Expert notes: ${expertNotes}\n`
    const cardinalityLine = cardinality === 'other' ? '' : `Returns: ${cardinality === 'enumerate' ? 'a list of items' : 'one item'}\n`
    const idempotentLine = typeof aiMetadata?.idempotent === 'boolean'
        ? `Idempotent: ${aiMetadata.idempotent}\n`
        : ''
    const outputHeader = outputFieldsSource === 'declared'
        ? '📤 Output fields this step produces'
        : '📤 Output fields (from this trigger\'s sample data)'
    const arrayPathHint = outputFields.some(path => path.includes('[]'))
        ? '\nNote: `[]` marks an array — replace it with an index. A path starting with `[]` means the output itself is the array, e.g. {{<stepName>[\'output\'][0].row}}.'
        : ''
    const outputSection = outputFields.length > 0
        ? `\n\n${outputHeader} — reference them directly as {{<stepName>['output'].<path>}}:\n${outputFields.map(p => `- ${p}`).join('\n')}${arrayPathHint}`
        : wholeOutput
            ? `\n\n📤 Output: the entire step output IS the value — ${wholeOutput}. Reference it as {{<stepName>['output']}} (no field path).`
            : ''
    const sampleSection = isNil(sampleOutput) ? '' : `\n\n🧾 Sample payload this trigger emits:\n${sampleOutput}`
    const requiredLine = requiredInputs.provideNow.length > 0 || requiredInputs.needsResolution.length > 0
        ? `\nRequired now: ${requiredInputs.provideNow.join(', ') || '(none)'}.${requiredInputs.needsResolution.length > 0 ? ` Resolve first (ap_resolve_property_chain): ${requiredInputs.needsResolution.join(', ')}.` : ''}`
        : '\nNo required inputs.'
    const exampleSection = `\n\n🧪 Example input (fill the placeholders, then pass to ap_execute_action):\n${JSON.stringify(exampleInput, null, 2)}`
    return {
        content: [{ type: 'text', text: `✅ ${label} schema for "${normalized}/${component.name}":${descLine}${aiHintLine}${expertLine}${cardinalityLine}${idempotentLine}${requiredLine}\n${JSON.stringify(textResult)}${outputSection}${sampleSection}${exampleSection}` }],
        structuredContent: structured,
    }
}

function compactSample(sampleData: unknown): string | undefined {
    if (isNil(sampleData)) {
        return undefined
    }
    const json = JSON.stringify(sampleData)
    return isNil(json) || json.length <= 2 ? undefined : mcpUtils.truncate(json, MAX_SAMPLE_CHARS)
}

function resultText(result: ComponentDescription): string {
    return toolResultView.textOf(result) ?? ''
}

export const apGetPiecePropsTool = (mcp: ProjectScopedMcpServer, log: FastifyBaseLogger): McpToolDefinition => {
    return {
        title: 'ap_get_piece_props',
        description: 'Get the input schema of one or several piece actions/triggers (pass several as items in ONE call), with AI guidance, output field paths (reference as {{step[\'output\'].path}}), a sample payload for triggers. Pass auth to resolve dynamic dropdowns and dynamic sub-fields.',
        inputSchema: getPiecePropsInput.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
        execute: async (args) => {
            try {
                const parsed = getPiecePropsInput.parse(args)
                const platformId = await mcpUtils.resolvePlatformId({ mcp, log })
                const requests = !isNil(parsed.items) && parsed.items.length > 0 ? parsed.items : [parsed]
                const connectionLookup = await loadConnectionPieces({ mcp, auths: requests.map((request) => request.auth), platformId, log })
                const pieces = await loadPieces({ mcp, pieceNames: requests.map((request) => request.pieceName), platformId, log })
                if (!isNil(parsed.items) && parsed.items.length > 0) {
                    const results = await Promise.all(parsed.items.map((item) => describeComponent({ mcp, request: item, platformId, connectionLookup, pieces, log })))
                    return {
                        content: [{ type: 'text', text: results.map(resultText).join('\n\n---\n\n') }],
                        structuredContent: { results: results.map((result) => result.structuredContent ?? { error: resultText(result) }) },
                    }
                }
                const single = componentRequest.safeParse(parsed)
                if (!single.success) {
                    return { content: [{ type: 'text', text: '❌ Pass pieceName, actionOrTriggerName and type for one action, or a list of them as items.' }] }
                }
                return await describeComponent({ mcp, request: single.data, platformId, connectionLookup, pieces, log })
            }
            catch (err) {
                return mcpUtils.mcpToolError('Failed to get piece props', err)
            }
        },
    }
}

async function resolvePropertyOptions({ props, componentProps, pieceName, pieceVersion, actionOrTriggerName, auth, flowId, providedInput, projectId, platformId, log }: ResolvePropertyOptionsParams): Promise<void> {
    const resolvableProps = mcpUtils.findResolvableProps({ props, componentProps, auth, providedInput })
    if (resolvableProps.length === 0) {
        return
    }

    const flow = flowId ? await flowService(log).getOnePopulated({ id: flowId, projectId }) : null

    const [piecePackage, sampleData] = await Promise.all([
        getPiecePackageWithoutArchive(log, platformId, { pieceName, pieceVersion }),
        flow
            ? sampleDataService(log).getSampleDataForFlow({
                projectId,
                flowVersion: flow.version,
                type: SampleDataFileType.OUTPUT,
                referencedBy: providedInput,
            })
            : Promise.resolve({} as Record<string, unknown>),
    ])
    const flowVersion: FlowVersion | undefined = flow?.version

    // Resolve the full dependent chain in one pass (base → table → fields), seeding each result so
    // dependent dropdowns unlock — instead of one round-trip per field. The engine call is the
    // injected resolveOne; the loop itself lives in mcpUtils (unit-tested without the engine).
    const resolveOne = async ({ prop, input }: { prop: { name: string }, input: Record<string, unknown> }): Promise<PropertyResolutionResult> => {
        const engineInput: Record<string, unknown> = { ...input, ...(auth ? { auth: `{{connections['${auth}']}}` } : {}) }
        const { data: result, error } = await tryCatch(() => withTimeout({
            promise: userInteractionWatcher.submitAndWaitForResponse<EngineResponse<{
                options: Array<{ label: string, value: unknown }> | PiecePropertyMap
                disabled?: boolean
            }>>({
                jobType: WorkerJobType.EXECUTE_PROPERTY,
                platformId,
                projectId,
                flowVersion,
                propertyName: prop.name,
                actionOrTriggerName,
                input: engineInput,
                sampleData,
                searchValue: undefined,
                piece: piecePackage,
            }, log),
            ms: PROPERTY_TIMEOUT_MS,
        }))
        if (error || result.status !== EngineResponseStatus.OK || isNil(result.response?.options)) {
            return { status: 'failed', message: error instanceof Error ? error.message : 'Could not resolve options' }
        }
        const { options } = result.response
        if (isObject(options) && !Array.isArray(options)) {
            return { status: 'dynamic', props: options }
        }
        return { status: 'options', options: options.map((o) => ({ label: o.label, value: o.value })) }
    }

    await mcpUtils.resolveTransitively({ props, componentProps, auth, providedInput, resolveOne })
}

async function loadPieces({ mcp, pieceNames, platformId, log }: {
    mcp: ProjectScopedMcpServer
    pieceNames: Array<string | undefined>
    platformId: string
    log: FastifyBaseLogger
}): Promise<LoadedPieces> {
    const names = unique(pieceNames.map(mcpUtils.normalizePieceName).filter((name): name is string => !isNil(name)))
    const service = pieceMetadataService(log)
    const visibility = await service.getVisibility({ platformId, projectId: mcpUtils.isProjectScoped(mcp) ? mcp.projectId : undefined })
    return new Map(await Promise.all(names.map(async (name): Promise<[string, PieceMetadataModel | undefined]> => [name, await service.get({ name, platformId, visibility })])))
}

async function loadConnectionPieces({ mcp, auths, platformId, log }: {
    mcp: ProjectScopedMcpServer
    auths: Array<string | undefined>
    platformId: string
    log: FastifyBaseLogger
}): Promise<ConnectionPiecesLookup> {
    const externalIds = unique(auths.filter((auth): auth is string => !isNil(auth) && auth.length > 0))
    if (!mcpUtils.isProjectScoped(mcp) || externalIds.length === 0) {
        return { pieces: null, failed: false }
    }
    const { data: connections, error } = await tryCatch(() => appConnectionService(log).list({
        projectId: mcp.projectId,
        platformId,
        pieceNames: undefined,
        cursorRequest: null,
        scope: undefined,
        displayName: undefined,
        status: undefined,
        limit: CONNECTION_LOOKUP_LIMIT,
        externalIds,
    }))
    if (error) {
        log.warn({ project: { id: mcp.projectId }, error }, '[apGetPiecePropsTool] connection ownership lookup failed')
        return { pieces: null, failed: true }
    }
    return {
        pieces: new Map(externalIds.map((externalId): [string, string[]] => [
            externalId,
            connections.data.filter((connection) => connection.externalId === externalId).map((connection) => connection.pieceName),
        ])),
        failed: false,
    }
}

function validateAuthOwnership({ auth, pieceName, connectionLookup }: {
    auth: string
    pieceName: string
    connectionLookup: ConnectionPiecesLookup
}): { content: [{ type: 'text', text: string }] } | null {
    if (connectionLookup.failed) {
        return {
            content: [{
                type: 'text',
                text: `⚠️ Could not verify that connection "${auth}" belongs to piece "${pieceName}": the connection lookup failed, so ownership is unknown. Nothing was resolved with this connection; retry when the connection service is available.`,
            }],
        }
    }
    if (isNil(connectionLookup.pieces) || connectionLookup.pieces.get(auth)?.includes(pieceName)) {
        return null
    }
    return {
        content: [{
            type: 'text',
            text: `⚠️ Connection "${auth}" does not belong to piece "${pieceName}". Use ap_list_connections to find the correct connection for this piece.`,
        }],
    }
}

const { withTimeout } = mcpUtils

const MAX_BATCH_ITEMS = 10

const componentRequest = z.object({
    pieceName: z.string().describe('The piece name (e.g. "@activepieces/piece-slack"). Use ap_research_pieces to get valid values.'),
    actionOrTriggerName: z.string().describe('The action or trigger name (e.g. "send_channel_message"). Use ap_research_pieces with pieceNames to get valid values.'),
    type: z.enum(['action', 'trigger']).describe('Whether to look up an action or a trigger.'),
    auth: z.string().optional().describe('Connection externalId from ap_list_connections. When provided, dynamic dropdowns and dynamic property sub-fields are resolved via your account.'),
    flowId: z.string().optional().describe('Flow ID for resolving dependent dropdowns that need step context. Optional — most dropdowns work without it.'),
    input: z.record(z.string(), z.unknown()).optional().describe('Known input values to resolve dependent dynamic properties.'),
})

const getPiecePropsInput = componentRequest.partial().extend({
    items: z.array(componentRequest).min(1).max(MAX_BATCH_ITEMS).optional().describe(`Several actions/triggers to describe in one call (up to ${MAX_BATCH_ITEMS}), e.g. the trigger and every action of a flow you are about to build. Use this instead of one call per action; each item takes the same fields as a single lookup.`),
})

const PROPERTY_TIMEOUT_MS = 30_000

const MAX_SAMPLE_CHARS = 1500

const CONNECTION_LOOKUP_LIMIT = 100

type ResolvePropertyOptionsParams = {
    props: PropSummary[]
    componentProps: PiecePropertyMap
    pieceName: string
    pieceVersion: string
    actionOrTriggerName: string
    auth: string | undefined
    flowId: string | undefined
    providedInput: Record<string, unknown>
    projectId: string
    platformId: string
    log: FastifyBaseLogger
}

type ComponentRequest = z.infer<typeof componentRequest>

type ConnectionPieces = Map<string, string[]>

/**
 * Three-valued ownership lookup result: `pieces` is null when there is nothing to
 * check (platform-scoped server, or no auth argument), and `failed` keeps a failed
 * query distinct from that case so ownership is never treated as not required.
 */
type ConnectionPiecesLookup = {
    pieces: ConnectionPieces | null
    failed: boolean
}

type LoadedPieces = Map<string, PieceMetadataModel | undefined>

type ComponentDescription = {
    content: Array<{ type: 'text', text: string }>
    structuredContent?: Record<string, unknown>
}
