import { Property } from '@activepieces/pieces-framework';
import { browserlessValues } from './values';

export const browserlessAgent = {
    runIdProp,
    parseRunId,
    toSummary,
};

function runIdProp() {
    return Property.ShortText({
        displayName: 'Run ID',
        description: 'The ID returned by Start Agent Run (starts with run_). List Agent Runs shows recent ones.',
        required: true,
    });
}

function parseRunId(value: unknown): string {
    const id = typeof value === 'string' ? value.trim() : '';
    if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) {
        throw new Error('Run ID may contain only letters, digits, - and _.');
    }
    return id;
}

function toSummary(entry: unknown) {
    const item = browserlessValues.record(entry);
    return {
        id: browserlessValues.stringOrNull(item['id']),
        status: browserlessValues.stringOrNull(item['status']),
        created_at: browserlessValues.stringOrNull(item['created_at']),
        completed_at: browserlessValues.stringOrNull(item['completed_at']),
        expires_at: browserlessValues.stringOrNull(item['expires_at']),
    };
}
