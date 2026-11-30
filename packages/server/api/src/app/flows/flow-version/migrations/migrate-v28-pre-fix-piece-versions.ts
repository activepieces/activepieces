import { isNil } from '@activepieces/core-utils'
import { FlowAction, FlowActionType, flowStructureUtil, FlowTrigger, FlowTriggerType, FlowVersion } from '@activepieces/shared'
import { pieceUpgradeStepGuards } from '../piece-upgrade.service'
import { Migration } from '.'

export const migrateV28PreFixPieceVersions: Migration = {
    targetSchemaVersion: '28',
    migrate: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        const newVersion = flowStructureUtil.transferFlow(flowVersion, (step) => {
            if (step.type !== FlowActionType.PIECE && step.type !== FlowTriggerType.PIECE) {
                return step
            }
            const fix = PRE_FIX_PIECE_VERSIONS[step.settings.pieceName]
            if (isNil(fix) || step.settings.pieceVersion !== fix.from || staysOnPreFixVersion({ step, fix })) {
                return step
            }
            return {
                ...step,
                settings: {
                    ...step.settings,
                    pieceVersion: fix.to,
                },
            }
        })
        return { ...newVersion, schemaVersion: '29' }
    },
}

function staysOnPreFixVersion({ step, fix }: { step: FlowAction | FlowTrigger, fix: PreFixPieceVersion }): boolean {
    if (pieceUpgradeStepGuards.sendsGetRequestWithBody(step)) {
        return true
    }
    if (step.type !== FlowActionType.PIECE || isNil(step.settings.actionName)) {
        return false
    }
    return (fix.keep ?? []).includes(step.settings.actionName)
}

export const PRE_FIX_PIECE_VERSIONS: Record<string, PreFixPieceVersion> = {
    '@activepieces/piece-acumbamail': { from: '0.2.5', to: '0.2.6' },
    '@activepieces/piece-airparser': { from: '0.1.5', to: '0.1.6' },
    '@activepieces/piece-bexio': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-bursty-ai': { from: '0.1.6', to: '0.1.8' },
    '@activepieces/piece-camb-ai': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-carbone': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-chaindesk': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-chat-aid': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-chat-data': { from: '0.1.5', to: '0.1.6' },
    '@activepieces/piece-cloudconvert': { from: '0.1.6', to: '0.2.1' },
    '@activepieces/piece-confluence': { from: '0.2.8', to: '0.2.9' },
    '@activepieces/piece-coupa': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-customgpt': { from: '0.1.6', to: '0.1.8' },
    '@activepieces/piece-discord': { from: '0.5.4', to: '0.5.5' },
    '@activepieces/piece-doctly': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-documentpro': { from: '0.1.6', to: '0.2.2' },
    '@activepieces/piece-eden-ai': { from: '0.2.3', to: '0.2.4' },
    '@activepieces/piece-extracta-ai': { from: '0.1.5', to: '0.1.7' },
    '@activepieces/piece-filetopdf': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-flipando': { from: '0.0.7', to: '0.1.1' },
    '@activepieces/piece-flow-parser': { from: '0.1.6', to: '0.1.8' },
    '@activepieces/piece-gladia': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-google-drive': { from: '0.7.9', to: '0.7.10' },
    '@activepieces/piece-gptzero-detect-ai': { from: '0.1.6', to: '0.1.8' },
    '@activepieces/piece-grist': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-groq': { from: '0.2.6', to: '0.5.2' },
    '@activepieces/piece-heartbeat': { from: '0.1.6', to: '0.3.1' },
    '@activepieces/piece-housecall-pro': { from: '0.1.6', to: '0.2.1' },
    '@activepieces/piece-iloveapi': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-image-router': { from: '0.1.6', to: '0.2.0' },
    '@activepieces/piece-instabase': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-jira-cloud': { from: '0.3.7', to: '0.3.8' },
    '@activepieces/piece-jira-data-center': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-jotform': { from: '0.3.3', to: '0.5.3' },
    '@activepieces/piece-klaviyo': { from: '0.1.3', to: '0.2.1' },
    '@activepieces/piece-linkedin': { from: '0.2.6', to: '0.2.8' },
    '@activepieces/piece-manus': { from: '0.1.6', to: '0.2.0' },
    '@activepieces/piece-mastodon': { from: '0.5.6', to: '0.5.7' },
    '@activepieces/piece-matomo': { from: '0.1.6', to: '0.2.2' },
    '@activepieces/piece-mindee': { from: '0.2.6', to: '0.2.7' },
    '@activepieces/piece-mistral-ai': { from: '0.2.4', to: '0.3.0' },
    '@activepieces/piece-monday': { from: '0.3.5', to: '0.3.6' },
    '@activepieces/piece-murf-api': { from: '0.1.6', to: '0.2.2' },
    '@activepieces/piece-ninox': { from: '0.1.6', to: '0.2.1' },
    '@activepieces/piece-openai': { from: '0.10.1', to: '0.11.0' },
    '@activepieces/piece-pandadoc': { from: '0.1.6', to: '0.2.2' },
    '@activepieces/piece-parser-expert': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-parseur': { from: '0.1.6', to: '0.2.2' },
    '@activepieces/piece-pastebin': { from: '0.2.6', to: '0.2.8' },
    '@activepieces/piece-pdfcrowd': { from: '0.1.3', to: '0.1.4' },
    '@activepieces/piece-personal-ai': { from: '0.1.5', to: '0.1.8' },
    '@activepieces/piece-photoroom': { from: '0.1.5', to: '0.1.9' },
    '@activepieces/piece-pipedrive': { from: '0.8.8', to: '0.8.9' },
    '@activepieces/piece-placid': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-raia-ai': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-seek-table': { from: '0.0.8', to: '0.0.9' },
    '@activepieces/piece-service-now': { from: '0.2.3', to: '0.2.4' },
    '@activepieces/piece-sign-now': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-slidespeak': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-smartsheet': { from: '0.1.6', to: '0.1.10' },
    '@activepieces/piece-smartsuite': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-teable': { from: '0.1.7', to: '0.3.0' },
    '@activepieces/piece-telegram-bot': { from: '0.6.3', to: '0.6.7', keep: ['request_approval_message'] },
    '@activepieces/piece-timelines-ai': { from: '0.1.6', to: '0.2.2' },
    '@activepieces/piece-totalcms': { from: '0.1.7', to: '0.1.8' },
    '@activepieces/piece-trust': { from: '0.0.4', to: '0.0.5' },
    '@activepieces/piece-vidnoz': { from: '0.0.7', to: '0.0.8' },
    '@activepieces/piece-vlm-run': { from: '0.1.6', to: '0.1.7' },
    '@activepieces/piece-wedof': { from: '1.4.5', to: '1.4.8' },
    '@activepieces/piece-wordpress': { from: '0.4.6', to: '0.4.7' },
    '@activepieces/piece-zoho-bookings': { from: '0.1.5', to: '0.1.8' },
    '@activepieces/piece-zoho-mail': { from: '0.1.8', to: '0.1.9' },
    '@activepieces/piece-zoo': { from: '0.1.5', to: '0.1.8', keep: ['get_density', 'get_mass'] },
}

export type PreFixPieceVersion = {
    from: string
    to: string
    keep?: string[]
}
