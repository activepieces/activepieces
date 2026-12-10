import { describe, expect, it } from 'vitest';
import { salesforceUtils } from './utils';

describe('salesforceUtils.getHistoryObjectName', () => {
  it.each([
    ['Opportunity', 'OpportunityFieldHistory'],
    ['Account', 'AccountHistory'],
    ['Case', 'CaseHistory'],
    ['Invoice__c', 'Invoice__History'],
    ['acme__customer__c', 'acme__customer__History'],
  ])('reads %s field history from %s', (object, historyObject) => {
    expect(salesforceUtils.getHistoryObjectName(object)).toBe(historyObject);
  });
});

describe('salesforceUtils.getHistoryParentField', () => {
  it.each([
    ['Opportunity', 'OpportunityId'],
    ['Case', 'CaseId'],
    ['acme__customer__c', 'ParentId'],
  ])('reads the %s record id from %s', (object, field) => {
    expect(salesforceUtils.getHistoryParentField(object)).toBe(field);
  });
});
