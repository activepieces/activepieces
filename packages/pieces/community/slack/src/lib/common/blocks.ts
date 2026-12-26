import { Block, KnownBlock } from '@slack/web-api';

export function parseBlocks(value: unknown): (KnownBlock | Block)[] {
  const blocks = unwrapBlocks(value);
  if (isEmpty(blocks)) {
    return [];
  }
  if (!Array.isArray(blocks) || !blocks.every(isBlock)) {
    throw new Error(
      'Block Kit Blocks must be a list of blocks, like [{"type": "divider"}], or the {"blocks": [...]} object copied from Block Kit Builder.'
    );
  }
  return blocks;
}

function unwrapBlocks(value: unknown): unknown {
  return isRecord(value) && 'blocks' in value ? value['blocks'] : value;
}

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || (isRecord(value) && Object.keys(value).length === 0);
}

function isBlock(value: unknown): value is KnownBlock | Block {
  return isRecord(value) && typeof value['type'] === 'string';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
