import { isNil } from '@activepieces/core-utils'
import { AgentConfigResponse, SaveAgentMessagesRequest } from '@activepieces/shared'

function storedMessageCountOf({ config }: { config: TranscriptConfig }): number {
    return config.storedMessageCount ?? config.allMessages?.length ?? 0
}

function saveOf({ config, turnMessages, turnUiMessages }: {
    config: TranscriptConfig
    turnMessages: unknown[]
    turnUiMessages: unknown[]
}): Pick<SaveAgentMessagesRequest, 'messages' | 'uiMessages' | 'turn'> {
    if (isNil(config.allMessages)) {
        return {
            turn: {
                baseMessageCount: storedMessageCountOf({ config }),
                messages: turnMessages,
                baseUiMessageCount: config.previousUiMessages.length,
                uiMessages: turnUiMessages,
            },
        }
    }
    return {
        messages: [...config.allMessages, ...turnMessages],
        uiMessages: [...config.previousUiMessages, ...turnUiMessages],
    }
}

export const agentTranscript = { storedMessageCountOf, saveOf }

type TranscriptConfig = Pick<AgentConfigResponse, 'allMessages' | 'storedMessageCount' | 'previousUiMessages'>
