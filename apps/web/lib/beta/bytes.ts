const UNITS = [
  ["GiB", 1024 ** 3],
  ["MiB", 1024 ** 2],
  ["KiB", 1024],
] as const;

/**
 * A byte count in the largest binary unit it fills. Fixing the unit at GiB was
 * the earlier shape and it read "0.00 / 0.00 GiB" for a person holding a
 * megabyte against a megabyte allowance, which says nothing at all; the two
 * halves of a quota line are free to land in different units.
 */
export function formatBytes(bytes: number): string {
  for (const [unit, size] of UNITS) {
    if (bytes >= size) return `${(bytes / size).toFixed(2)} ${unit}`;
  }
  return `${Math.round(bytes)} B`;
}
