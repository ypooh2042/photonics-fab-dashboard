import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { UserId } from "./ids";
import {
  betaDataRoot,
  designRuleStorageRoot,
  layoutStorageDir,
  layoutStorageRoot,
  removeLayoutStorageDir,
  storageFillLevel,
} from "./storage";

let dataRoot: string;

function plant(dir: string, name: string): string {
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name);
  writeFileSync(file, "layout bytes");
  return file;
}

beforeEach(() => {
  dataRoot = mkdtempSync(path.join(tmpdir(), "fab-storage-"));
  process.env.DB_PATH = path.join(dataRoot, "fab_dashboard.sqlite");
});

afterEach(() => {
  rmSync(dataRoot, { recursive: true, force: true });
  delete process.env.DB_PATH;
});

describe("removing one person's layout storage", () => {
  it("takes that directory and leaves the root and everybody else standing", () => {
    const mine = plant(layoutStorageDir(7 as UserId), "chip.gds");
    const theirs = plant(layoutStorageDir(8 as UserId), "chip.gds");

    removeLayoutStorageDir(7 as UserId);

    expect(existsSync(mine)).toBe(false);
    expect(existsSync(layoutStorageDir(7 as UserId))).toBe(false);
    expect(existsSync(theirs)).toBe(true);
    expect(existsSync(layoutStorageRoot())).toBe(true);
  });

  it("is a no-op for an account that never stored anything", () => {
    mkdirSync(layoutStorageRoot(), { recursive: true });

    expect(() => removeLayoutStorageDir(9 as UserId)).not.toThrow();
    expect(existsSync(layoutStorageRoot())).toBe(true);
  });

  it("throws before unlinking anything when the id would escape the root", () => {
    const sibling = plant(path.join(dataRoot, "neighbour"), "keep.txt");
    const inside = plant(layoutStorageDir(7 as UserId), "chip.gds");

    for (const crafted of ["../..", "7/../..", "/", "./..", "../../../tmp"]) {
      expect(() => removeLayoutStorageDir(crafted as unknown as UserId), crafted).toThrow(
        /is not a direct child of/,
      );
    }

    expect(existsSync(sibling)).toBe(true);
    expect(existsSync(inside)).toBe(true);
    expect(existsSync(dataRoot)).toBe(true);
  });
});

describe("where the layout template is kept", () => {
  /**
   * Outside the layout root is the whole of the requirement. These bytes are
   * the lab's, so removeLayoutStorageDir retiring an account must not be able
   * to reach them, and that is a property of the path rather than of any code
   * that reads it.
   */
  it("sits directly under the data root, beside the layout root rather than inside it", () => {
    expect(path.dirname(designRuleStorageRoot())).toBe(betaDataRoot());
    expect(path.dirname(layoutStorageRoot())).toBe(betaDataRoot());
    expect(designRuleStorageRoot().startsWith(`${layoutStorageRoot()}${path.sep}`)).toBe(false);
  });
});

describe("how full an allowance reads", () => {
  function level(usedBytes: number, quotaBytes: number) {
    return storageFillLevel({ usedBytes, quotaBytes, layoutCount: 1 });
  }

  it("names each band by where the usage sits in the allowance", () => {
    expect([level(0, 1000), level(740, 1000), level(750, 1000), level(899, 1000)]).toEqual([
      "ok",
      "ok",
      "warn",
      "warn",
    ]);
    expect([level(900, 1000), level(999, 1000), level(1000, 1000), level(1200, 1000)]).toEqual([
      "over",
      "over",
      "full",
      "full",
    ]);
  });

  it("calls an allowance of nothing full rather than dividing by it", () => {
    expect(level(0, 0)).toBe("full");
  });
});
