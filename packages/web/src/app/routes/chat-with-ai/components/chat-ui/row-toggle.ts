function toggle<T>({ rows, row }: { rows: Set<T>; row: T }): Set<T> {
  const next = new Set(rows);
  if (!next.delete(row)) next.add(row);
  return next;
}

export const rowToggle = { toggle };
