import { isNil, LocalesEnum, spreadIfDefined } from '@activepieces/core-utils'
import { largeResultUtils } from '@activepieces/server-utils'
import { McpToolDefinition, PieceAudienceFilter, PieceCategory, ProjectScopedMcpServer, SuggestionType } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { pieceMetadataService } from '../../pieces/metadata/piece-metadata-service'
import { ActionCardinality, mcpUtils } from './mcp-utils'

const BULK_LOOKUP_CAP = 20
const SEARCH_RESULT_BUDGET_BYTES = 32 * 1024

const researchPiecesSchema = z.object({
    pieceNames: z.array(z.string()).optional().describe('Exact piece names to look up (e.g. ["gmail", "slack", "@activepieces/piece-google-sheets"]). Always returns actions and triggers for each piece.'),
    categories: z.array(z.enum(Object.values(PieceCategory) as [string, ...string[]])).optional(),
    searchQuery: z.string().optional(),
    suggestionType: z.enum(Object.values(SuggestionType) as [string, ...string[]]).optional(),
    locale: z.enum(Object.values(LocalesEnum) as [string, ...string[]]).optional(),
    includeActions: z.boolean().optional(),
    includeTriggers: z.boolean().optional(),
    forIntent: z.string().optional(),
})

export const apResearchPiecesTool = (mcp: ProjectScopedMcpServer, log: FastifyBaseLogger): McpToolDefinition => {
    return {
        title: 'ap_research_pieces',
        description: 'Research available pieces. Use pieceNames for bulk exact lookup (always returns actions and triggers, each with an AI guidance hint). Use searchQuery for fuzzy discovery. Pass forIntent with what you are trying to do to get recommendedActions ranked by AI guidance, so you pick the right action in one shot.',
        inputSchema: {
            pieceNames: researchPiecesSchema.shape.pieceNames,
            categories: researchPiecesSchema.shape.categories,
            searchQuery: researchPiecesSchema.shape.searchQuery,
            suggestionType: researchPiecesSchema.shape.suggestionType,
            locale: researchPiecesSchema.shape.locale,
            includeActions: z.boolean().optional().describe('When true, include action names and descriptions for each piece (only applies to searchQuery mode)'),
            includeTriggers: z.boolean().optional().describe('When true, include trigger names and descriptions for each piece (only applies to searchQuery mode)'),
            forIntent: z.string().optional().describe('What you are trying to do (e.g. "list all my open deals"). When set, each piece also returns recommendedActions — the actions whose AI guidance best matches your intent — so you can pick the right action in one shot. Every action and trigger is still listed, but only the ones matching your intent carry their full description.'),
        },
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
        execute: async (args) => {
            try {
                const params = researchPiecesSchema.parse(args ?? {})
                const platformId = await mcpUtils.resolvePlatformId({ mcp, log })
                const projectId = mcpUtils.isProjectScoped(mcp) ? mcp.projectId : undefined

                if (params.pieceNames && params.pieceNames.length > 0) {
                    return await bulkLookup({
                        pieceNames: params.pieceNames,
                        forIntent: params.forIntent,
                        projectId,
                        platformId,
                        log,
                    })
                }

                return await searchPieces({
                    params,
                    projectId,
                    platformId,
                    log,
                })
            }
            catch (err) {
                return mcpUtils.mcpToolError('Failed to research pieces', err)
            }
        },
    }
}

function summarizeComponent(c: { name: string, displayName: string, description: string, requireAuth: boolean, audience?: string, aiMetadata?: { description?: string, idempotent?: boolean } }): ComponentSummary {
    return {
        name: c.name,
        displayName: c.displayName,
        description: c.description,
        requiresAuth: c.requireAuth,
        // Tells the model, at selection time, whether an action returns ONE record or MANY — the
        // signal it lacks today (it grabs find_record when it meant to enumerate, then thrashes).
        cardinality: mcpUtils.classifyActionCardinality(c.name),
        ...(c.aiMetadata?.description && { aiDescription: c.aiMetadata.description }),
        ...(c.audience === AI_AUDIENCE && { audience: AI_AUDIENCE }),
    }
}

