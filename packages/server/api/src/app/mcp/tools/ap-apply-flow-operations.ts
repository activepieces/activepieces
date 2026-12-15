import { isNil, Permission, PlatformId, tryCatch } from '@activepieces/core-utils'
import { toolResultView } from '@activepieces/server-utils'
import { agentToolClassification, FileType, FlowActionType, FlowOperationType, flowStructureUtil, FlowTrigger, FlowTriggerType, FlowVersion, McpToolContext, McpToolDefinition, PopulatedFlow, SampleDataSettings } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { z } from 'zod'
import { fileService } from '../../file/file.service'
import { flowService } from '../../flows/flow/flow.service'
import { flowVersionValidationUtil } from '../../flows/flow-version/flow-version-validator-util'
import { flowVersionRepo } from '../../flows/flow-version/flow-version.service'
import { projectService } from '../../project/project-service'
import { apAddBranchTool } from './ap-add-branch'
import { apAddStepTool } from './ap-add-step'
import { apDeleteBranchTool } from './ap-delete-branch'
import { apDeleteStepTool } from './ap-delete-step'
import { apUpdateBranchTool } from './ap-update-branch'
import { apUpdateStepTool } from './ap-update-step'
import { apUpdateTriggerTool } from './ap-update-trigger'
import { buildFlowReview } from './build-flow-review'
import { flowValidation } from './flow-validation'
import { mcpUtils } from './mcp-utils'

