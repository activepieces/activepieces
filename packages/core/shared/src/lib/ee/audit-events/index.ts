import { AgentRunSource, Flow, FlowOperationRequest, FlowOperationType, FlowVersion, Folder } from '@activepieces/core-execution'
import { BaseModelSchema, DateOrString, isNil, Nullable, OptionalArrayFromQuery, ProjectRole } from '@activepieces/core-utils'
import { z } from 'zod'
import * as zMini from 'zod/mini'
import { UserIdentityProvider } from '../../core/authentication/user-identity'
import { UpgradeNoteStatus } from '../../core/upgrade-check/upgrade-note-status'
import { UserWithMetaInformation } from '../../core/user/user'
import { UserInvitation } from '../../management/invitations'
import { SigningKey } from '../signing-key'
export const ListAuditEventsRequest = z.object({
    limit: z.coerce.number().optional(),
    cursor: z.string().optional(),
    action: OptionalArrayFromQuery(z.string()),
    projectId: OptionalArrayFromQuery(z.string()),
    userId: OptionalArrayFromQuery(z.string()),
    createdBefore: z.string().optional(),
    createdAfter: z.string().optional(),
    order: z.enum(['ASC', 'DESC']).optional(),
})

export type ListAuditEventsRequest = z.infer<typeof ListAuditEventsRequest>

const UserMeta = UserWithMetaInformation.pick({ email: true, id: true, firstName: true, lastName: true })

export enum ApplicationEventName {
    FLOW_CREATED = 'flow.created',
    FLOW_DELETED = 'flow.deleted',
    FLOW_UPDATED = 'flow.updated',
    FLOW_PIECES_UPGRADED = 'flow.pieces.upgraded',
    FLOW_PIECES_REVERTED = 'flow.pieces.reverted',
    FLOW_PUBLISHED = 'flow.published',
    FLOW_ACTIVATED = 'flow.activated',
    FLOW_DEACTIVATED = 'flow.deactivated',
    FLOW_RUN_RESUMED = 'flow.run.resumed',
    FLOW_RUN_STARTED = 'flow.run.started',
    FLOW_RUN_FINISHED = 'flow.run.finished',
    FLOW_RUN_RETRIED = 'flow.run.retried',
    FOLDER_CREATED = 'folder.created',
    FOLDER_UPDATED = 'folder.updated',
    FOLDER_DELETED = 'folder.deleted',
    CONNECTION_UPSERTED = 'connection.upserted',
    CONNECTION_DELETED = 'connection.deleted',
    AGENT_CREATED = 'agent.created',
    AGENT_UPDATED = 'agent.updated',
    AGENT_DELETED = 'agent.deleted',
    AGENT_PUBLISHED = 'agent.published',
    AGENT_UNPUBLISHED = 'agent.unpublished',
    AGENT_ACTION_EXECUTED = 'agent.action.executed',
    VARIABLE_UPSERTED = 'variable.upserted',
    VARIABLE_DELETED = 'variable.deleted',
    VARIABLE_VALUE_REVEALED = 'variable.value.revealed',
    USER_SIGNED_UP = 'user.signed.up',
    USER_SIGNED_IN = 'user.signed.in',
    USER_PASSWORD_RESET = 'user.password.reset',
    USER_EMAIL_VERIFIED = 'user.email.verified',
    USER_EMAIL_CHANGED = 'user.email.changed',
    USER_INVITATION_SENT = 'user.invitation.sent',
    USER_INVITATION_ACCEPTED = 'user.invitation.accepted',
    USER_INVITATION_DELETED = 'user.invitation.deleted',
    SIGNING_KEY_CREATED = 'signing.key.created',
    AUDIT_LOG_RETENTION_UPDATED = 'audit.log.retention.updated',
    UPGRADE_NOTE_STATUS_UPDATED = 'upgrade.note.status.updated',
    EMAIL_SIGN_IN_ENABLED = 'authentication.email.enabled',
    EMAIL_SIGN_IN_DISABLED = 'authentication.email.disabled',
    GOOGLE_SIGN_IN_ENABLED = 'authentication.google.enabled',
    GOOGLE_SIGN_IN_DISABLED = 'authentication.google.disabled',
    ALLOWED_DOMAIN_ADDED = 'authentication.allowed.domain.added',
    ALLOWED_DOMAIN_REMOVED = 'authentication.allowed.domain.removed',
    ALLOWED_DOMAIN_ENFORCEMENT_ENABLED = 'authentication.allowed.domain.enforcement.enabled',
    ALLOWED_DOMAIN_ENFORCEMENT_DISABLED = 'authentication.allowed.domain.enforcement.disabled',
    SSO_DOMAIN_ADDED = 'sso.domain.added',
    SSO_DOMAIN_VERIFIED = 'sso.domain.verified',
    SSO_DOMAIN_VERIFICATION_CANCELLED = 'sso.domain.verification.cancelled',
    SSO_DOMAIN_REMOVED = 'sso.domain.removed',
    SSO_DOMAIN_EXPIRED = 'sso.domain.expired',
    SAML_CONNECTED = 'sso.saml.connected',
    SAML_CONNECTION_REPLACED = 'sso.saml.replaced',
    SSO_DISABLED = 'sso.saml.disabled',
    SAML_ENABLED = 'sso.saml.enabled',
    SAML_SETUP_REMOVED = 'sso.saml.removed',
    PROJECT_ROLE_CREATED = 'project.role.created',
    PROJECT_ROLE_DELETED = 'project.role.deleted',
    PROJECT_ROLE_UPDATED = 'project.role.updated',
    PROJECT_RELEASE_CREATED = 'project.release.created',
    PROJECT_REPLACED = 'project.replaced',
    FLOW_APPROVAL_REQUESTED = 'flow.approval.requested',
    FLOW_APPROVAL_GRANTED = 'flow.approval.granted',
    FLOW_APPROVAL_REJECTED = 'flow.approval.rejected',
    FLOW_APPROVAL_WITHDRAWN = 'flow.approval.withdrawn',
    OFFICIAL_PIECE_ADDED = 'official_piece.added',
    OFFICIAL_PIECE_MINOR_VERSION_ADDED = 'official_piece.minor_version.added',
    OFFICIAL_PIECE_PATCH_VERSION_ADDED = 'official_piece.patch_version.added',
}

