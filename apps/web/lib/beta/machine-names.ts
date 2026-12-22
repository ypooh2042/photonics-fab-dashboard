/**
 * `Batch1`, `Job1`, `chip1`: the next free suffix, which is how the machine's names are assigned.
 *
 * Its own module so the `Batch 추가` popup can prefill the name the server would
 * have assigned without importing the database.
 */
export function nextName(existing: readonly string[], prefix: string): string {
  const pattern = new RegExp(`^${prefix}(\\d+)$`, "i");
  const highest = existing.reduce((top, name) => {
    const match = pattern.exec(name);
    return match ? Math.max(top, Number(match[1])) : top;
  }, 0);
  return `${prefix}${highest + 1}`;
}