export const apApplyFlowOperationsTool = ({ mcp, userId }: McpToolContext, log: FastifyBaseLogger): McpToolDefinition => {
    const toolsByType: Record<OperationType, McpToolDefinition> = {
        add_step: apAddStepTool({ mcp, userId }, log),
        update_step: apUpdateStepTool({ mcp, userId }, log),
        delete_step: apDeleteStepTool({ mcp, userId }, log),
        update_trigger: apUpdateTriggerTool({ mcp, userId }, log),
        add_branch: apAddBranchTool({ mcp, userId }, log),
        update_branch: apUpdateBranchTool({ mcp, userId }, log),
        delete_branch: apDeleteBranchTool({ mcp, userId }, log),
    }
    return {
        title: 'ap_apply_flow_operations',
        permission: Permission.WRITE_FLOW,
        description: 'Edit an existing flow with several operations in one call. They run in order and all-or-nothing: if one fails, the flow is restored and the failing operation is reported. Each operation is {type, ...the input of the tool ap_<type> without flowId}; add_step infers its stepType from pieceName/sourceCode/loopItems, and delete_branch can name the branch with branchName instead of routerStepName + branchIndex. Returns each operation\'s result and the problems left, by step. Example: {"flowId":"abc","operations":[{"type":"update_step","stepName":"step_1","input":{"subject":"Hi"}},{"type":"delete_step","stepName":"step_2"}]}',
        inputSchema: applyFlowOperationsInput.shape,
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false },
        execute: async (args) => {
            const parsed = applyFlowOperationsInput.safeParse(args)
            if (!parsed.success) {
                const message = parsed.error.issues.map(e => `${e.path.join('.')}: ${e.message}`).join('; ')
                return { content: [{ type: 'text', text: `❌ Invalid input: ${message}` }], isError: true }
            }
            const { flowId, operations } = parsed.data
            const [flow, project] = await Promise.all([
                flowService(log).getOnePopulated({ id: flowId, projectId: mcp.projectId }),
                projectService(log).getOneOrThrow(mcp.projectId),
            ])
            if (isNil(flow)) {
                return { content: [{ type: 'text', text: '❌ Flow not found' }], isError: true }
            }

            const publishedWarning = mcpUtils.publishedFlowWarning(flow.publishedVersionId)
            const loadVersion = async (): Promise<FlowVersion> => (await flowService(log).getOnePopulatedOrThrow({ id: flowId, projectId: mcp.projectId })).version
            const loadTrigger = async (): Promise<FlowTrigger> => (await loadVersion()).trigger
            const readMarker = async (): Promise<string | null> => (await tryCatch(async () => draftMarker(await loadVersion()))).data
            const { applied, failure, stoppedAt, marker, draftUnreadable } = await applyInOrder({ flowId, operations, toolsByType, disabledTools: mcp.disabledTools ?? [], loadTrigger, readMarker, initialMarker: draftMarker(flow.version), publishedWarning })

            if (!isNil(stoppedAt)) {
                const reason = draftUnreadable ? 'the flow could not be read back to check for someone else\'s edit.' : 'someone else saved this flow while the operations ran.'
                return foreignWriteResult({ headline: `⚠️ Stopped before operation ${stoppedAt + 1}: ${reason}`, applied, draftUnreadable, structured: { stoppedAt } })
            }

            if (!isNil(failure)) {
                const failedLine = `❌ Operation ${failure.index + 1} (${failure.type}) failed: ${failure.reason}`
                const needsRollback = applied.length > 0 || failure.ran
                const current = needsRollback ? await readMarker() : marker
                if (isNil(current) || isNil(marker)) {
                    const mayHaveSaved = failure.ran ? ` Operation ${failure.index + 1} may have saved part of its edit.` : ''
                    return foreignWriteResult({ headline: `${failedLine}\n⚠️ The flow could not be read back to check for someone else's edit.${mayHaveSaved}`, applied, draftUnreadable: true, structured: { failedOperation: failure } })
                }
                if (current !== marker) {
                    return foreignWriteResult({ headline: `${failedLine}\n⚠️ Someone else saved this flow while the operations ran.`, applied, draftUnreadable: false, structured: { failedOperation: failure } })
                }
                const rollback = needsRollback
                    ? await tryCatch(() => restoreDraft({ flow, projectId: mcp.projectId, platformId: project.platformId, userId, log }))
                    : { data: { triggerSampleDataLost: false }, error: null }
                const rollbackError = rollback.error
                const deletedTestData = applied.some((operation) => operation.type === 'delete_step' || operation.type === 'delete_branch')
                    ? ' Saved test data of the deleted steps could not be restored, so test them again.'
                    : ''
                const triggerTestData = rollback.data?.triggerSampleDataLost === true ? ' Saved test data of the trigger could not be restored, so test the trigger again.' : ''
                const outcome = isNil(rollbackError)
                    ? `Nothing was changed: the flow is as it was before this call (${applied.length} earlier operation(s) undone).${deletedTestData}${triggerTestData} Fix operation ${failure.index + 1} and resend all operations.`
                    : `⚠️ Rollback failed (${rollbackError.message}). Operations 1-${applied.length} are still applied; check with ap_flow_structure.`
                return {
                    content: [{ type: 'text', text: `${failedLine}\n${outcome}` }],
                    structuredContent: { failedOperation: failure, rolledBack: isNil(rollbackError) },
                    isError: true,
                }
            }

            const { data: review, error: reviewError } = await tryCatch(async () => {
                const { version } = await flowService(log).getOnePopulatedOrThrow({ id: flowId, projectId: mcp.projectId })
                const problems = await remainingProblems({ trigger: version.trigger, platformId: project.platformId, log })
                const structured = Object.entries(problems).flatMap(([step, reasons]) => reasons.map((reason) => buildFlowReview.reasonToProblem({ stepName: step, reason })))
                const setupTexts = await buildFlowReview.stepSetupTexts({ trigger: version.trigger, problems: structured, platformId: project.platformId, log })
                return { problems, displayName: version.displayName, flowSteps: buildFlowReview.flowStepStates({ trigger: version.trigger, problems: structured, setupTexts }) }
            })
            if (!isNil(reviewError)) {
                log.warn({ error: { name: reviewError.name, message: reviewError.message }, flow: { id: flowId }, project: { id: mcp.projectId } }, '[apApplyFlowOperationsTool] operations applied but the flow could not be read back')
            }
            return appliedResult({ applied, flowId, publishedWarning, review })
        },
    }
}