const BaseAuditEventProps = {
    ...BaseModelSchema,
    platformId: z.string(),
    projectId: z.string().optional(),
    projectDisplayName: z.string().optional(),
    userId: z.string().optional(),
    userEmail: z.string().optional(),
    ip: z.string().optional(),
}

const ConnectionEventData = z.object({
    connection: z.object({
        displayName: z.string(),
        externalId: z.string(),
        pieceName: z.string(),
        status: z.string(),
        type: z.string(),
        id: z.string(),
        created: DateOrString,
        updated: DateOrString,
    }),
    project: z.object({
        displayName: z.string(),
    }).optional(),
})

export const ConnectionEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.CONNECTION_DELETED),
        z.literal(ApplicationEventName.CONNECTION_UPSERTED),
    ]),
    data: ConnectionEventData,
})
export type ConnectionEvent = z.infer<typeof ConnectionEvent>

export const ConnectionUpsertedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.CONNECTION_UPSERTED),
    data: ConnectionEventData,
})
export type ConnectionUpsertedEvent = z.infer<typeof ConnectionUpsertedEvent>

export const ConnectionDeletedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.CONNECTION_DELETED),
    data: ConnectionEventData,
})
export type ConnectionDeletedEvent = z.infer<typeof ConnectionDeletedEvent>

const AgentEventData = z.object({
    agent: z.object({
        id: z.string(),
        displayName: z.string(),
        publishedDigest: z.string().optional(),
        publishedToolNames: z.array(z.string()).optional(),
    }),
})

export enum AgentActionKind {
    PIECE = 'PIECE',
    FLOW = 'FLOW',
}

export enum AgentActionOutcome {
    SUCCEEDED = 'SUCCEEDED',
    FAILED = 'FAILED',
}

const AgentActionEventData = z.object({
    source: z.enum(AgentRunSource),
    conversation: z.object({
        id: z.string(),
        source: z.enum(AgentRunSource),
    }).optional(),
    agent: z.object({
        id: z.string(),
        displayName: z.string().optional(),
    }).optional(),
    flow: z.object({
        id: z.string(),
        runId: z.string(),
    }).optional(),
    action: z.discriminatedUnion('kind', [
        z.object({
            kind: z.literal(AgentActionKind.PIECE),
            pieceName: z.string(),
            pieceDisplayName: z.string(),
            actionName: z.string(),
            displayName: z.string(),
        }),
        z.object({
            kind: z.literal(AgentActionKind.FLOW),
            flowId: z.string(),
            displayName: z.string(),
        }),
    ]),
    outcome: z.enum(AgentActionOutcome).optional(),
    connection: z.object({
        externalId: z.string(),
        label: z.string().optional(),
    }).optional(),
})

export const AgentActionExecutedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.AGENT_ACTION_EXECUTED),
    data: AgentActionEventData,
})
export type AgentActionExecutedEvent = z.infer<typeof AgentActionExecutedEvent>

export const AgentAuditEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.AGENT_CREATED),
        z.literal(ApplicationEventName.AGENT_UPDATED),
        z.literal(ApplicationEventName.AGENT_DELETED),
        z.literal(ApplicationEventName.AGENT_PUBLISHED),
        z.literal(ApplicationEventName.AGENT_UNPUBLISHED),
    ]),
    data: AgentEventData,
})
export type AgentAuditEvent = z.infer<typeof AgentAuditEvent>

const VariableEventData = z.object({
    variable: z.object({
        id: z.string(),
        name: z.string(),
        created: DateOrString,
        updated: DateOrString,
    }),
    project: z.object({
        displayName: z.string(),
    }).optional(),
})

export const VariableEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.VARIABLE_UPSERTED),
        z.literal(ApplicationEventName.VARIABLE_DELETED),
        z.literal(ApplicationEventName.VARIABLE_VALUE_REVEALED),
    ]),
    data: VariableEventData,
})
export type VariableEvent = z.infer<typeof VariableEvent>

export const VariableUpsertedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.VARIABLE_UPSERTED),
    data: VariableEventData,
})
export type VariableUpsertedEvent = z.infer<typeof VariableUpsertedEvent>

export const VariableDeletedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.VARIABLE_DELETED),
    data: VariableEventData,
})
export type VariableDeletedEvent = z.infer<typeof VariableDeletedEvent>

export const VariableValueRevealedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.VARIABLE_VALUE_REVEALED),
    data: VariableEventData,
})
export type VariableValueRevealedEvent = z.infer<typeof VariableValueRevealedEvent>

const FolderEventData = z.object({
    folder: Folder.pick({ id: true, displayName: true, created: true, updated: true }),
    project: z.object({
        displayName: z.string(),
    }).optional(),
})

export const FolderEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.FOLDER_UPDATED),
        z.literal(ApplicationEventName.FOLDER_CREATED),
        z.literal(ApplicationEventName.FOLDER_DELETED),
    ]),
    data: FolderEventData,
})

