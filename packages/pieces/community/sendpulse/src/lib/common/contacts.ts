export function toContact(item: Record<string, unknown>) {
  const phone = item['phone'];
  return {
    email: item['email'] ?? null,
    phone: phone === null || phone === undefined ? null : String(phone),
    status: item['status'] ?? null,
    status_explain: item['status_explain'] ?? null,
    variables: item['variables'] ?? {},
  };
}