function detailOnlyFor({ components, recommended, trim }: { components: ComponentSummary[], recommended: string[] | undefined, trim: ComponentTrim }): Partial<ComponentSummary>[] {
    return components.map((component) => isNil(recommended) || recommended.includes(component.name) ? trim(component) : nameOnly(component))
}

async function bulkLookup({ pieceNames, forIntent, projectId, platformId, log }: {
    pieceNames: string[]
    forIntent: string | undefined
    projectId: string | undefined
    platformId: string
    log: FastifyBaseLogger
}): Promise<PieceSearchResult> {
    const capped = pieceNames.slice(0, BULK_LOOKUP_CAP)
    const svc = pieceMetadataService(log)
    const results = await Promise.all(capped.map(async (rawName): Promise<BulkLookupEntry> => {
        const normalized = mcpUtils.normalizePieceName(rawName)
        if (isNil(normalized)) {
            return { name: rawName, found: false }
        }
        const piece = await svc.get({ name: normalized, projectId, platformId })
        if (isNil(piece)) {
            return { name: normalized, found: false }
        }
        const actions = Object.values(piece.actions).map(summarizeComponent)
        const triggers = Object.values(piece.triggers).map(summarizeComponent)
        return {
            name: piece.name,
            found: true,
            displayName: piece.displayName,
            description: piece.description,
            actions,
            triggers,
            recommendedActions: isNil(forIntent) ? undefined : mcpUtils.rankActionsByIntent({ actions, forIntent }),
            recommendedTriggers: isNil(forIntent) ? undefined : mcpUtils.rankActionsByIntent({ actions: triggers, forIntent }),
        }
    }))

    const found = results.filter((r): r is FoundPiece => r.found)
    const missing = results.filter((r) => !r.found).map((r) => r.name)
    const hints = [
        ...(missing.length > 0 ? [`⚠️ Not found: ${missing.join(', ')}`] : []),
        ...(pieceNames.length > BULK_LOOKUP_CAP ? [`⚠️ Only the first ${BULK_LOOKUP_CAP} pieces were looked up (${pieceNames.length} requested)`] : []),
    ]
    return fitBulkLookup({ found, missing, hints, forIntent })
}

export function fitBulkLookup({ found, missing, hints, forIntent }: { found: FoundPiece[], missing: string[], hints: string[], forIntent: string | undefined }): PieceSearchResult {
    const trimHint = isNil(forIntent)
        ? '⚠️ Trimmed to fit: pass forIntent with what you are trying to do to get full details on the actions that match it.'
        : '⚠️ Trimmed to fit: look up fewer pieces at once for full details.'
    for (const [rung, trim] of DETAIL_LADDER.entries()) {
        const result = bulkResult({ pieces: found.map((piece) => shapeFoundPiece({ piece, trim })), missing, hints: rung === 0 ? hints : [...hints, trimHint] })
        if (fitsBudget(result)) {
            return result
        }
    }
    return bulkResult({
        pieces: found.map(({ name, displayName, actions, triggers, recommendedActions, recommendedTriggers }) => ({ name, displayName, actionCount: actions.length, triggerCount: triggers.length, recommendedActions, recommendedTriggers })),
        missing,
        hints: [...hints, isNil(forIntent)
            ? '⚠️ Too many actions to list for these pieces together: call again with the same pieceNames and forIntent to get the actions that match it.'
            : '⚠️ Too many actions to list for these pieces together: recommendedActions and recommendedTriggers are the ones matching your intent.'],
    })
}