export type FolderEvent = z.infer<typeof FolderEvent>

export const FolderCreatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FOLDER_CREATED),
    data: FolderEventData,
})
export type FolderCreatedEvent = z.infer<typeof FolderCreatedEvent>

export const FolderUpdatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FOLDER_UPDATED),
    data: FolderEventData,
})
export type FolderUpdatedEvent = z.infer<typeof FolderUpdatedEvent>

export const FolderDeletedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FOLDER_DELETED),
    data: FolderEventData,
})
export type FolderDeletedEvent = z.infer<typeof FolderDeletedEvent>

const FlowRunEventData = z.object({
    flowRun: z.object({
        id: z.string(),
        startTime: z.string().nullish(),
        finishTime: z.string().nullish(),
        duration: z.number().optional(),
        triggeredBy: z.string().optional(),
        environment: z.string(),
        flowId: z.string(),
        flowVersionId: z.string(),
        stepNameToTest: z.string().nullish(),
        flowDisplayName: z.string().optional(),
        status: z.string(),
    }),
    project: z.object({
        displayName: z.string(),
    }).optional(),
})

export const FlowRunEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.FLOW_RUN_STARTED),
        z.literal(ApplicationEventName.FLOW_RUN_FINISHED),
        z.literal(ApplicationEventName.FLOW_RUN_RESUMED),
        z.literal(ApplicationEventName.FLOW_RUN_RETRIED),
    ]),
    data: FlowRunEventData,
})
export type FlowRunEvent = z.infer<typeof FlowRunEvent>

export const FlowRunStartedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_RUN_STARTED),
    data: FlowRunEventData,
})
export type FlowRunStartedEvent = z.infer<typeof FlowRunStartedEvent>

export const FlowRunFinishedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_RUN_FINISHED),
    data: FlowRunEventData,
})
export type FlowRunFinishedEvent = z.infer<typeof FlowRunFinishedEvent>

export const FlowRunRetriedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_RUN_RETRIED),
    data: FlowRunEventData,
})
export type FlowRunRetriedEvent = z.infer<typeof FlowRunRetriedEvent>

export const FlowCreatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_CREATED),
    data: z.object({
        flow: Flow.pick({ id: true, externalId: true, created: true, updated: true }),
        project: z.object({
            displayName: z.string(),
            externalId: Nullable(z.string()),
        }).optional(),
    }),
})

export type FlowCreatedEvent = z.infer<typeof FlowCreatedEvent>

export const FlowDeletedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_DELETED),
    data: z.object({
        flow: Flow.pick({ id: true, externalId: true, created: true, updated: true }),
        flowVersion: FlowVersion.pick({
            id: true,
            displayName: true,
            flowId: true,
            created: true,
            updated: true,
        }),
        project: z.object({
            displayName: z.string(),
            externalId: Nullable(z.string()),
        }).optional(),
    }),
})

export type FlowDeletedEvent = z.infer<typeof FlowDeletedEvent>

export const FlowUpdatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_UPDATED),
    data: z.object({
        flow: Flow.pick({ id: true, externalId: true, created: true, updated: true }),
        flowVersion: FlowVersion.pick({
            id: true,
            displayName: true,
            flowId: true,
            created: true,
            updated: true,
        }),
        request: FlowOperationRequest,
        reason: z.string().optional(),
        project: z.object({
            displayName: z.string(),
            externalId: Nullable(z.string()),
        }).optional(),
    }),
})

export type FlowUpdatedEvent = z.infer<typeof FlowUpdatedEvent>

export const FlowPiecesUpgradedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_PIECES_UPGRADED),
    data: z.object({
        flowId: z.string(),
        flowVersionId: z.string(),
        steps: z.array(z.object({
            stepName: z.string(),
            actionOrTriggerName: z.string(),
            decision: z.enum(['UPGRADED', 'KEPT']),
            prevVersion: z.string(),
            newVersion: Nullable(z.string()),
        })),
    }),
})

export type FlowPiecesUpgradedEvent = z.infer<typeof FlowPiecesUpgradedEvent>

export const FlowPiecesRevertedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_PIECES_REVERTED),
    data: z.object({
        flowId: z.string(),
        flowVersionId: z.string(),
        steps: z.array(z.object({
            stepName: z.string(),
            actionOrTriggerName: z.string(),
            prevVersion: z.string(),
            newVersion: z.string(),
        })),
    }),
})

export type FlowPiecesRevertedEvent = z.infer<typeof FlowPiecesRevertedEvent>

const FlowLifecycleEventData = z.object({
    flow: Flow.pick({ id: true, externalId: true, created: true, updated: true }),
    flowVersion: FlowVersion.pick({
        id: true,
        displayName: true,
        flowId: true,
        created: true,
        updated: true,
    }),
    project: z.object({
        displayName: z.string(),
        externalId: Nullable(z.string()),
    }).optional(),
})

export const FlowPublishedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_PUBLISHED),
    data: FlowLifecycleEventData,
})

export type FlowPublishedEvent = z.infer<typeof FlowPublishedEvent>

export const FlowActivatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_ACTIVATED),
    data: FlowLifecycleEventData,
})

export type FlowActivatedEvent = z.infer<typeof FlowActivatedEvent>

export const FlowDeactivatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.FLOW_DEACTIVATED),
    data: FlowLifecycleEventData,
})

export type FlowDeactivatedEvent = z.infer<typeof FlowDeactivatedEvent>

const AuthenticationEventData = z.object({
    user: UserMeta.optional(),
})

export const AuthenticationEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.USER_PASSWORD_RESET),
        z.literal(ApplicationEventName.USER_EMAIL_VERIFIED),
    ]),
    data: AuthenticationEventData,
})

