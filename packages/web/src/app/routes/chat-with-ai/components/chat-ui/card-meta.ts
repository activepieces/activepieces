function join(
  values: Array<string | false | null | undefined>,
): string | undefined {
  const parts = values.filter((value): value is string => Boolean(value));
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

export const cardMeta = { join };
