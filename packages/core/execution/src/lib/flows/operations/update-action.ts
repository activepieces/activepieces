import dayjs from 'dayjs'
import { isNil } from '@activepieces/core-utils'
import { FlowAction, FlowActionType, SingleActionSchema } from '../actions/action'
import { FlowVersion } from '../flow-version'
import { flowStructureUtil } from '../util/flow-structure-util'
import { UpdateActionRequest } from './index'
import { updateStepUtil } from './update-step-util'

function _updateAction(flowVersion: FlowVersion, request: UpdateActionRequest): FlowVersion {
    const next = flowStructureUtil.transferFlowInPlace(flowVersion, (stepToUpdate) => {
        if (stepToUpdate.name !== request.name) {
            return stepToUpdate
        }

        const baseProps: Omit<FlowAction, 'type'> = {
            displayName: request.displayName,
            name: request.name,
            valid: false,
            skip: request.skip ?? ('skip' in stepToUpdate ? stepToUpdate.skip : undefined),
            lastUpdatedDate: dayjs().toISOString(),
            settings: {
                ...stepToUpdate.settings,
                customLogoUrl: request.settings.customLogoUrl,
            },
        }

        const firstLoopAction = stepToUpdate.type === FlowActionType.LOOP_ON_ITEMS || stepToUpdate.type === FlowActionType.PROCESS_IN_BATCHES ? stepToUpdate.firstLoopAction : undefined

        let updatedAction: FlowAction
        switch (request.type) {
            case FlowActionType.CODE: {
                const existingContinueOnFailureBranches = stepToUpdate.type === FlowActionType.CODE || stepToUpdate.type === FlowActionType.PIECE ? stepToUpdate.continueOnFailureBranches : undefined
                const existingSampleData = stepToUpdate.type === FlowActionType.CODE ? stepToUpdate.settings.sampleData : undefined
                updatedAction = {
                    ...baseProps,
                    settings: { ...request.settings, sampleData: existingSampleData },
                    type: FlowActionType.CODE,
                    nextAction: stepToUpdate.nextAction,
                    continueOnFailureBranches: existingContinueOnFailureBranches,
                }
                break
            }
            case FlowActionType.PIECE: {
                const existingContinueOnFailureBranches = stepToUpdate.type === FlowActionType.CODE || stepToUpdate.type === FlowActionType.PIECE ? stepToUpdate.continueOnFailureBranches : undefined
                const existingSampleData = stepToUpdate.type === FlowActionType.PIECE ? stepToUpdate.settings.sampleData : undefined
                updatedAction = {
                    ...baseProps,
                    settings: { ...request.settings, sampleData: existingSampleData },
                    type: FlowActionType.PIECE,
                    nextAction: stepToUpdate.nextAction,
                    continueOnFailureBranches: existingContinueOnFailureBranches,
                }
                break
            }
            case FlowActionType.LOOP_ON_ITEMS: {
                const existingSampleData = stepToUpdate.type === FlowActionType.LOOP_ON_ITEMS ? stepToUpdate.settings.sampleData : undefined
                updatedAction = {
                    ...baseProps,
                    settings: { ...request.settings, sampleData: existingSampleData },
                    type: FlowActionType.LOOP_ON_ITEMS,
                    firstLoopAction,
                    nextAction: stepToUpdate.nextAction,
                }
                break
            }

            case FlowActionType.PROCESS_IN_BATCHES: {
                const existingSampleData = stepToUpdate.type === FlowActionType.PROCESS_IN_BATCHES ? stepToUpdate.settings.sampleData : undefined
                updatedAction = {
                    ...baseProps,
                    settings: { ...request.settings, sampleData: existingSampleData },
                    type: FlowActionType.PROCESS_IN_BATCHES,
                    firstLoopAction,
                    nextAction: stepToUpdate.nextAction,
                }
                break
            }

            case FlowActionType.ROUTER: {
                const existingSampleData = stepToUpdate.type === FlowActionType.ROUTER ? stepToUpdate.settings.sampleData : undefined
                const children = stepToUpdate.type === FlowActionType.ROUTER ? stepToUpdate.children : [null, null]
                updatedAction = {
                    ...baseProps,
                    settings: { ...request.settings, sampleData: existingSampleData },
                    type: FlowActionType.ROUTER,
                    nextAction: stepToUpdate.nextAction,
                    children,
                }
                break
            }

            case FlowActionType.AI_ROUTER: {
                const existingSampleData = stepToUpdate.type === FlowActionType.AI_ROUTER ? stepToUpdate.settings.sampleData : undefined
                const children = stepToUpdate.type === FlowActionType.AI_ROUTER ? stepToUpdate.children : [null, null]
                updatedAction = {
                    ...baseProps,
                    settings: { ...request.settings, sampleData: existingSampleData },
                    type: FlowActionType.AI_ROUTER,
                    nextAction: stepToUpdate.nextAction,
                    children,
                }
                break
            }
        }
        const parseResult = SingleActionSchema.safeParse(updatedAction)
        const valid = (isNil(request.valid) ? true : request.valid) && parseResult.success
        return {
            ...updateStepUtil.preserveLastUpdatedDate({ existingStep: stepToUpdate, updatedStep: updatedAction }),
            valid,
        }
    })
    return next
}

export { _updateAction }
