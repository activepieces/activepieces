const MAX_RECEIPT_TITLE_LENGTH = 80

function of(raw: unknown): string | undefined {
    if (typeof raw !== 'string') {
        return undefined
    }
    const trimmed = raw.trim()
    if (trimmed.length === 0) {
        return undefined
    }
    const characters = Array.from(trimmed)
    return characters.length > MAX_RECEIPT_TITLE_LENGTH ? `${characters.slice(0, MAX_RECEIPT_TITLE_LENGTH - 1).join('').trimEnd()}…` : trimmed
}

export const agentReceiptTitle = { of }