export type AuthenticationEvent = z.infer<typeof AuthenticationEvent>

export const UserSignedInEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.USER_SIGNED_IN),
    data: AuthenticationEventData.extend({
        method: z.enum(UserIdentityProvider).optional(),
    }),
})
export type UserSignedInEvent = z.infer<typeof UserSignedInEvent>

export const UserPasswordResetEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.USER_PASSWORD_RESET),
    data: AuthenticationEventData,
})
export type UserPasswordResetEvent = z.infer<typeof UserPasswordResetEvent>

export const UserEmailVerifiedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.USER_EMAIL_VERIFIED),
    data: AuthenticationEventData,
})
export type UserEmailVerifiedEvent = z.infer<typeof UserEmailVerifiedEvent>

export const UserEmailChangedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.USER_EMAIL_CHANGED),
    data: AuthenticationEventData.extend({
        previousEmail: z.string(),
        newEmail: z.string(),
    }),
})
export type UserEmailChangedEvent = z.infer<typeof UserEmailChangedEvent>

export const SignUpEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.USER_SIGNED_UP),
    data: z.object({
        source: z.union([
            z.literal('credentials'),
            z.literal('sso'),
            z.literal('managed'),
        ]).optional(),
        method: z.enum(UserIdentityProvider).optional(),
        user: UserMeta.optional(),
    }),
})
export type SignUpEvent = z.infer<typeof SignUpEvent>

export const SigningKeyEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([z.literal(ApplicationEventName.SIGNING_KEY_CREATED)]),
    data: z.object({
        signingKey: SigningKey.pick({
            id: true,
            created: true,
            updated: true,
            displayName: true,
        }),
    }),
})

export type SigningKeyEvent = z.infer<typeof SigningKeyEvent>

export const AuditLogRetentionUpdatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.AUDIT_LOG_RETENTION_UPDATED),
    data: z.object({
        previousRetentionDays: z.number().nullable(),
        retentionDays: z.number().nullable(),
        instanceLimitDays: z.number().nullable(),
    }),
})

export type AuditLogRetentionUpdatedEvent = z.infer<typeof AuditLogRetentionUpdatedEvent>

export const UpgradeNoteStatusUpdatedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.UPGRADE_NOTE_STATUS_UPDATED),
    data: z.object({
        noteId: z.string(),
        previousStatus: z.enum(UpgradeNoteStatus).nullable(),
        status: z.enum(UpgradeNoteStatus).nullable(),
        note: z.string().nullable(),
    }),
})

export type UpgradeNoteStatusUpdatedEvent = z.infer<typeof UpgradeNoteStatusUpdatedEvent>

export const AuthenticationSettingEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.EMAIL_SIGN_IN_ENABLED),
        z.literal(ApplicationEventName.EMAIL_SIGN_IN_DISABLED),
        z.literal(ApplicationEventName.GOOGLE_SIGN_IN_ENABLED),
        z.literal(ApplicationEventName.GOOGLE_SIGN_IN_DISABLED),
        z.literal(ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_ENABLED),
        z.literal(ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_DISABLED),
        z.literal(ApplicationEventName.SAML_CONNECTED),
        z.literal(ApplicationEventName.SAML_CONNECTION_REPLACED),
        z.literal(ApplicationEventName.SSO_DISABLED),
        z.literal(ApplicationEventName.SAML_ENABLED),
        z.literal(ApplicationEventName.SAML_SETUP_REMOVED),
    ]),
    data: z.object({}),
})

export type AuthenticationSettingEvent = z.infer<typeof AuthenticationSettingEvent>

export const AuthenticationDomainEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.ALLOWED_DOMAIN_ADDED),
        z.literal(ApplicationEventName.ALLOWED_DOMAIN_REMOVED),
        z.literal(ApplicationEventName.SSO_DOMAIN_ADDED),
        z.literal(ApplicationEventName.SSO_DOMAIN_VERIFIED),
        z.literal(ApplicationEventName.SSO_DOMAIN_VERIFICATION_CANCELLED),
        z.literal(ApplicationEventName.SSO_DOMAIN_REMOVED),
        z.literal(ApplicationEventName.SSO_DOMAIN_EXPIRED),
    ]),
    data: z.object({
        domain: z.string(),
    }),
})

export type AuthenticationDomainEvent = z.infer<typeof AuthenticationDomainEvent>

export const ProjectRoleEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.PROJECT_ROLE_CREATED),
        z.literal(ApplicationEventName.PROJECT_ROLE_UPDATED),
        z.literal(ApplicationEventName.PROJECT_ROLE_DELETED),
    ]),
    data: z.object({
        projectRole: zMini.pick(ProjectRole, {
            id: true,
            created: true,
            updated: true,
            name: true,
            permissions: true,
            platformId: true,
        }),
    }),
})

export type ProjectRoleEvent = z.infer<typeof ProjectRoleEvent>

export const UserInvitationEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.USER_INVITATION_SENT),
        z.literal(ApplicationEventName.USER_INVITATION_ACCEPTED),
        z.literal(ApplicationEventName.USER_INVITATION_DELETED),
    ]),
    data: z.object({
        invitation: zMini.pick(UserInvitation, {
            id: true,
            email: true,
            type: true,
            platformRole: true,
            projectId: true,
        }),
        projectRole: Nullable(zMini.pick(ProjectRole, {
            id: true,
            name: true,
        })),
    }),
})

export type UserInvitationEvent = z.infer<typeof UserInvitationEvent>

