import { isDeepStrictEqual } from 'node:util'
import { ActivepiecesError, AdminChangeText, ErrorCode, isNil, tryCatch } from '@activepieces/core-utils'
import { isPieceVisible, PieceSelectionMode, PieceSet, PieceType, UpdatePieceSetRequestBody } from '@activepieces/shared'
import { FastifyBaseLogger } from 'fastify'
import { In, IsNull } from 'typeorm'
import { pieceSetRepo, pieceSetService } from '../../../ee/pieces/piece-set/piece-set.service'
import { pieceMetadataService, pieceRepos } from '../../../pieces/metadata/piece-metadata-service'
import { projectRepo } from '../../../project/project-repo'
import { AdminChangeRefusal, AdminChangeTemplate, DescribeInput, kit } from './admin-change-kit'

const { k, text, row, group, summary, value } = kit
const PAGE = '/platform/pieces/piece-sets'

async function setOf({ platformId, params }: DescribeInput): Promise<{ set: PieceSet, names: { set: string } }> {
    const set = await kit.found(pieceSetRepo().findOneBy({ id: params.id, platformId }), 'PieceSet')
    return { set, names: { set: set.name } }
}

async function projectsOn({ platformId, pieceSetId }: { platformId: string, pieceSetId: string }): Promise<number> {
    return projectRepo().countBy({ platformId, pieceSetId, deleted: IsNull() })
}

function sameActions(a: string[] | undefined, b: string[] | undefined): boolean {
    return isNil(a) || isNil(b) ? a === b : a.length === b.length && a.every((name) => b.includes(name))
}

function actionsRow(label: AdminChangeText, before: string[] | undefined, after: string[] | undefined) {
    if (sameActions(before, after)) {
        return null
    }
    const to = actionCount(after)
    const from = actionCount(before)
    return row(label, from, isDeepStrictEqual(from, to) && !isNil(after) ? value.label(k.valueSwappedActions, { count: after.length }) : to)
}

function piecesFor(mode: PieceSelectionMode) {
    return value.label(mode === PieceSelectionMode.INCLUDE_ALL ? k.valueShown : k.valueHidden)
}

function actionCount(selected: string[] | undefined) {
    return isNil(selected) ? value.label(k.valueAllActions) : value.label(k.valueSomeActions, { count: selected.length })
}

async function inUseRefusal({ error, id, platformId, log }: { error: Error, id: string, platformId: string, log: FastifyBaseLogger }): Promise<Error> {
    if (!(error instanceof ActivepiecesError) || error.error.code !== ErrorCode.VALIDATION) {
        return error
    }
    const piece = await kit.found(pieceRepos().findOneBy({ id }), 'piece')
    const flows = await pieceMetadataService(log).flowsUsing({ pieceName: piece.name, platformId })
    return new AdminChangeRefusal(error.error.params.message, text(k.blockedInUse, { count: flows.length }))
}