function shapeFoundPiece({ piece, trim }: { piece: FoundPiece, trim: ComponentTrim }): Record<string, unknown> {
    const { actions, triggers, recommendedActions, recommendedTriggers, ...rest } = piece
    return {
        ...rest,
        actions: detailOnlyFor({ components: actions, recommended: recommendedActions, trim }),
        triggers: detailOnlyFor({ components: triggers, recommended: recommendedTriggers, trim }),
        ...(!isNil(recommendedActions) && recommendedActions.length > 0 && { recommendedActions }),
    }
}

function bulkResult({ pieces, missing, hints }: { pieces: Record<string, unknown>[], missing: string[], hints: string[] }): PieceSearchResult {
    const hintText = hints.length > 0 ? `\n\n${hints.join('\n')}` : ''
    return {
        content: [{ type: 'text', text: `✅ Researched ${pieces.length} piece(s)${hintText}:\n${JSON.stringify(pieces)}` }],
        structuredContent: { pieces, missing, count: pieces.length },
    }
}

async function searchPieces({ params, projectId, platformId, log }: {
    params: z.infer<typeof researchPiecesSchema>
    projectId: string | undefined
    platformId: string
    log: FastifyBaseLogger
}): Promise<{ content: [{ type: 'text', text: string }], structuredContent: Record<string, unknown> }> {
    const svc = pieceMetadataService(log)
    const pieces = await svc.list({
        projectId,
        platformId,
        includeHidden: false,
        categories: params.categories as PieceCategory[] | undefined,
        searchQuery: params.searchQuery,
        suggestionType: params.suggestionType as SuggestionType | undefined,
        locale: params.locale as LocalesEnum | undefined,
        audience: PieceAudienceFilter.ALL,
    })

    if (pieces.length === 0) {
        return emptySearchResult(params.searchQuery)
    }

    if (!params.includeActions && !params.includeTriggers) {
        const totalCount = pieces.length
        const LIST_CAP = 50
        const capped = pieces.slice(0, LIST_CAP).map((p) => ({
            name: p.name,
            displayName: p.displayName,
            description: p.description,
            actions: p.actions,
            triggers: p.triggers,
        }))
        const hint = totalCount > LIST_CAP ? ` (showing ${LIST_CAP} of ${totalCount} — use searchQuery to narrow results)` : ''
        return {
            content: [{ type: 'text', text: `✅ Found pieces${hint}:\n${JSON.stringify(capped)}` }],
            structuredContent: {
                pieces: capped.map((p) => ({ name: p.name, displayName: p.displayName, description: p.description })),
                count: capped.length,
                totalCount,
            },
        }
    }

    const totalCount = pieces.length
    const ENRICHED_CAP = 10
    const piecesToEnrich = pieces.slice(0, ENRICHED_CAP)
    const enrichedPieces = await Promise.all(piecesToEnrich.map(async (piece) => {
        const enriched: EnrichedPiece = {
            name: piece.name,
            displayName: piece.displayName,
            description: piece.description,
        }
        const fullPiece = await svc.get({
            name: piece.name,
            version: piece.version,
            projectId,
            platformId,
        })
        if (fullPiece) {
            if (params.includeActions) {
                enriched.actions = Object.values(fullPiece.actions).map(summarizeComponent)
            }
            if (params.includeTriggers) {
                enriched.triggers = Object.values(fullPiece.triggers).map(summarizeComponent)
            }
        }
        return enriched
    }))

    const overflowHint = totalCount > ENRICHED_CAP
        ? ` (showing top ${ENRICHED_CAP} of ${totalCount} results — use a more specific searchQuery to narrow results)`
        : ''
    return fitEnrichedResponse({ pieces: enrichedPieces, overflowHint, totalCount })
}

const DETAIL_LADDER: ComponentTrim[] = [
    (component) => component,
    ({ aiDescription: _aiDescription, ...rest }) => rest,
    nameOnly,
]

