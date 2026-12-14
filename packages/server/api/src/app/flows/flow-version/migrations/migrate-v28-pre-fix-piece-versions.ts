import { isNil } from '@activepieces/core-utils'
import { FlowAction, FlowActionType, flowStructureUtil, FlowTrigger, FlowTriggerType, FlowVersion } from '@activepieces/shared'
import { Migration } from '.'

export const migrateV28PreFixPieceVersions: Migration = {
    targetSchemaVersion: '28',
    migrate: async (flowVersion: FlowVersion): Promise<FlowVersion> => {
        const newVersion = flowStructureUtil.transferFlow(flowVersion, (step) => {
            if (step.type !== FlowActionType.PIECE && step.type !== FlowTriggerType.PIECE) {
                return step
            }
            const fix = PRE_FIX_PIECE_VERSIONS[step.settings.pieceName]
            const usedName = getActionOrTriggerName(step)
            if (isNil(fix) || isNil(usedName) || step.settings.pieceVersion !== fix.from || !fix.actions.includes(usedName)) {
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

function getActionOrTriggerName(step: FlowAction | FlowTrigger): string | undefined {
    if (step.type === FlowActionType.PIECE) {
        return step.settings.actionName
    }
    if (step.type === FlowTriggerType.PIECE) {
        return step.settings.triggerName
    }
    return undefined
}

export const PRE_FIX_PIECE_VERSIONS: Record<string, PreFixPieceVersion> = {
    '@activepieces/piece-acumbamail': { from: '0.2.5', to: '0.2.6', actions: ['acumbamail_add_update_subscriber', 'acumbamail_create_subscriber_list', 'acumbamail_duplicate_template'] },
    '@activepieces/piece-airparser': { from: '0.1.5', to: '0.1.6', actions: ['upload_document'] },
    '@activepieces/piece-bexio': { from: '0.1.6', to: '0.1.7', actions: ['create_file'] },
    '@activepieces/piece-bursty-ai': { from: '0.1.6', to: '0.1.7', actions: ['runWorkflow'] },
    '@activepieces/piece-camb-ai': { from: '0.1.6', to: '0.1.7', actions: ['create_transcription'] },
    '@activepieces/piece-carbone': { from: '0.0.4', to: '0.0.5', actions: ['carbone_upload_template'] },
    '@activepieces/piece-chaindesk': { from: '0.1.6', to: '0.1.7', actions: ['upload-file'] },
    '@activepieces/piece-chat-aid': { from: '0.1.6', to: '0.1.7', actions: ['addCustomSources'] },
    '@activepieces/piece-chat-data': { from: '0.1.5', to: '0.1.6', actions: ['upload_file'] },
    '@activepieces/piece-cloudconvert': { from: '0.1.6', to: '0.2.1', actions: ['convert_file', 'optimize_file'] },
    '@activepieces/piece-confluence': { from: '0.2.8', to: '0.2.9', actions: ['upload-attachment'] },
    '@activepieces/piece-coupa': { from: '0.0.4', to: '0.0.5', actions: ['add_file_attachment_to_object'] },
    '@activepieces/piece-customgpt': { from: '0.1.6', to: '0.1.8', actions: ['update_agent', 'update_settings'] },
    '@activepieces/piece-discord': { from: '0.5.4', to: '0.5.5', actions: ['sendMessageWithBot'] },
    '@activepieces/piece-doctly': { from: '0.1.6', to: '0.1.7', actions: ['convert-pdf-to-text'] },
    '@activepieces/piece-documentpro': { from: '0.1.6', to: '0.2.2', actions: ['uploadDocument'] },
    '@activepieces/piece-eden-ai': { from: '0.2.3', to: '0.2.4', actions: ['invoice_parser'] },
    '@activepieces/piece-extracta-ai': { from: '0.1.5', to: '0.1.7', actions: ['extract_file_data', 'upload_file'] },
    '@activepieces/piece-filetopdf': { from: '0.0.4', to: '0.0.5', actions: ['convert_file'] },
    '@activepieces/piece-flipando': { from: '0.0.7', to: '0.1.1', actions: ['runApp', 'runAppGenerator'] },
    '@activepieces/piece-flow-parser': { from: '0.1.6', to: '0.1.8', actions: ['upload_document'] },
    '@activepieces/piece-gladia': { from: '0.1.6', to: '0.1.7', actions: ['uploadAFile'] },
    '@activepieces/piece-google-drive': { from: '0.7.9', to: '0.7.10', actions: ['create_new_gdrive_file', 'upload_gdrive_file'] },
    '@activepieces/piece-gptzero-detect-ai': { from: '0.1.6', to: '0.1.8', actions: ['scanText', 'scanFile'] },
    '@activepieces/piece-grist': { from: '0.1.6', to: '0.1.7', actions: ['grist-upload-attachments-to-document'] },
    '@activepieces/piece-groq': { from: '0.2.6', to: '0.5.2', actions: ['ask-ai', 'transcribe-audio', 'translate-audio'] },
    '@activepieces/piece-heartbeat': { from: '0.1.6', to: '0.1.7', actions: ['heartbeat_create_user'] },
    '@activepieces/piece-housecall-pro': { from: '0.1.6', to: '0.2.1', actions: ['add_job_attachment', 'create_estimate_option_attachment'] },
    '@activepieces/piece-iloveapi': { from: '0.0.4', to: '0.0.5', actions: ['compress_pdf', 'create_signature_request', 'extract_text_pdf', 'html_to_pdf', 'jpg_to_pdf', 'merge_pdf', 'ocr_pdf', 'office_to_pdf', 'page_numbers_pdf', 'pdf_to_jpg', 'protect_pdf', 'repair_pdf', 'rotate_pdf', 'split_pdf', 'unlock_pdf', 'watermark_pdf'] },
    '@activepieces/piece-image-router': { from: '0.1.6', to: '0.2.0', actions: ['imageToImage'] },
    '@activepieces/piece-instabase': { from: '0.1.6', to: '0.1.7', actions: ['create_conversation'] },
    '@activepieces/piece-jira-cloud': { from: '0.3.7', to: '0.3.8', actions: ['add_issue_attachment'] },
    '@activepieces/piece-jira-data-center': { from: '0.0.4', to: '0.0.5', actions: ['add_issue_attachment'] },
    '@activepieces/piece-jotform': { from: '0.3.3', to: '0.5.3', actions: ['new_submission'] },
    '@activepieces/piece-klaviyo': { from: '0.1.3', to: '0.1.4', actions: ['addProfileToList', 'createList', 'createProfile', 'findListByName', 'findProfileByEmailPhone', 'findTagByName', 'newProfile', 'profile_added_to_list_or_segment', 'removeProfileFromList', 'subscribeProfile', 'unsubscribeProfile', 'updateProfile'] },
    '@activepieces/piece-linkedin': { from: '0.2.6', to: '0.2.8', actions: ['create_company_update', 'create_share_update'] },
    '@activepieces/piece-manus': { from: '0.1.6', to: '0.1.7', actions: ['create_task', 'new_task_created', 'task_stopped', 'update_task'] },
    '@activepieces/piece-mastodon': { from: '0.5.6', to: '0.5.7', actions: ['post_status'] },
    '@activepieces/piece-matomo': { from: '0.1.6', to: '0.2.2', actions: ['add_annotation'] },
    '@activepieces/piece-mindee': { from: '0.2.6', to: '0.2.7', actions: ['mindee_predict_document'] },
    '@activepieces/piece-mistral-ai': { from: '0.2.4', to: '0.3.0', actions: ['upload_file'] },
    '@activepieces/piece-monday': { from: '0.3.5', to: '0.3.6', actions: ['monday_upload_file_to_column'] },
    '@activepieces/piece-murf-api': { from: '0.1.6', to: '0.2.2', actions: ['voice-changer-convert'] },
    '@activepieces/piece-ninox': { from: '0.1.6', to: '0.2.1', actions: ['uploadFile'] },
    '@activepieces/piece-openai': { from: '0.10.1', to: '0.11.0', actions: ['transcribe', 'translate'] },
    '@activepieces/piece-pandadoc': { from: '0.1.6', to: '0.2.2', actions: ['createDocumentFromTemplate'] },
    '@activepieces/piece-parser-expert': { from: '0.1.6', to: '0.1.7', actions: ['upload_document'] },
    '@activepieces/piece-parseur': { from: '0.1.6', to: '0.2.2', actions: ['createDocumentFromFile'] },
    '@activepieces/piece-pastebin': { from: '0.2.6', to: '0.2.7', actions: ['create_paste', 'get_paste_content'] },
    '@activepieces/piece-pdfcrowd': { from: '0.1.3', to: '0.1.4', actions: ['html_to_pdf', 'url_to_pdf'] },
    '@activepieces/piece-personal-ai': { from: '0.1.5', to: '0.1.8', actions: ['upload_file'] },
    '@activepieces/piece-photoroom': { from: '0.1.5', to: '0.1.9', actions: ['removeBackground'] },
    '@activepieces/piece-pipedrive': { from: '0.8.8', to: '0.8.9', actions: ['attach-file'] },
    '@activepieces/piece-placid': { from: '0.1.6', to: '0.1.7', actions: ['convert_file_to_url'] },
    '@activepieces/piece-raia-ai': { from: '0.1.6', to: '0.1.7', actions: ['upload-agent-file'] },
    '@activepieces/piece-seek-table': { from: '0.0.8', to: '0.0.9', actions: ['share_report_email', 'upload_csv'] },
    '@activepieces/piece-service-now': { from: '0.2.3', to: '0.2.4', actions: ['attach_file_to_record'] },
    '@activepieces/piece-sign-now': { from: '0.0.4', to: '0.0.5', actions: ['upload_document', 'upload_document_and_extract_fields'] },
    '@activepieces/piece-slidespeak': { from: '0.1.6', to: '0.1.7', actions: ['edit-presentation', 'upload-docuemnt'] },
    '@activepieces/piece-smartsheet': { from: '0.1.6', to: '0.1.10', actions: ['attach_file_to_row'] },
    '@activepieces/piece-smartsuite': { from: '0.1.6', to: '0.1.7', actions: ['upload_file'] },
    '@activepieces/piece-teable': { from: '0.1.7', to: '0.3.0', actions: ['teable_upload_attachment'] },
    '@activepieces/piece-telegram-bot': { from: '0.6.3', to: '0.6.7', actions: ['send_audio', 'send_document', 'send_media'] },
    '@activepieces/piece-timelines-ai': { from: '0.1.6', to: '0.2.2', actions: ['sendFileToExistingChat', 'sendMessageToExistingChat'] },
    '@activepieces/piece-totalcms': { from: '0.1.7', to: '0.1.8', actions: ['save_blog_gallery', 'save_blog_image', 'save_depot', 'save_file', 'save_gallery', 'save_image'] },
    '@activepieces/piece-trust': { from: '0.0.4', to: '0.0.5', actions: ['upload_image', 'upload_small_video', 'upload_video'] },
    '@activepieces/piece-vidnoz': { from: '0.0.7', to: '0.0.8', actions: ['generate_video_with_avatar', 'generate_video_with_template'] },
    '@activepieces/piece-vlm-run': { from: '0.1.6', to: '0.1.7', actions: ['analyzeAudio', 'analyzeDocument', 'analyzeVideo'] },
    '@activepieces/piece-wedof': { from: '1.4.5', to: '1.4.8', actions: ['sendFile'] },
    '@activepieces/piece-wordpress': { from: '0.4.6', to: '0.4.7', actions: ['create_post', 'get_post', 'update_post'] },
    '@activepieces/piece-zoho-bookings': { from: '0.1.5', to: '0.1.8', actions: ['bookAppointment', 'cancelAppointment', 'rescheduleAppointment'] },
    '@activepieces/piece-zoho-mail': { from: '0.1.8', to: '0.1.9', actions: ['send_email'] },
    '@activepieces/piece-zoo': { from: '0.1.5', to: '0.1.8', actions: ['convert_cad_file', 'get_center_of_mass', 'get_surface_area', 'get_volume'] },
}

export type PreFixPieceVersion = {
    from: string
    to: string
    actions: string[]
}