async function applyInOrder({ flowId, operations, toolsByType, disabledTools, loadTrigger, readMarker, initialMarker, publishedWarning }: {
    flowId: string
    operations: Operation[]
    toolsByType: Record<OperationType, McpToolDefinition>
    disabledTools: string[]
    loadTrigger: () => Promise<FlowTrigger>
    readMarker: () => Promise<string | null>
    initialMarker: string
    publishedWarning: string
}): Promise<BatchOutcome> {
    const applied: AppliedOperation[] = []
    let marker: string | null = initialMarker
    for (const [index, { type, ...fields }] of operations.entries()) {
        const toolName = `ap_${type}`
        if (disabledTools.includes(toolName)) {
            return { applied, failure: { index, type, reason: `${toolName} is disabled on this MCP server.`, ran: false }, stoppedAt: null, marker, draftUnreadable: false }
        }
        const current = await readMarker()
        if (current !== marker || isNil(current)) {
            return { applied, failure: null, stoppedAt: index, marker, draftUnreadable: isNil(current) || isNil(marker) }
        }
        const { data, error } = await tryCatch(async () => {
            const targeted = type === 'delete_branch' || type === 'update_branch' ? await withBranchTarget({ type, fields, loadTrigger }) : fields
            return toolsByType[type].execute({ ...targeted, flowId })
        })
        const result = isNil(error) && !isNil(data) ? data : mcpUtils.mcpToolError('Invalid operation', error)
        marker = await readMarker()
        const text = toolResultView.textOf(result) ?? ''
        if (result.isError === true || agentToolClassification.hasFailureTextPrefix(text)) {
            return { applied, failure: { index, type, reason: text.replace(/^❌\s*/, ''), ran: true }, stoppedAt: null, marker, draftUnreadable: false }
        }
        applied.push({ index, type, result: text.replace(publishedWarning, '').trim() })
    }
    return { applied, failure: null, stoppedAt: null, marker, draftUnreadable: false }
}

function appliedResult({ applied, flowId, publishedWarning, review }: {
    applied: AppliedOperation[]
    flowId: string
    publishedWarning: string
    review: { problems: Record<string, string[]>, displayName: string, flowSteps: unknown } | null
}): { content: Array<{ type: 'text', text: string }>, structuredContent: Record<string, unknown> } {
    const appliedLines = [`✅ Applied ${applied.length} operation(s):`, ...applied.map(a => `${a.index + 1}. ${a.type}: ${a.result}`)]
    if (isNil(review)) {
        return {
            content: [{ type: 'text', text: `${appliedLines.join('\n')}\n⚠️ All operations are saved, but the flow could not be read back to list remaining problems. Do not resend them; call ap_validate_flow.${publishedWarning}` }],
            structuredContent: { applied, flowId },
        }
    }
    const problemLines = Object.entries(review.problems).map(([stepName, reasons]) => `- ${stepName}: ${reasons.join('; ')}`)
    const lines = [
        ...appliedLines,
        problemLines.length === 0 ? 'No remaining problems; no need to call ap_validate_flow.' : 'Remaining problems (fix them all in one more ap_apply_flow_operations call):',
        ...problemLines,
    ]
    return {
        content: [{ type: 'text', text: `${lines.join('\n')}${publishedWarning}` }],
        structuredContent: { applied, ...review, flowId },
    }
}

function draftMarker(version: FlowVersion): string {
    return `${version.id}:${version.updated}`
}

function foreignWriteResult({ headline, applied, draftUnreadable, structured }: {
    headline: string
    applied: AppliedOperation[]
    draftUnreadable: boolean
    structured: Record<string, unknown>
}): { content: Array<{ type: 'text', text: string }>, structuredContent: Record<string, unknown>, isError: true } {
    const stillApplied = applied.length === 0 ? 'No operation of this call was applied.' : `Operations ${applied.map((operation) => operation.index + 1).join(', ')} stay applied.`
    const skipped = draftUnreadable ? 'Rollback was skipped so it cannot overwrite an edit that could not be checked.' : 'Rollback was skipped to keep their edit.'
    return {
        content: [{ type: 'text', text: `${headline}\n${stillApplied} ${skipped} Check the flow with ap_flow_structure, then send only the operations still needed.` }],
        structuredContent: { ...structured, applied, rolledBack: false, rollbackSkipped: true },
        isError: true,
    }
}