export function fitEnrichedResponse({ pieces, overflowHint, totalCount }: {
    pieces: EnrichedPiece[]
    overflowHint: string
    totalCount: number
}): PieceSearchResult {
    for (const [rung, trim] of DETAIL_LADDER.entries()) {
        const result = pieceSearchResult({ pieces: pieces.map((piece) => trimComponents(piece, trim)), overflowHint, totalCount, trimmed: rung > 0 })
        if (fitsBudget(result)) {
            return result
        }
    }
    const withoutComponents = pieces.map(({ actions: _actions, triggers: _triggers, ...piece }) => piece)
    const result = pieceSearchResult({ pieces: withoutComponents, overflowHint, totalCount, trimmed: true })
    return fitsBudget(result)
        ? result
        : pieceSearchResult({ pieces: [], overflowHint: ` (${totalCount} pieces matched, too many to name here — narrow the searchQuery)`, totalCount, trimmed: true })
}

function trimComponents(piece: EnrichedPiece, trim: (component: ComponentSummary) => Partial<ComponentSummary>): TrimmedPiece {
    return {
        ...piece,
        ...(isNil(piece.actions) ? {} : { actions: piece.actions.map(trim) }),
        ...(isNil(piece.triggers) ? {} : { triggers: piece.triggers.map(trim) }),
    }
}

function pieceSearchResult({ pieces, overflowHint, totalCount, trimmed }: {
    pieces: TrimmedPiece[]
    overflowHint: string
    totalCount: number
    trimmed: boolean
}): PieceSearchResult {
    const trimHint = trimmed ? ' Look a piece up by name with pieceNames for its full action list.' : ''
    return {
        content: [{ type: 'text', text: `✅ Found pieces${overflowHint}:\n${JSON.stringify(pieces)}${trimHint}` }],
        structuredContent: { pieces, count: pieces.length, totalCount, trimmed },
    }
}

function fitsBudget(result: PieceSearchResult): boolean {
    return (largeResultUtils.modelVisibleBytes(result) ?? 0) <= SEARCH_RESULT_BUDGET_BYTES
}

function emptySearchResult(searchQuery: string | undefined): { content: [{ type: 'text', text: string }], structuredContent: Record<string, unknown> } {
    const query = searchQuery ?? ''
    const suggestion = query.trim().length > 0
        ? `No pieces matched "${query}". Try a shorter, single-word app name, or look the app up directly with pieceNames (e.g. pieceNames:["${query.trim().split(/\s+/)[0].toLowerCase()}"]). If it still isn't found, the app likely has no dedicated piece — reach it over the web with an HTTP request instead.`
        : 'No pieces matched. Provide a searchQuery (a single-word app name works best) or use pieceNames for an exact lookup.'
    return {
        content: [{ type: 'text', text: `⚠️ ${suggestion}` }],
        structuredContent: { pieces: [], count: 0, totalCount: 0 },
    }
}

type ComponentSummary = {
    name: string
    displayName: string
    description: string
    requiresAuth: boolean
    cardinality: ActionCardinality
    aiDescription?: string
    audience?: typeof AI_AUDIENCE
}

type ComponentTrim = (component: ComponentSummary) => Partial<ComponentSummary>

function nameOnly({ name, displayName, audience }: ComponentSummary): Partial<ComponentSummary> {
    return { name, displayName, ...spreadIfDefined('audience', audience) }
}

const AI_AUDIENCE = 'ai'

export type FoundPiece = {
    name: string
    found: true
    displayName: string
    description: string
    actions: ComponentSummary[]
    triggers: ComponentSummary[]
    recommendedActions: string[] | undefined
    recommendedTriggers: string[] | undefined
}

type BulkLookupEntry = FoundPiece | { name: string, found: false }

type PieceSearchResult = { content: [{ type: 'text', text: string }], structuredContent: Record<string, unknown> }

type TrimmedPiece = Omit<EnrichedPiece, 'actions' | 'triggers'> & {
    actions?: Partial<ComponentSummary>[]
    triggers?: Partial<ComponentSummary>[]
}

type EnrichedPiece = {
    name: string
    displayName: string
    description: string
    actions?: ComponentSummary[]
    triggers?: ComponentSummary[]
}
