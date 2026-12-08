import { PieceSet, PieceType } from '@activepieces/shared'
import { IsNull } from 'typeorm'
import { pieceSetRepo } from '../../../ee/pieces/piece-set/piece-set.service'
import { pieceMetadataService, pieceRepos } from '../../../pieces/metadata/piece-metadata-service'
import { projectRepo } from '../../../project/project-repo'
import { AdminChangeTemplate, DescribeInput, kit } from './admin-change-kit'

const { k, text, summary } = kit
const PAGE = '/platform/pieces/piece-sets'

async function setOf({ platformId, params }: DescribeInput): Promise<{ set: PieceSet, names: { set: string } }> {
    const set = await kit.found(pieceSetRepo().findOneBy({ id: params.id, platformId }), 'PieceSet')
    return { set, names: { set: set.name } }
}

async function projectsOn({ platformId, pieceSetId }: { platformId: string, pieceSetId: string }): Promise<number> {
    return projectRepo().countBy({ platformId, pieceSetId, deleted: IsNull() })
}

export const pieceTemplates: Record<string, AdminChangeTemplate> = {
    'POST /api/v1/piece-sets': async ({ body }) => {
        const names = { set: String(body.name) }
        return summary({ risk: 'access', page: PAGE, verb: text(k.verbCreate), headline: text(k.createPieceSet, names), done: text(k.createdPieceSet, names), consequences: [text(k.allowsEverything)] })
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
        const piece = await pieceMetadataService(log).getDeletableOrThrow({ id: params.id, platformId })
        const versions = await pieceRepos().countBy({ name: piece.name, platformId, pieceType: PieceType.CUSTOM })
        const names = { piece: piece.displayName }
        return summary({ risk: 'destructive', page: '/platform/pieces', verb: text(k.verbDelete), warning: false, headline: text(k.deletePiece, names), done: text(k.deletedPiece, names), consequences: [text(k.pieceVersionsGone, { count: versions })] })
    },
}
