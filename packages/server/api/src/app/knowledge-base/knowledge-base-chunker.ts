import { system } from '../helper/system/system'
import { AppSystemProp } from '../helper/system/system-props'

export const knowledgeBaseChunker = {
    settings(): ChunkSettings {
        const size = system.getNumber(AppSystemProp.KNOWLEDGE_BASE_CHUNK_SIZE) ?? DEFAULT_CHUNK_SIZE
        const overlap = system.getNumber(AppSystemProp.KNOWLEDGE_BASE_CHUNK_OVERLAP) ?? DEFAULT_CHUNK_OVERLAP
        return { size, overlap: Math.min(overlap, Math.floor(size / 2)) }
    },

    chunkText({ text, settings }: { text: string, settings: ChunkSettings }): string[] {
        const sections = sectionsOf(text)
        return sections.flatMap((section) => packSection({ section, settings }))
    },
}

function sectionsOf(text: string): Section[] {
    const blocks = text.split(/\n\s*\n/).map((block) => block.trim()).filter((block) => block.length > 0)
    return blocks.reduce<Section[]>((sections, block) => {
        const last = sections.at(-1)
        if (HEADING.test(block) || last === undefined) {
            return [...sections, { heading: HEADING.test(block) ? block.split('\n')[0] : undefined, blocks: [block] }]
        }
        return [...sections.slice(0, -1), { ...last, blocks: [...last.blocks, block] }]
    }, [])
}

function packSection({ section, settings }: { section: Section, settings: ChunkSettings }): string[] {
    const pieces = section.blocks.flatMap((block) => block.length > settings.size ? hardSplit({ text: block, settings }) : [block])
    const chunks = pieces.reduce<string[][]>((packed, piece) => {
        const current = packed.at(-1)
        if (current !== undefined && joinedLength([...current, piece]) <= settings.size) {
            return [...packed.slice(0, -1), [...current, piece]]
        }
        const carried = current?.at(-1)
        const overlap = carried !== undefined && carried.length <= settings.overlap && joinedLength([carried, piece]) <= settings.size ? [carried] : []
        return [...packed, [...overlap, piece]]
    }, [])
    return chunks.map((pieces, index) => withHeading({ text: pieces.join(BLOCK_SEPARATOR), heading: index === 0 ? undefined : section.heading, settings }))
}

function hardSplit({ text, settings }: { text: string, settings: ChunkSettings }): string[] {
    const step = settings.size - settings.overlap
    const starts = Array.from({ length: Math.max(1, Math.ceil((text.length - settings.overlap) / step)) }, (_, i) => i * step)
    return starts.map((start) => text.slice(start, start + settings.size))
}

function withHeading({ text, heading, settings }: { text: string, heading: string | undefined, settings: ChunkSettings }): string {
    if (heading === undefined || text.startsWith(heading) || text.length + heading.length + BLOCK_SEPARATOR.length > settings.size) {
        return text
    }
    return `${heading}${BLOCK_SEPARATOR}${text}`
}

function joinedLength(pieces: string[]): number {
    return pieces.reduce((sum, piece) => sum + piece.length, 0) + BLOCK_SEPARATOR.length * (pieces.length - 1)
}

const HEADING = /^#{1,6}\s/
const BLOCK_SEPARATOR = '\n\n'
const DEFAULT_CHUNK_SIZE = 2000
const DEFAULT_CHUNK_OVERLAP = 200

export type ChunkSettings = {
    size: number
    overlap: number
}

type Section = {
    heading: string | undefined
    blocks: string[]
}