async function restoreDraft({ flow, projectId, platformId, userId, log }: {
    flow: PopulatedFlow
    projectId: string
    platformId: PlatformId
    userId: string | undefined
    log: FastifyBaseLogger
}): Promise<{ triggerSampleDataLost: boolean }> {
    const { version } = flow
    const restored = await flowService(log).update({
        id: flow.id,
        projectId,
        platformId,
        userId: userId ?? null,
        operation: {
            type: FlowOperationType.IMPORT_FLOW,
            request: {
                displayName: version.displayName,
                trigger: version.trigger,
                schemaVersion: version.schemaVersion ?? null,
                notes: version.notes ?? null,
            },
        },
    })
    if (!isNil(version.notes) && version.notes.length > 0) {
        await flowVersionRepo().update({ id: restored.version.id, flowId: flow.id }, { notes: version.notes })
    }
    if (version.trigger.type !== FlowTriggerType.PIECE || isNil(version.trigger.settings.sampleData)) {
        return { triggerSampleDataLost: false }
    }
    const { sampleDataSettings, lost } = await survivingSampleData({ sampleData: version.trigger.settings.sampleData, projectId, log })
    await flowService(log).update({
        id: flow.id,
        projectId,
        platformId,
        userId: userId ?? null,
        operation: {
            type: FlowOperationType.UPDATE_SAMPLE_DATA_INFO,
            request: { stepName: version.trigger.name, sampleDataSettings },
        },
    })
    return { triggerSampleDataLost: lost }
}

async function survivingSampleData({ sampleData, projectId, log }: {
    sampleData: SampleDataSettings
    projectId: string
    log: FastifyBaseLogger
}): Promise<{ sampleDataSettings: SampleDataSettings, lost: boolean }> {
    const [outputExists, inputExists] = await Promise.all([
        sampleFileExists({ fileId: sampleData.sampleDataFileId, type: FileType.SAMPLE_DATA, projectId, log }),
        sampleFileExists({ fileId: sampleData.sampleDataInputFileId, type: FileType.SAMPLE_DATA_INPUT, projectId, log }),
    ])
    const lost = (!isNil(sampleData.sampleDataFileId) && !outputExists) || (!isNil(sampleData.sampleDataInputFileId) && !inputExists)
    return {
        sampleDataSettings: {
            ...sampleData,
            sampleDataFileId: outputExists ? sampleData.sampleDataFileId : undefined,
            sampleDataInputFileId: inputExists ? sampleData.sampleDataInputFileId : undefined,
            lastTestDate: lost ? undefined : sampleData.lastTestDate,
        },
        lost,
    }
}

async function sampleFileExists({ fileId, type, projectId, log }: {
    fileId: string | undefined
    type: FileType
    projectId: string
    log: FastifyBaseLogger
}): Promise<boolean> {
    return !isNil(fileId) && await fileService(log).exists({ projectId, fileId, type })
}

