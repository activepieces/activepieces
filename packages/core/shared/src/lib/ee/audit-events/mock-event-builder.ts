import { AgentRunSource, FlowOperationType, FlowStatus } from '@activepieces/core-execution'
import { apId, PlatformId, ProjectId } from '@activepieces/core-utils'
import { UserIdentityProvider } from '../../core/authentication/user-identity'
import { UpgradeNoteStatus } from '../../core/upgrade-check/upgrade-note-status'
import { PlatformRole } from '../../core/user/index'
import { InvitationType } from '../../management/invitations'
import {
    AgentActionExecutedEvent,
    AgentActionKind,
    AgentActionOutcome,
    AgentAuditEvent,
    ApplicationEvent,
    ApplicationEventName,
    AuditLogRetentionUpdatedEvent,
    AuthenticationDomainEvent,
    AuthenticationEvent,
    AuthenticationSettingEvent,
    ConnectionEvent,
    FlowActivatedEvent,
    FlowApprovalEvent,
    FlowCreatedEvent,
    FlowDeactivatedEvent,
    FlowDeletedEvent,
    FlowPiecesRevertedEvent,
    FlowPiecesUpgradedEvent,
    FlowPublishedEvent,
    FlowRunEvent,
    FlowUpdatedEvent,
    FolderEvent,
    OfficialPieceAddedEvent,
    OfficialPieceEventData,
    OfficialPieceMinorVersionAddedEvent,
    OfficialPiecePatchVersionAddedEvent,
    ProjectReleaseEvent,
    ProjectReplacedEvent,
    ProjectRoleEvent,
    SigningKeyEvent,
    SignUpEvent,
    UpgradeNoteStatusUpdatedEvent,
    UserEmailChangedEvent,
    UserInvitationEvent,
    UserSignedInEvent,
    VariableEvent,
} from './index'

