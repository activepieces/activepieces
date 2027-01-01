import { BranchCondition, BranchOperator } from '@activepieces/shared'
import { evaluateConditions } from '../../src/lib/handler/router-executor'

function evalNumber(operator: BranchOperator, firstValue: unknown, secondValue: unknown): boolean {
    const condition = {
        operator,
        firstValue,
        secondValue,
    } as unknown as BranchCondition
    return evaluateConditions([[condition]])
}

describe('evaluateConditions number operators', () => {
    it.each([
        undefined,
        null,
        '',
        '   ',
        false,
        true,
        [],
        {},
        'not-a-number',
    ])('does not treat %p as equal to 0', (emptyOrNonNumeric) => {
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, emptyOrNonNumeric, '0')).toBe(false)
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, emptyOrNonNumeric, 0)).toBe(false)
    })

    it('does not treat empty values as greater than or less than negative/positive numbers', () => {
        expect(evalNumber(BranchOperator.NUMBER_IS_GREATER_THAN, '', '-1')).toBe(false)
        expect(evalNumber(BranchOperator.NUMBER_IS_LESS_THAN, '', '1')).toBe(false)
        expect(evalNumber(BranchOperator.NUMBER_IS_GREATER_THAN, null, '-1')).toBe(false)
        expect(evalNumber(BranchOperator.NUMBER_IS_LESS_THAN, null, '1')).toBe(false)
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, undefined, undefined)).toBe(false)
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, 'abc', 'abc')).toBe(false)
    })

    it('still compares valid numeric values accurately', () => {
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, '0', '0')).toBe(true)
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, 0, '0')).toBe(true)
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, ' 42 ', 42)).toBe(true)
        expect(evalNumber(BranchOperator.NUMBER_IS_GREATER_THAN, '10', '2')).toBe(true)
        expect(evalNumber(BranchOperator.NUMBER_IS_LESS_THAN, '-3.5', '0')).toBe(true)
        expect(evalNumber(BranchOperator.NUMBER_IS_EQUAL_TO, '5', '0')).toBe(false)
    })
})
