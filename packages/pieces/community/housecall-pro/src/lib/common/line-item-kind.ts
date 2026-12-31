export function toApiLineItemKind(kind: string): string {
  return API_KINDS[kind] ?? kind;
}

const API_KINDS: Record<string, string> = {
  material: 'materials',
  fixed_discount: 'fixed discount',
  percent_discount: 'percent discount',
};