export const pieceTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/piece-sets': async ({ body }) => {
        const names = { set: String(body.name) }
        return summary({ risk: 'access', page: PAGE, verb: text(k.verbCreate), headline: text(k.createPieceSet, names), done: text(k.createdPieceSet, names), consequences: [text(k.allowsEverything)] })
    },
    'POST /api/v1/piece-sets/:id': async (input) => {
        const { set, names } = await setOf(input)
        const request = input.body as UpdatePieceSetRequestBody
        const after = pieceSetService(input.log).nextConfigOrThrow({ current: set.config, request })
        const pieces = await pieceMetadataService(input.log).list({ platformId: input.platformId, includeHidden: true })
        const flipped = (visibleNow: boolean) => pieces.filter((piece) => isPieceVisible({ pieces: set.config.pieces, name: piece.name }) !== visibleNow && isPieceVisible({ pieces: after.pieces, name: piece.name }) === visibleNow).map((piece) => piece.displayName)
        const nameOf = await kit.pieceNames(input)
        const componentRows = (label: string, before: Record<string, string[]>, next: Record<string, string[]>) => Object.keys(next).concat(Object.keys(before)).filter((piece, index, all) => all.indexOf(piece) === index)
            .map((piece) => actionsRow(text(label, { piece: nameOf(piece) }), before[piece], next[piece]))
        const required = (config: PieceSet['config']) => Object.entries(config.requiredActions.actions).flatMap(([piece, names]) => names.map((name) => `${config.requiredActions.mode}:${piece}:${name}`))
        const changed = group(undefined, [
            row(text(k.pieceSetName), value.text(set.name), kit.defined(request.name, value.text)),
            row(text(k.pieceSetKey), kit.defined(set.key ?? undefined, value.text), request.key === undefined ? undefined : isNil(request.key) || request.key.trim() === '' ? value.label(k.valueGeneratedKey) : value.text(request.key)),
            row(text(k.piecesAllowed), undefined, flipped(true).length > 0 ? kit.list(flipped(true)) : undefined),
            row(text(k.piecesHidden), undefined, flipped(false).length > 0 ? kit.list(flipped(false)) : undefined),
            row(text(k.newPieces), piecesFor(set.config.pieces.mode), piecesFor(after.pieces.mode)),
            ...componentRows(k.actionsIn, set.config.selectedActions, after.selectedActions),
            ...componentRows(k.triggersIn, set.config.selectedTriggers, after.selectedTriggers),
            actionsRow(text(k.requiredActions), required(set.config), required(after)),
        ])
        return summary({
            risk: 'access', page: PAGE, verb: text(k.verbSave), changes: true, groups: [changed],
            headline: text(k.changePieceSet, names), done: text(k.changedPieceSet, names),
            consequences: [text(k.projectsUseSet, { count: await projectsOn({ platformId: input.platformId, pieceSetId: set.id }) })],
        })
    },
    'DELETE /api/v1/piece-sets/:id': async (input) => {
        const { set, names } = await setOf(input)
        if (set.isDefault) {
            kit.refuse('Cannot delete the default piece set.')
        }
        const count = await projectsOn({ platformId: input.platformId, pieceSetId: set.id })
        return summary({ risk: 'destructive', page: PAGE, verb: text(k.verbDelete), warning: count > 0, headline: text(k.deletePieceSet, names), done: text(k.deletedPieceSet, names), consequences: [text(k.setProjectsMove, { count })] })
    },
    'POST /api/v1/piece-sets/:id/duplicate': async (input) => {
        const { names } = await setOf(input)
        const params = { ...names, name: String(input.body.name) }
        return summary({ risk: 'setting', page: PAGE, verb: text(k.verbCopy), headline: text(k.copyPieceSet, params), done: text(k.copiedPieceSet, params) })
    },
    'POST /api/v1/piece-sets/:id/projects': async (input) => {
        const { set, names } = await setOf(input)
        const ids = input.body.projectIds as string[]
        const projects = await projectRepo().findBy({ id: In(ids), platformId: input.platformId, deleted: IsNull() })
        if (projects.length !== new Set(ids).size) {
            kit.refuse('Some project ids are not projects on this platform. Read GET /v1/projects first and send only real ids.')
        }
        const moving = projects.filter((project) => project.pieceSetId !== set.id)
        const sets = await pieceSetRepo().findBy({ platformId: input.platformId })
        const setName = (id: string | null | undefined) => (sets.find((item) => item.id === id) ?? sets.find((item) => item.isDefault))?.name ?? set.name
        const counts = moving.reduce((acc, project) => acc.set(setName(project.pieceSetId), (acc.get(setName(project.pieceSetId)) ?? 0) + 1), new Map<string, number>())
        const params = { ...names, count: moving.length }
        return summary({
            risk: 'access', page: PAGE, verb: text(k.verbMove), changes: true,
            headline: text(k.assignPieceSet, params), done: text(k.assignedPieceSet, params),
            groups: [group(undefined, moving.length === 0 ? [] : [
                row(text(k.projects), undefined, kit.list(moving.map((project) => project.displayName))),
                row(text(k.nowOn), undefined, kit.list([...counts].map(([name, count]) => text(k.valueCountIn, { name, count })))),
            ])],
        })
    },
    'DELETE /api/v1/piece-sets/:id/projects/:projectId': async (input) => {
        const { set, names } = await setOf(input)
        const project = await kit.found(projectRepo().findOneBy({ id: input.params.projectId, platformId: input.platformId }), 'Project')
        if (set.isDefault || project.pieceSetId !== set.id) {
            kit.refuse(set.isDefault ? 'Cannot remove a project from the default piece set.' : 'Nothing would change: this project is not on that piece set. Tell the user.')
        }
        const params = { ...names, project: project.displayName }
        return summary({ risk: 'access', page: PAGE, verb: text(k.verbMove), headline: text(k.unassignPieceSet, params), done: text(k.unassignedPieceSet, params) })
    },
    'DELETE /api/v1/pieces/:id': async ({ platformId, params, log }) => {
        const { data: piece, error } = await tryCatch(() => pieceMetadataService(log).getDeletableOrThrow({ id: params.id, platformId }))
        if (error !== null) {
            throw await inUseRefusal({ error, id: params.id, platformId, log })
        }
        const versions = await pieceRepos().countBy({ name: piece.name, platformId, pieceType: PieceType.CUSTOM })
        const names = { piece: piece.displayName }
        return summary({ risk: 'destructive', page: '/platform/pieces', verb: text(k.verbDelete), warning: false, headline: text(k.deletePiece, names), done: text(k.deletedPiece, names), consequences: [text(k.pieceVersionsGone, { count: versions })] })
    },
}
