import { BranchCondition, BranchOperator, FlowRunStatus, RouterExecutionType } from '@activepieces/shared'
import { FlowExecutorContext } from '../../src/lib/handler/context/flow-execution-context'
import { flowExecutor } from '../../src/lib/handler/flow-executor'
import { buildCodeAction, buildRouterWithOneCondition, generateMockEngineConstants } from './test-helper'

function executeBranchActionWithOneCondition(condition: BranchCondition): Promise<FlowExecutorContext> {
    return flowExecutor.execute({
        action: buildRouterWithOneCondition({
            conditions: [condition],
            executionType: RouterExecutionType.EXECUTE_FIRST_MATCH,
            children: [
                buildCodeAction({
                    name: 'echo_step',
                    input: {
                        condition: true,
                    },
                }),
                buildCodeAction({
                    name: 'echo_step_1',
                    input: {
                        condition: false,
                    },
                }),
            ],
        }),
        executionState: FlowExecutorContext.empty(),
        constants: generateMockEngineConstants(),
    })
}

describe('flow with branching different  branches', () => {

    it('should execute branch with text contains condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_CONTAINS,
                firstValue: 'test',
                secondValue: 'TeSt',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not contain condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_CONTAIN,
                firstValue: 'test',
                secondValue: 'ExAmPlE',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text exactly matches condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_EXACTLY_MATCHES,
                firstValue: 'test',
                secondValue: 'TeSt',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not exactly match condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_EXACTLY_MATCH,
                firstValue: 'test',
                secondValue: 'ExAmPlE',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text starts with condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_STARTS_WITH,
                firstValue: 'test',
                secondValue: 'tE',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not start with condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_START_WITH,
                firstValue: 'test',
                secondValue: 'eS',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text ends with condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_ENDS_WITH,
                firstValue: 'test',
                secondValue: 'sT',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not end with condition (case insensitive)', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_END_WITH,
                firstValue: 'test',
                secondValue: 'eS',
                caseSensitive: false,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text contains condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_CONTAINS,
                firstValue: 'test',
                secondValue: 'test',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not contain condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_CONTAIN,
                firstValue: 'test',
                secondValue: 'example',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text exactly matches condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_EXACTLY_MATCHES,
                firstValue: 'test',
                secondValue: 'test',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not exactly match condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_EXACTLY_MATCH,
                firstValue: 'test',
                secondValue: 'example',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text starts with condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_STARTS_WITH,
                firstValue: 'test',
                secondValue: 'te',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not start with condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_START_WITH,
                firstValue: 'test',
                secondValue: 'es',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text ends with condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_ENDS_WITH,
                firstValue: 'test',
                secondValue: 'st',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with text does not end with condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.TEXT_DOES_NOT_END_WITH,
                firstValue: 'test',
                secondValue: 'es',
                caseSensitive: true,
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with exists condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.EXISTS,
                firstValue: 'test',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with does not exist condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.DOES_NOT_EXIST,
                firstValue: '',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with boolean is true condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.BOOLEAN_IS_TRUE,
                firstValue: 'true',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with boolean is false condition', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.BOOLEAN_IS_FALSE,
                firstValue: '{{false}}',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should not execute branch with boolean is true condition when the text is false', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.BOOLEAN_IS_TRUE,
                firstValue: 'FALSE',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: false,
                },
            ],
        })
        expect(result.steps.echo_step).toBeUndefined()
    })

    it('should not execute branch with boolean is true condition when the text is zero', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.BOOLEAN_IS_TRUE,
                firstValue: '0',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: false,
                },
            ],
        })
        expect(result.steps.echo_step).toBeUndefined()
    })

    it('should execute branch with boolean is false condition when the text is false', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.BOOLEAN_IS_FALSE,
                firstValue: 'false',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
        expect(result.steps.echo_step).toBeDefined()
    })

    it('should execute branch with two equal numbers', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.NUMBER_IS_EQUAL_TO,
                firstValue: '1',
                secondValue: '1',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with the first number greater than the second one', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.NUMBER_IS_GREATER_THAN,
                firstValue: '2',
                secondValue: '1',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should execute branch with the first number less than the second one', async () => {
        const result = await executeBranchActionWithOneCondition(
            {
                operator: BranchOperator.NUMBER_IS_LESS_THAN,
                firstValue: '1',
                secondValue: '2',
            },
        )
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router.output).toEqual({
            branches: [
                {
                    branchIndex: 1,
                    branchName: 'Test Branch',
                    evaluation: true,
                },
            ],
        })
    })

    it('should skip router', async () => {
        const result = await flowExecutor.execute({
            action: buildRouterWithOneCondition({ children: [
                buildCodeAction({ name: 'echo_step', input: {}, skip: true }),
            ], conditions: [
                {
                    operator: BranchOperator.TEXT_EXACTLY_MATCHES,
                    firstValue: 'test',
                    secondValue: 'test',
                    caseSensitive: false,
                },
            ], executionType: RouterExecutionType.EXECUTE_FIRST_MATCH, skip: true }), executionState: FlowExecutorContext.empty(), constants: generateMockEngineConstants(),
        })
        expect(result.verdict.status).toBe(FlowRunStatus.RUNNING)
        expect(result.steps.router).toBeUndefined()
    })
})