export const ProjectReleaseEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.PROJECT_RELEASE_CREATED),
    data: z.object({
        release: z.object({
            name: z.string(),
            description: Nullable(z.string()),
            type: z.string(),
            projectId: z.string(),
            importedByUser: z.object({
                id: z.string(),
                email: z.string(),
                firstName: z.string(),
                status: z.string(),
                externalId: Nullable(z.string()),
                platformId: Nullable(z.string()),
                platformRole: z.string(),
                lastName: z.string(),
                created: DateOrString,
                updated: DateOrString,
                lastActiveDate: Nullable(z.string()),
                imageUrl: Nullable(z.string()),
            }).optional(),
        }),
    }),
})

export type ProjectReleaseEvent = z.infer<typeof ProjectReleaseEvent>

export const ProjectReplacedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.PROJECT_REPLACED),
    data: z.object({
        sourceActivepiecesVersion: z.string(),
        applied: z.object({
            flowsCreated: z.number(),
            flowsUpdated: z.number(),
            flowsDeleted: z.number(),
            flowsUnchanged: z.number(),
            tablesCreated: z.number(),
            tablesUpdated: z.number(),
            tablesDeleted: z.number(),
            tablesUnchanged: z.number(),
            foldersCreated: z.number(),
            foldersUpdated: z.number(),
            foldersDeleted: z.number(),
            foldersUnchanged: z.number(),
            connectionsCreated: z.number(),
            connectionsUpdated: z.number(),
            connectionsUnchanged: z.number(),
        }),
        failedCount: z.number(),
        outcome: z.enum(['SUCCESS', 'PARTIAL_FAILURE']),
        durationMs: z.number(),
    }),
})

export type ProjectReplacedEvent = z.infer<typeof ProjectReplacedEvent>

export const FlowApprovalEvent = z.object({
    ...BaseAuditEventProps,
    action: z.union([
        z.literal(ApplicationEventName.FLOW_APPROVAL_REQUESTED),
        z.literal(ApplicationEventName.FLOW_APPROVAL_GRANTED),
        z.literal(ApplicationEventName.FLOW_APPROVAL_REJECTED),
        z.literal(ApplicationEventName.FLOW_APPROVAL_WITHDRAWN),
    ]),
    data: z.object({
        approvalRequestId: z.string(),
        flowId: z.string(),
        flowVersionId: z.string(),
        flowDisplayName: z.optional(z.string()),
        rejectionReason: z.optional(Nullable(z.string())),
    }),
})
export type FlowApprovalEvent = z.infer<typeof FlowApprovalEvent>

export const PieceChangeType = z.enum(['new', 'minor', 'patch'])
export type PieceChangeType = z.infer<typeof PieceChangeType>

export const OfficialPieceEventData = z.object({
    piece: z.object({
        name: z.string(),
        displayName: z.string(),
        version: z.string(),
        previousVersion: Nullable(z.string()),
        changeType: PieceChangeType,
        pieceType: z.enum(['OFFICIAL', 'CUSTOM']),
        minimumSupportedRelease: Nullable(z.string()),
        maximumSupportedRelease: Nullable(z.string()),
        deprecated: z.boolean(),
    }),
})
export type OfficialPieceEventData = z.infer<typeof OfficialPieceEventData>

export const OfficialPieceAddedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.OFFICIAL_PIECE_ADDED),
    data: OfficialPieceEventData,
})
export type OfficialPieceAddedEvent = z.infer<typeof OfficialPieceAddedEvent>

export const OfficialPieceMinorVersionAddedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.OFFICIAL_PIECE_MINOR_VERSION_ADDED),
    data: OfficialPieceEventData,
})
export type OfficialPieceMinorVersionAddedEvent = z.infer<typeof OfficialPieceMinorVersionAddedEvent>

export const OfficialPiecePatchVersionAddedEvent = z.object({
    ...BaseAuditEventProps,
    action: z.literal(ApplicationEventName.OFFICIAL_PIECE_PATCH_VERSION_ADDED),
    data: OfficialPieceEventData,
})
export type OfficialPiecePatchVersionAddedEvent = z.infer<typeof OfficialPiecePatchVersionAddedEvent>

export type OfficialPieceEvent = OfficialPieceAddedEvent | OfficialPieceMinorVersionAddedEvent | OfficialPiecePatchVersionAddedEvent

export const ApplicationEvent = z.union([
    AgentAuditEvent,
    AgentActionExecutedEvent,
    ConnectionEvent,
    VariableEvent,
    FlowCreatedEvent,
    FlowDeletedEvent,
    FlowUpdatedEvent,
    FlowPiecesUpgradedEvent,
    FlowPiecesRevertedEvent,
    FlowPublishedEvent,
    FlowActivatedEvent,
    FlowDeactivatedEvent,
    FlowRunEvent,
    AuthenticationEvent,
    UserSignedInEvent,
    UserEmailChangedEvent,
    FolderEvent,
    SignUpEvent,
    SigningKeyEvent,
    AuditLogRetentionUpdatedEvent,
    UpgradeNoteStatusUpdatedEvent,
    AuthenticationSettingEvent,
    AuthenticationDomainEvent,
    ProjectRoleEvent,
    UserInvitationEvent,
    ProjectReleaseEvent,
    ProjectReplacedEvent,
    FlowApprovalEvent,
    OfficialPieceAddedEvent,
    OfficialPieceMinorVersionAddedEvent,
    OfficialPiecePatchVersionAddedEvent,
])

export type ApplicationEvent = z.infer<typeof ApplicationEvent>

