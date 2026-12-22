import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { changelogStamp, currentRelease, RELEASES, type Release } from "./changelog";

/**
 * The rules docs/versioning.md sets, held where a careless entry fails a gate
 * rather than a reader. The owner, 2026-12-21: 네 기준은 좋은 것 같아 …
 * 일단 지금은 v0.9로 임시로 만들어두자.
 */

const VERSION = /^(\d+)\.(\d+)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function parts(release: Release): readonly [number, number] {
  const match = VERSION.exec(release.version);
  if (match === null) throw new Error(`${release.version} is not major.minor`);
  return [Number(match[1]), Number(match[2])];
}

describe("the update log", () => {
  it("names every version as major.minor", () => {
    for (const release of RELEASES) expect(release.version).toMatch(VERSION);
  });

  it("lists releases newest first, each version above the one before it", () => {
    for (let at = 1; at < RELEASES.length; at += 1) {
      const [newerMajor, newerMinor] = parts(RELEASES[at - 1]!);
      const [olderMajor, olderMinor] = parts(RELEASES[at]!);
      const newer = newerMajor > olderMajor || (newerMajor === olderMajor && newerMinor > olderMinor);
      expect(newer, `${RELEASES[at - 1]!.version} after ${RELEASES[at]!.version}`).toBe(true);
      expect(RELEASES[at - 1]!.date >= RELEASES[at]!.date).toBe(true);
    }
  });

  it("gives every release a day and at least one line", () => {
    for (const release of RELEASES) {
      expect(release.date).toMatch(DAY);
      expect(release.lines.length, release.version).toBeGreaterThan(0);
    }
  });

  it("writes every line in both languages", () => {
    for (const release of RELEASES) {
      for (const line of release.lines) {
        expect(line.ko.trim(), `${release.version} ko`).not.toBe("");
        expect(line.en.trim(), `${release.version} en`).not.toBe("");
      }
    }
  });

  it("dates a later fix no earlier than the release it rides on", () => {
    for (const release of RELEASES) {
      for (const line of release.lines) {
        if (line.date === undefined) continue;
        expect(line.date).toMatch(DAY);
        expect(line.date >= release.date, `${release.version} ${line.date}`).toBe(true);
      }
    }
  });

  it("keeps package.json on the version the badge shows", () => {
    const pkg = JSON.parse(readFileSync(path.resolve(__dirname, "../../package.json"), "utf8")) as { version: string };
    expect(pkg.version).toBe(`${currentRelease().version}.0`);
  });

  it("stamps a change when a fix is added to the current release, not only when the version moves", () => {
    const current = currentRelease();
    const withFix: Release = {
      ...current,
      lines: [...current.lines, { kind: "fixed", ko: "고침", en: "fix", date: current.date }],
    };
    expect(changelogStamp(withFix)).not.toBe(changelogStamp(current));
    expect(changelogStamp(current)).toBe(changelogStamp(currentRelease()));
  });
});
