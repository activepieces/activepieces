export async function lockUntilDropped({
  send,
  setLocked,
}: {
  send: () => void | Promise<boolean>;
  setLocked: (locked: boolean) => void;
}): Promise<void> {
  setLocked(true);
  try {
    const accepted = await send();
    if (accepted === false) setLocked(false);
  } catch {
    setLocked(false);
  }
}
