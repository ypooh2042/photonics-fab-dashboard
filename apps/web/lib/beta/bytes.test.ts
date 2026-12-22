import { describe, expect, it } from "vitest";
import { formatBytes } from "./bytes";

describe("writing a byte count for a person", () => {
  it("picks the largest binary unit the count fills", () => {
    expect([0, 999, 1024, 1_268_200, 2 * 1024 ** 3].map(formatBytes)).toEqual([
      "0 B",
      "999 B",
      "1.00 KiB",
      "1.21 MiB",
      "2.00 GiB",
    ]);
  });

  it("says something when a megabyte is measured against a megabyte", () => {
    expect(`${formatBytes(1_268_200)} / ${formatBytes(1_330_000)}`).toBe("1.21 MiB / 1.27 MiB");
  });
});
