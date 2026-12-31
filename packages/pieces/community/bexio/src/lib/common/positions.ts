export const bexioPositions = { toRequest };

function toRequest(position: Record<string, unknown>): Record<string, unknown> {
  const type = position['type'] || 'KbPositionCustom';
  const discount = position['discount_in_percent'];
  if (type === 'KbPositionDiscount' && discount) {
    return { type, ...pickFilled({ position, fields: ['text'] }), is_percentual: true, value: String(discount) };
  }
  return { type, ...pickFilled({ position, fields: POSITION_FIELDS }) };
}

function pickFilled({ position, fields }: { position: Record<string, unknown>; fields: string[] }): Record<string, unknown> {
  return Object.fromEntries(fields.filter((field) => position[field]).map((field) => [field, position[field]]));
}

const POSITION_FIELDS = ['amount', 'unit_id', 'account_id', 'tax_id', 'text', 'unit_price', 'discount_in_percent', 'parent_id'];