export function summarizeApplicationEvent(event: ApplicationEvent) {
    switch (event.action) {
        case ApplicationEventName.FLOW_UPDATED: {
            const details = convertUpdateActionToDetails(event)
            return `${details}${isNil(event.data.reason) ? '' : ` Reason: ${event.data.reason}`}`
        }
        case ApplicationEventName.FLOW_RUN_STARTED:
            return `Flow run ${event.data.flowRun.id} is started`
        case ApplicationEventName.FLOW_RUN_FINISHED: {
            return `Flow run ${event.data.flowRun.id} is finished`
        }
        case ApplicationEventName.FLOW_RUN_RESUMED: {
            return `Flow run ${event.data.flowRun.id} is resumed`
        }
        case ApplicationEventName.FLOW_RUN_RETRIED: {
            return `Flow run ${event.data.flowRun.id} is retried from a failed step`
        }
        case ApplicationEventName.FLOW_CREATED:
            return `Flow ${event.data.flow.id} is created`
        case ApplicationEventName.FLOW_PIECES_UPGRADED: {
            const upgradedCount = event.data.steps.filter((step) => step.decision === 'UPGRADED').length
            const keptCount = event.data.steps.length - upgradedCount
            return `Flow ${event.data.flowId} piece versions upgraded (${upgradedCount} upgraded, ${keptCount} kept)`
        }
        case ApplicationEventName.FLOW_PIECES_REVERTED:
            return `Flow ${event.data.flowId} piece versions reverted (${event.data.steps.length} steps)`
        case ApplicationEventName.FLOW_DELETED:
            return `Flow ${event.data.flow.id} (${event.data.flowVersion.displayName}) is deleted`
        case ApplicationEventName.FLOW_PUBLISHED:
            return `Flow "${event.data.flowVersion.displayName}" was published`
        case ApplicationEventName.FLOW_ACTIVATED:
            return `Flow "${event.data.flowVersion.displayName}" was activated`
        case ApplicationEventName.FLOW_DEACTIVATED:
            return `Flow "${event.data.flowVersion.displayName}" was deactivated`
        case ApplicationEventName.FOLDER_CREATED:
            return `${event.data.folder.displayName} is created`
        case ApplicationEventName.FOLDER_UPDATED:
            return `${event.data.folder.displayName} is updated`
        case ApplicationEventName.FOLDER_DELETED:
            return `${event.data.folder.displayName} is deleted`
        case ApplicationEventName.CONNECTION_UPSERTED:
            return `${event.data.connection.displayName} (${event.data.connection.externalId}) is updated`
        case ApplicationEventName.CONNECTION_DELETED:
            return `${event.data.connection.displayName} (${event.data.connection.externalId}) is deleted`
        case ApplicationEventName.AGENT_CREATED:
            return `Agent ${event.data.agent.displayName} is created`
        case ApplicationEventName.AGENT_UPDATED:
            return `Agent ${event.data.agent.displayName} is updated`
        case ApplicationEventName.AGENT_DELETED:
            return `Agent ${event.data.agent.displayName} is deleted`
        case ApplicationEventName.AGENT_PUBLISHED:
            return `Agent ${event.data.agent.displayName} is published`
        case ApplicationEventName.AGENT_UNPUBLISHED:
            return `Agent ${event.data.agent.displayName} is taken offline`
        case ApplicationEventName.AGENT_ACTION_EXECUTED: {
            const who = event.data.agent?.displayName ?? 'An agent'
            const what = event.data.action.kind === AgentActionKind.FLOW
                ? `the flow ${event.data.action.displayName}`
                : `${event.data.action.pieceDisplayName}: ${event.data.action.displayName}`
            const verb = event.data.outcome === AgentActionOutcome.FAILED ? 'tried to run' : 'ran'
            return `${who} ${verb} ${what}`
        }
        case ApplicationEventName.VARIABLE_UPSERTED:
            return `Variable ${event.data.variable.name} is created or updated`
        case ApplicationEventName.VARIABLE_DELETED:
            return `Variable ${event.data.variable.name} is deleted`
        case ApplicationEventName.VARIABLE_VALUE_REVEALED:
            return `Variable ${event.data.variable.name} value was revealed`
        case ApplicationEventName.USER_SIGNED_IN:
            return `User ${event.userEmail} signed in${describeMethod(event.data.method)}`
        case ApplicationEventName.USER_PASSWORD_RESET:
            return `User ${event.userEmail} reset password`
        case ApplicationEventName.USER_EMAIL_VERIFIED:
            return `User ${event.userEmail} verified email`
        case ApplicationEventName.USER_EMAIL_CHANGED:
            return `User changed their email from ${event.data.previousEmail} to ${event.data.newEmail}`
        case ApplicationEventName.USER_SIGNED_UP:
            return summarizeSignUp(event)
        case ApplicationEventName.SIGNING_KEY_CREATED:
            return `${event.data.signingKey.displayName} is created`
        case ApplicationEventName.AUDIT_LOG_RETENTION_UPDATED: {
            const { previousRetentionDays, retentionDays, instanceLimitDays } = event.data
            const previous = describeAuditLogRetention({ days: previousRetentionDays, instanceLimitDays })
            const next = describeAuditLogRetention({ days: retentionDays, instanceLimitDays })
            return `Audit log retention changed from ${previous} to ${next}`
        }
        case ApplicationEventName.UPGRADE_NOTE_STATUS_UPDATED:
            return `Upgrade note ${event.data.noteId} marked ${event.data.status ?? 'open'}${isNil(event.data.previousStatus) ? '' : ` (was ${event.data.previousStatus})`}`
        case ApplicationEventName.EMAIL_SIGN_IN_ENABLED:
            return 'Email and password sign-in turned on'
        case ApplicationEventName.EMAIL_SIGN_IN_DISABLED:
            return 'Email and password sign-in turned off'
        case ApplicationEventName.GOOGLE_SIGN_IN_ENABLED:
            return 'Google sign-in turned on'
        case ApplicationEventName.GOOGLE_SIGN_IN_DISABLED:
            return 'Google sign-in turned off'
        case ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_ENABLED:
            return 'Only allowed email domains can join or sign in with email and password'
        case ApplicationEventName.ALLOWED_DOMAIN_ENFORCEMENT_DISABLED:
            return 'Any email domain can join or sign in with email and password'
        case ApplicationEventName.ALLOWED_DOMAIN_ADDED:
            return `${event.data.domain} added to allowed email domains`
        case ApplicationEventName.ALLOWED_DOMAIN_REMOVED:
            return `${event.data.domain} removed from allowed email domains`
        case ApplicationEventName.SSO_DOMAIN_ADDED:
            return `${event.data.domain} added, waiting for DNS verification`
        case ApplicationEventName.SSO_DOMAIN_VERIFIED:
            return `${event.data.domain} verified`
        case ApplicationEventName.SSO_DOMAIN_VERIFICATION_CANCELLED:
            return `Verification of ${event.data.domain} cancelled`
        case ApplicationEventName.SSO_DOMAIN_REMOVED:
            return `${event.data.domain} removed`
        case ApplicationEventName.SSO_DOMAIN_EXPIRED:
            return `${event.data.domain} removed because it was not verified in time`
        case ApplicationEventName.SAML_CONNECTED:
            return 'SAML identity provider connected'
        case ApplicationEventName.SAML_CONNECTION_REPLACED:
            return 'SAML identity provider connection replaced'
        case ApplicationEventName.SSO_DISABLED:
            return 'Single sign-on turned off'
        case ApplicationEventName.SAML_ENABLED:
            return 'Single sign-on turned on'
        case ApplicationEventName.SAML_SETUP_REMOVED:
            return 'SAML setup deleted'
        case ApplicationEventName.USER_INVITATION_SENT:
            return `Invited ${event.data.invitation.email}`
        case ApplicationEventName.USER_INVITATION_ACCEPTED:
            return `${event.data.invitation.email} accepted the invitation`
        case ApplicationEventName.USER_INVITATION_DELETED:
            return `Deleted the invitation for ${event.data.invitation.email}`
        case ApplicationEventName.PROJECT_ROLE_CREATED:
            return `${event.data.projectRole.name} is created`
        case ApplicationEventName.PROJECT_ROLE_UPDATED:
            return `${event.data.projectRole.name} is updated`
        case ApplicationEventName.PROJECT_ROLE_DELETED:
            return `${event.data.projectRole.name} is deleted`
        case ApplicationEventName.PROJECT_RELEASE_CREATED:
            return `${event.data.release.name} is created`
        case ApplicationEventName.PROJECT_REPLACED: {
            const { applied, failedCount, outcome, durationMs } = event.data
            const totals = applied.flowsCreated + applied.flowsUpdated + applied.flowsDeleted
                + applied.tablesCreated + applied.tablesUpdated + applied.tablesDeleted
                + applied.foldersCreated + applied.foldersUpdated + applied.foldersDeleted
            return `Project replace ${outcome.toLowerCase()} in ${durationMs}ms (${totals} changes, ${failedCount} failed)`
        }
        case ApplicationEventName.FLOW_APPROVAL_REQUESTED:
            return `Approval requested for flow ${event.data.flowDisplayName ?? event.data.flowId}`
        case ApplicationEventName.FLOW_APPROVAL_GRANTED:
            return `Approval granted for flow ${event.data.flowDisplayName ?? event.data.flowId}`
        case ApplicationEventName.FLOW_APPROVAL_REJECTED:
            return `Approval rejected for flow ${event.data.flowDisplayName ?? event.data.flowId}${event.data['rejectionReason'] ? ` (${event.data['rejectionReason']})` : ''}`
        case ApplicationEventName.FLOW_APPROVAL_WITHDRAWN:
            return `Approval request withdrawn for flow ${event.data.flowDisplayName ?? event.data.flowId}`
        case ApplicationEventName.OFFICIAL_PIECE_ADDED:
            return `Piece ${event.data.piece.displayName} added`
        case ApplicationEventName.OFFICIAL_PIECE_MINOR_VERSION_ADDED:
        case ApplicationEventName.OFFICIAL_PIECE_PATCH_VERSION_ADDED:
            return `Piece ${event.data.piece.displayName} updated ${event.data.piece.previousVersion} → ${event.data.piece.version}`
    }
}

