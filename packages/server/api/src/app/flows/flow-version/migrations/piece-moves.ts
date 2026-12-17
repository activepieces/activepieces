import { ReleasePieceMigration } from '@activepieces/shared'

export const SHIPPED_BEFORE_UPGRADES_PAGE: PieceMovesExemption = {
    exempt: 'Shipped before the v23 piece register (0.89), so every version that can show the Upgrades page already runs it on read. The page only lists the moves a newer release adds.',
}

function isExempt(declaration: FlowMigrationPieceMoves): declaration is PieceMovesExemption {
    return !Array.isArray(declaration)
}

export const flowMigrationPieceMoves = { isExempt }

export type PieceMovesExemption = {
    exempt: string
}

export type FlowMigrationPieceMoves = ReleasePieceMigration[] | PieceMovesExemption