export const buildMockEvent = ({ event, platformId, projectId }: BuildMockEventParams): ApplicationEvent => {
    const isoNow = new Date().toISOString()
    const project = { displayName: 'Dream Department' }
    const user = {
        id: apId(),
        email: 'sample@example.com',
        firstName: 'Sample',
        lastName: 'User',
    }
    const workerEnvelope = {
        id: apId(),
        created: isoNow,
        updated: isoNow,
        platformId,
        projectId,
    }
    const baseEnvelope = {
        ...workerEnvelope,
        ip: '127.0.0.1',
        userId: user.id,
        userEmail: user.email,
        projectDisplayName: project.displayName,
    }
    const flow = { id: apId(), externalId: apId(), created: isoNow, updated: isoNow }
    const pieceEnvelope = {
        id: apId(),
        created: isoNow,
        updated: isoNow,
        platformId,
    }
    const piece: OfficialPieceEventData['piece'] = {
        name: '@activepieces/piece-gmail',
        displayName: 'Gmail',
        version: '0.9.0',
        previousVersion: '0.8.3',
        changeType: 'minor',
        pieceType: 'OFFICIAL',
        minimumSupportedRelease: '0.88.2',
        maximumSupportedRelease: null,
        deprecated: false,
    }
    const flowVersion = {
        id: apId(),
        displayName: 'Sample flow',
        flowId: flow.id,
        created: isoNow,
        updated: isoNow,
    }

    switch (event) {
        case ApplicationEventName.FLOW_RUN_STARTED:
        case ApplicationEventName.FLOW_RUN_FINISHED:
        case ApplicationEventName.FLOW_RUN_RESUMED:
        case ApplicationEventName.FLOW_RUN_RETRIED: {
            const mock: FlowRunEvent = {
                ...workerEnvelope,
                action: event,
                data: {
                    flowRun: {
                        id: apId(),
                        startTime: isoNow,
                        finishTime: isoNow,
                        duration: 1234,
                        environment: 'PRODUCTION',
                        flowId: flow.id,
                        flowVersionId: flowVersion.id,
                        flowDisplayName: flowVersion.displayName,
                        status: event === ApplicationEventName.FLOW_RUN_FINISHED ? 'FAILED' : 'RUNNING',
                    },
                    project,
                },
            }
            return mock
        }
        case ApplicationEventName.FLOW_CREATED: {
            const mock: FlowCreatedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_CREATED,
                data: { flow, project },
            }
            return mock
        }
        case ApplicationEventName.FLOW_PIECES_UPGRADED: {
            const mock: FlowPiecesUpgradedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_PIECES_UPGRADED,
                data: {
                    flowId: flow.id,
                    flowVersionId: flowVersion.id,
                    steps: [
                        { stepName: 'step_1', actionOrTriggerName: 'send_email', decision: 'UPGRADED', prevVersion: '0.1.0', newVersion: '0.2.0' },
                        { stepName: 'step_2', actionOrTriggerName: 'delete_row', decision: 'KEPT', prevVersion: '0.1.0', newVersion: null },
                    ],
                },
            }
            return mock
        }
        case ApplicationEventName.FLOW_PIECES_REVERTED: {
            const mock: FlowPiecesRevertedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_PIECES_REVERTED,
                data: {
                    flowId: flow.id,
                    flowVersionId: flowVersion.id,
                    steps: [
                        { stepName: 'step_1', actionOrTriggerName: 'send_email', prevVersion: '0.2.0', newVersion: '0.1.0' },
                    ],
                },
            }
            return mock
        }
        case ApplicationEventName.FLOW_DELETED: {
            const mock: FlowDeletedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_DELETED,
                data: { flow, flowVersion, project },
            }
            return mock
        }
        case ApplicationEventName.FLOW_UPDATED: {
            const mock: FlowUpdatedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_UPDATED,
                data: {
                    flow,
                    flowVersion,
                    request: {
                        type: FlowOperationType.LOCK_AND_PUBLISH,
                        request: { status: FlowStatus.ENABLED },
                    },
                    project,
                },
            }
            return mock
        }
        case ApplicationEventName.FLOW_PUBLISHED: {
            const mock: FlowPublishedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_PUBLISHED,
                data: { flow, flowVersion, project },
            }
            return mock
        }
        case ApplicationEventName.FLOW_ACTIVATED: {
            const mock: FlowActivatedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_ACTIVATED,
                data: { flow, flowVersion, project },
            }
            return mock
        }
        case ApplicationEventName.FLOW_DEACTIVATED: {
            const mock: FlowDeactivatedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.FLOW_DEACTIVATED,
                data: { flow, flowVersion, project },
            }
            return mock
        }
        case ApplicationEventName.FOLDER_CREATED:
        case ApplicationEventName.FOLDER_UPDATED:
        case ApplicationEventName.FOLDER_DELETED: {
            const mock: FolderEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    folder: {
                        id: apId(),
                        displayName: 'Sample folder',
                        created: isoNow,
                        updated: isoNow,
                    },
                    project,
                },
            }
            return mock
        }
        case ApplicationEventName.CONNECTION_UPSERTED:
        case ApplicationEventName.CONNECTION_DELETED: {
            const mock: ConnectionEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    connection: {
                        id: apId(),
                        displayName: 'Sample connection',
                        externalId: 'sample-connection',
                        pieceName: '@activepieces/piece-sample',
                        status: 'ACTIVE',
                        type: 'CUSTOM_AUTH',
                        created: isoNow,
                        updated: isoNow,
                    },
                    project,
                },
            }
            return mock
        }
        case ApplicationEventName.AGENT_CREATED:
        case ApplicationEventName.AGENT_UPDATED:
        case ApplicationEventName.AGENT_DELETED:
        case ApplicationEventName.AGENT_PUBLISHED:
        case ApplicationEventName.AGENT_UNPUBLISHED: {
            const mock: AgentAuditEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    agent: {
                        id: apId(),
                        displayName: 'Marketing agent',
                    },
                },
            }
            return mock
        }
        case ApplicationEventName.AGENT_ACTION_EXECUTED: {
            const mock: AgentActionExecutedEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    source: AgentRunSource.FLOW_STEP,
                    flow: { id: apId(), runId: apId() },
                    conversation: { id: apId(), source: AgentRunSource.FLOW_STEP },
                    agent: { id: apId(), displayName: 'Marketing agent' },
                    action: { kind: AgentActionKind.PIECE, pieceName: '@activepieces/piece-gmail', pieceDisplayName: 'Gmail', actionName: 'send_email', displayName: 'Send Email' },
                    outcome: AgentActionOutcome.SUCCEEDED,
                    connection: { externalId: apId(), label: 'marketing@acme.com' },
                },
            }
            return mock
        }
        case ApplicationEventName.VARIABLE_UPSERTED:
        case ApplicationEventName.VARIABLE_DELETED:
        case ApplicationEventName.VARIABLE_VALUE_REVEALED: {
            const mock: VariableEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    variable: {
                        id: apId(),
                        name: 'SAMPLE_VARIABLE',
                        created: isoNow,
                        updated: isoNow,
                    },
                    project,
                },
            }
            return mock
        }
        case ApplicationEventName.USER_SIGNED_IN: {
            const mock: UserSignedInEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.USER_SIGNED_IN,
                data: { user, method: UserIdentityProvider.EMAIL },
            }
            return mock
        }
        case ApplicationEventName.USER_PASSWORD_RESET:
        case ApplicationEventName.USER_EMAIL_VERIFIED: {
            const mock: AuthenticationEvent = {
                ...baseEnvelope,
                action: event,
                data: { user },
            }
            return mock
        }
        case ApplicationEventName.USER_EMAIL_CHANGED: {
            const mock: UserEmailChangedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.USER_EMAIL_CHANGED,
                data: { user, previousEmail: 'old@example.com', newEmail: 'new@example.com' },
            }
            return mock
        }
        case ApplicationEventName.USER_SIGNED_UP: {
            const mock: SignUpEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.USER_SIGNED_UP,
                data: { source: 'credentials', method: UserIdentityProvider.EMAIL, user },
            }
            return mock
        }
        case ApplicationEventName.SIGNING_KEY_CREATED: {
            const mock: SigningKeyEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.SIGNING_KEY_CREATED,
                data: {
                    signingKey: {
                        id: apId(),
                        displayName: 'Sample signing key',
                        created: isoNow,
                        updated: isoNow,
                    },
                },
            }
            return mock
        }
        case ApplicationEventName.AUDIT_LOG_RETENTION_UPDATED: {
            const mock: AuditLogRetentionUpdatedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.AUDIT_LOG_RETENTION_UPDATED,
                data: {
                    previousRetentionDays: 365,
                    retentionDays: 90,
                    instanceLimitDays: null,
                },
            }
            return mock
        }
        case ApplicationEventName.UPGRADE_NOTE_STATUS_UPDATED: {
            const mock: UpgradeNoteStatusUpdatedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.UPGRADE_NOTE_STATUS_UPDATED,
                data: {
                    noteId: 'built-in/statement-timeout',
                    previousStatus: null,
                    status: UpgradeNoteStatus.DONE,
                    note: 'statement_timeout set to 0 on the migration role',
                },
            }
            return mock
        }
        case ApplicationEventName.EMAIL_SIGN_IN_ENABLED:
        case ApplicationEventName.EMAIL_SIGN_IN_DISABLED:
        case ApplicationEventName.GOOGLE_SIGN_IN_ENABLED:
        case ApplicationEventName.GOOGLE_SIGN_IN_DISABLED:
        case ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_ENABLED:
        case ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_DISABLED:
        case ApplicationEventName.SAML_CONNECTED:
        case ApplicationEventName.SAML_CONNECTION_REPLACED:
        case ApplicationEventName.SSO_DISABLED:
        case ApplicationEventName.SAML_ENABLED:
        case ApplicationEventName.SAML_SETUP_REMOVED: {
            const mock: AuthenticationSettingEvent = {
                ...baseEnvelope,
                action: event,
                data: {},
            }
            return mock
        }
        case ApplicationEventName.ALLOWED_DOMAIN_ADDED:
        case ApplicationEventName.ALLOWED_DOMAIN_REMOVED:
        case ApplicationEventName.SSO_DOMAIN_ADDED:
        case ApplicationEventName.SSO_DOMAIN_VERIFIED:
        case ApplicationEventName.SSO_DOMAIN_VERIFICATION_CANCELLED:
        case ApplicationEventName.SSO_DOMAIN_REMOVED:
        case ApplicationEventName.SSO_DOMAIN_EXPIRED: {
            const mock: AuthenticationDomainEvent = {
                ...baseEnvelope,
                action: event,
                data: { domain: 'acme.com' },
            }
            return mock
        }
        case ApplicationEventName.USER_INVITATION_SENT:
        case ApplicationEventName.USER_INVITATION_ACCEPTED:
        case ApplicationEventName.USER_INVITATION_DELETED: {
            const mock: UserInvitationEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    invitation: {
                        id: apId(),
                        email: 'sam@acme.com',
                        type: InvitationType.PLATFORM,
                        platformRole: PlatformRole.MEMBER,
                        projectId: null,
                    },
                    projectRole: null,
                },
            }
            return mock
        }
        case ApplicationEventName.PROJECT_ROLE_CREATED:
        case ApplicationEventName.PROJECT_ROLE_UPDATED:
        case ApplicationEventName.PROJECT_ROLE_DELETED: {
            const mock: ProjectRoleEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    projectRole: {
                        id: apId(),
                        created: isoNow,
                        updated: isoNow,
                        name: 'Sample role',
                        permissions: [],
                        platformId,
                    },
                },
            }
            return mock
        }
        case ApplicationEventName.PROJECT_RELEASE_CREATED: {
            const mock: ProjectReleaseEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.PROJECT_RELEASE_CREATED,
                data: {
                    release: {
                        name: 'v1.0.0',
                        description: 'Sample release',
                        type: 'PROJECT',
                        projectId: projectId ?? apId(),
                    },
                },
            }
            return mock
        }
        case ApplicationEventName.PROJECT_REPLACED: {
            const mock: ProjectReplacedEvent = {
                ...baseEnvelope,
                action: ApplicationEventName.PROJECT_REPLACED,
                data: {
                    sourceActivepiecesVersion: '0.0.0',
                    applied: {
                        flowsCreated: 1,
                        flowsUpdated: 0,
                        flowsDeleted: 0,
                        flowsUnchanged: 0,
                        tablesCreated: 0,
                        tablesUpdated: 0,
                        tablesDeleted: 0,
                        tablesUnchanged: 0,
                        foldersCreated: 0,
                        foldersUpdated: 0,
                        foldersDeleted: 0,
                        foldersUnchanged: 0,
                        connectionsCreated: 0,
                        connectionsUpdated: 0,
                        connectionsUnchanged: 0,
                    },
                    failedCount: 0,
                    outcome: 'SUCCESS',
                    durationMs: 1234,
                },
            }
            return mock
        }
        case ApplicationEventName.FLOW_APPROVAL_REQUESTED:
        case ApplicationEventName.FLOW_APPROVAL_GRANTED:
        case ApplicationEventName.FLOW_APPROVAL_REJECTED:
        case ApplicationEventName.FLOW_APPROVAL_WITHDRAWN: {
            const mock: FlowApprovalEvent = {
                ...baseEnvelope,
                action: event,
                data: {
                    approvalRequestId: apId(),
                    flowId: flow.id,
                    flowVersionId: flowVersion.id,
                    flowDisplayName: flowVersion.displayName,
                    rejectionReason: event === ApplicationEventName.FLOW_APPROVAL_REJECTED ? 'Needs stricter validation' : null,
                },
            }
            return mock
        }
        case ApplicationEventName.OFFICIAL_PIECE_ADDED: {
            const mock: OfficialPieceAddedEvent = {
                ...pieceEnvelope,
                action: ApplicationEventName.OFFICIAL_PIECE_ADDED,
                data: { piece: { ...piece, previousVersion: null, changeType: 'new' } },
            }
            return mock
        }
        case ApplicationEventName.OFFICIAL_PIECE_MINOR_VERSION_ADDED: {
            const mock: OfficialPieceMinorVersionAddedEvent = {
                ...pieceEnvelope,
                action: ApplicationEventName.OFFICIAL_PIECE_MINOR_VERSION_ADDED,
                data: { piece },
            }
            return mock
        }
        case ApplicationEventName.OFFICIAL_PIECE_PATCH_VERSION_ADDED: {
            const mock: OfficialPiecePatchVersionAddedEvent = {
                ...pieceEnvelope,
                action: ApplicationEventName.OFFICIAL_PIECE_PATCH_VERSION_ADDED,
                data: { piece: { ...piece, version: '0.9.1', previousVersion: '0.9.0', changeType: 'patch' } },
            }
            return mock
        }
    }
}

export type BuildMockEventParams = {
    event: ApplicationEventName
    platformId: PlatformId
    projectId?: ProjectId
}