function convertUpdateActionToDetails(event: FlowUpdatedEvent) {
    switch (event.data.request.type) {
        case FlowOperationType.ADD_ACTION:
            return `Added action "${event.data.request.request.action.displayName}" to "${event.data.flowVersion.displayName}" Flow.`
        case FlowOperationType.UPDATE_ACTION:
            return `Updated action "${event.data.request.request.displayName}" in "${event.data.flowVersion.displayName}" Flow.`
        case FlowOperationType.DELETE_ACTION:
        {
            const request = event.data.request.request
            const names = request.names
            return `Deleted actions "${names.join(', ')}" from "${event.data.flowVersion.displayName}" Flow.`
        }
        case FlowOperationType.CHANGE_NAME:
            return `Renamed flow "${event.data.flowVersion.displayName}" to "${event.data.request.request.displayName}".`
        case FlowOperationType.LOCK_AND_PUBLISH:
            return `Locked and published flow "${event.data.flowVersion.displayName}" Flow.`
        case FlowOperationType.USE_AS_DRAFT:
            return `Unlocked and unpublished flow "${event.data.flowVersion.displayName}" Flow.`
        case FlowOperationType.MOVE_ACTION:
            return `Moved action "${event.data.request.request.name}" to after "${event.data.request.request.newParentStep}".`
        case FlowOperationType.LOCK_FLOW:
            return `Locked flow "${event.data.flowVersion.displayName}" Flow.`
        case FlowOperationType.CHANGE_STATUS:
            return `Changed status of flow "${event.data.flowVersion.displayName}" Flow to "${event.data.request.request.status}".`
        case FlowOperationType.DUPLICATE_ACTION:
            return `Duplicated action "${event.data.request.request.stepName}" in "${event.data.flowVersion.displayName}" Flow.`
        case FlowOperationType.IMPORT_FLOW:
            return `Imported flow in "${event.data.request.request.displayName}" Flow.`
        case FlowOperationType.UPDATE_TRIGGER:
            return `Updated trigger in "${event.data.flowVersion.displayName}" Flow to "${event.data.request.request.displayName}".`
        case FlowOperationType.CHANGE_FOLDER:
            return `Moved flow "${event.data.flowVersion.displayName}" to folder id ${event.data.request.request.folderId}.`
        case FlowOperationType.DELETE_BRANCH: {
            return `Deleted branch number ${
                event.data.request.request.branchIndex + 1
            } in flow "${event.data.flowVersion.displayName}" for the step "${
                event.data.request.request.stepName
            }".`
        }
        case FlowOperationType.SAVE_SAMPLE_DATA: {
            return `Saved sample data for step "${event.data.request.request.stepName}" in flow "${event.data.flowVersion.displayName}".`
        }
        case FlowOperationType.DUPLICATE_BRANCH: {
            return `Duplicated branch number ${
                event.data.request.request.branchIndex + 1
            } in flow "${event.data.flowVersion.displayName}" for the step "${
                event.data.request.request.stepName
            }".`
        }
        case FlowOperationType.ADD_BRANCH:
            return `Added branch number ${
                event.data.request.request.branchIndex + 1
            } in flow "${event.data.flowVersion.displayName}" for the step "${
                event.data.request.request.stepName
            }".`
        case FlowOperationType.SET_SKIP_ACTION:
        {
            const request = event.data.request.request
            const names = request.names
            return `Updated actions "${names.join(', ')}" in "${event.data.flowVersion.displayName}" Flow to skip.`
        }
        case FlowOperationType.UPDATE_METADATA:
            return `Updated metadata for flow "${event.data.flowVersion.displayName}".`
        case FlowOperationType.UPDATE_MINUTES_SAVED:
            return `Updated minutes saved for flow "${event.data.flowVersion.displayName}".`
        case FlowOperationType.UPDATE_OWNER:
            return `Updated owner for flow "${event.data.flowVersion.displayName}" to "${event.data.request.request.ownerId}".`
        case FlowOperationType.MOVE_BRANCH:
            return `Moved branch number ${
                event.data.request.request.sourceBranchIndex + 1
            } to ${
                event.data.request.request.targetBranchIndex + 1
            } in flow "${event.data.flowVersion.displayName}" for the step "${
                event.data.request.request.stepName
            }".`
        case FlowOperationType.ADD_NOTE:
            return `Added note to flow "${event.data.flowVersion.displayName}".`
        case FlowOperationType.UPDATE_NOTE:
            return `Updated note in flow "${event.data.flowVersion.displayName}".`
        case FlowOperationType.DELETE_NOTE:
            return `Deleted note in flow "${event.data.flowVersion.displayName}".`
        case FlowOperationType.UPDATE_SAMPLE_DATA_INFO:
            return `Updated sample data info for step "${event.data.request.request.stepName}" in flow "${event.data.flowVersion.displayName}".`
    }
}