async function remainingProblems({ trigger, platformId, log }: {
    trigger: FlowTrigger
    platformId: PlatformId
    log: FastifyBaseLogger
}): Promise<Record<string, string[]>> {
    const { issues } = flowValidation.validateFlow({ trigger })
    const skipped = flowStructureUtil.getSkippedStepNames({ trigger })
    const invalidSteps = flowStructureUtil.getAllSteps(trigger).filter(step => !step.valid && !skipped.has(step.name))
    const fieldProblems = await Promise.all(invalidSteps.map(async (step) => {
        const { data } = await tryCatch(() => flowVersionValidationUtil(log).invalidPieceInputs({ platformId, step }))
        return { stepName: step.name, reasons: data ?? [] }
    }))
    const stepsWithFieldProblems = new Set(fieldProblems.filter(p => p.reasons.length > 0).map(p => p.stepName))
    const issueProblems = issues
        .filter(issue => issue.severity !== 'info')
        .filter(issue => !(issue.category === 'step_validity' && stepsWithFieldProblems.has(issue.stepName)))
        .map(issue => ({ stepName: issue.stepName, reasons: [issue.message] }))
    const triggerProblems = !trigger.valid && !fieldProblems.some(p => p.stepName === trigger.name && p.reasons.length > 0) && !issueProblems.some(p => p.stepName === trigger.name)
        ? [{ stepName: trigger.name, reasons: [INVALID_TRIGGER_PROBLEM] }]
        : []
    return [...fieldProblems, ...issueProblems, ...triggerProblems]
        .filter(p => p.reasons.length > 0)
        .reduce<Record<string, string[]>>((acc, p) => ({ ...acc, [p.stepName]: [...(acc[p.stepName] ?? []), ...p.reasons] }), {})
}

async function withBranchTarget({ type, fields, loadTrigger }: {
    type: 'delete_branch' | 'update_branch'
    fields: Record<string, unknown>
    loadTrigger: () => Promise<FlowTrigger>
}): Promise<Record<string, unknown>> {
    const branchName = type === 'delete_branch' && isNil(fields['branchIndex']) && typeof fields['branchName'] === 'string' ? fields['branchName'].trim().toLowerCase() : undefined
    if (typeof fields['routerStepName'] === 'string' && isNil(branchName)) {
        return fields
    }
    const routerRef = [fields['routerStepName'], fields['stepName'], fields['parentStepName'], fields['routerName']].find((value): value is string => typeof value === 'string')
    const routers = flowStructureUtil.getAllSteps(await loadTrigger()).flatMap((step) => step.type === FlowActionType.ROUTER ? [step] : [])
    const withBranch = isNil(branchName) ? [] : routers.filter((router) => router.settings.branches.some((branch) => branch.branchName.trim().toLowerCase() === branchName))
    const named = routers.find((candidate) => candidate.name === routerRef || candidate.displayName === routerRef)
    const router = typeof fields['routerStepName'] === 'string'
        ? named
        : (withBranch.length === 1 ? withBranch[0] : undefined) ?? (routers.length === 1 ? routers[0] : undefined)
    if (isNil(router)) {
        return fields
    }
    const branchIndex = isNil(branchName) ? -1 : router.settings.branches.findIndex((branch) => branch.branchName.trim().toLowerCase() === branchName)
    return { ...fields, routerStepName: router.name, ...(branchIndex === -1 ? {} : { branchIndex }) }
}

const INVALID_TRIGGER_PROBLEM = 'The trigger is invalid: check pieceName and triggerName with ap_update_trigger.'
const OPERATION_TYPES = ['add_step', 'update_step', 'delete_step', 'update_trigger', 'add_branch', 'update_branch', 'delete_branch'] as const

const applyFlowOperationsInput = z.object({
    flowId: z.string().describe('The id of the flow'),
    operations: z.array(z.looseObject({
        type: z.enum(OPERATION_TYPES).describe('Which edit tool this operation runs: ap_<type>'),
    })).min(1).describe('Edits applied in order; each sees the result of the ones before it. Each holds the fields of ap_<type> except flowId.'),
})

export const applyFlowOperations = {
    applyInOrder,
    appliedResult,
}

type OperationType = typeof OPERATION_TYPES[number]
type Operation = z.infer<typeof applyFlowOperationsInput>['operations'][number]
type AppliedOperation = { index: number, type: OperationType, result: string }
type FailedOperation = { index: number, type: OperationType, reason: string, ran: boolean }
type BatchOutcome = { applied: AppliedOperation[], failure: FailedOperation | null, stoppedAt: number | null, marker: string | null, draftUnreadable: boolean }