function describeAuditLogRetention({ days, instanceLimitDays }: { days: number | null, instanceLimitDays: number | null }): string {
    if (!isNil(days)) {
        return describeAuditLogRetentionPeriod(days)
    }
    return isNil(instanceLimitDays) ? 'forever' : `the instance limit (${describeAuditLogRetentionPeriod(instanceLimitDays)})`
}

function describeAuditLogRetentionPeriod(days: number): string {
    if (days === 180) {
        return '6 months'
    }
    if (days === 365) {
        return '1 year'
    }
    return days === 1 ? '1 day' : `${days} days`
}

function summarizeSignUp(event: SignUpEvent): string {
    if (!isNil(event.data.method)) {
        return `User ${event.userEmail} signed up${describeMethod(event.data.method)}`
    }
    if (!isNil(event.data.source)) {
        return `User ${event.userEmail} signed up using email from ${event.data.source}`
    }
    return `User ${event.userEmail} signed up`
}

function describeMethod(method: UserIdentityProvider | undefined): string {
    return isNil(method) ? '' : ` with ${METHOD_PHRASE[method]}`
}

const METHOD_PHRASE: Record<UserIdentityProvider, string> = {
    [UserIdentityProvider.EMAIL]: 'email',
    [UserIdentityProvider.GOOGLE]: 'Google',
    [UserIdentityProvider.SAML]: 'SAML',
    [UserIdentityProvider.JWT]: 'JWT',
}

export const AUDIT_LOG_RETENTION_MIN_DAYS = 30
export const AUDIT_LOG_RETENTION_MAX_DAYS = 3650
export const AUDIT_LOG_RETENTION_BACKLOG_GRACE_DAYS = 2

export type AgentActionRef = z.infer<typeof AgentActionEventData>['action']

export * from './mock-event-builder'
