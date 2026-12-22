import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findStepPhoto, stepPhotoHref } from "./step-photos";
import { stepDescriptionPath } from "./step-descriptions";

/**
 * The photo registry, against the one property that makes a dynamic segment
 * holding a file name safe.
 *
 * /api/beta/step-photos/[type]/[file] takes a name a caller typed, and the names
 * the documents embed contain spaces and could contain Korean, so the design
 * rules' answer of a Latin-only literal per row is not available here. The answer
 * instead is that the typed value is never joined to a path: it is matched against
 * that step type's own list and the literal found there is what reaches
 * `path.join`. These are the checks on that, written so a later edit that joined
 * the request value directly would fail here rather than in a pen test.
 *
 * THE FIXTURES BELOW ARE THE DOCUMENTS AND THEY USED TO BE THE OWNER'S OWN. The
 * markdown is gitignored, because it is lab material and this repository is
 * public, so a run of this file in a fresh clone had nothing to read and every
 * assertion here would have passed on an empty registry. The other half of the
 * safety argument, that no entry can name a file outside its folder, is a refusal
 * in the parser now and is gated in step-descriptions.test.ts, because the
 * documents arrive from the filesystem rather than through a pull request.
 */

const CASSETTE = "cassette-windows.svg";
const PIRANHA = "Pasted image 20261202144555.png";
/** One spelling in two folders, which is a copy the owner made and not a fact anything holds. */
const SHARED = "emc_14.jpg";

const documentOf = (title: string, files: readonly string[]) =>
  `# ${title}\n\n${files.map((file) => `![[${file}]]\n`).join("\n")}`;

let root: string;

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "fab-step-photos-"));
  process.env.STEP_DESCRIPTIONS_ROOT = root;
  for (const [name, files] of [
    ["chip_prep", [CASSETTE, "5.png"]],
    ["cleaning", [PIRANHA]],
    ["resist_coating", [SHARED]],
    ["ebeam_litho", [SHARED, "beam.gif"]],
  ] as const) {
    const file = stepDescriptionPath(root, name, "ko");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, documentOf(name, files));
  }
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  delete process.env.STEP_DESCRIPTIONS_ROOT;
});

describe("what the registry can be asked for", () => {
  it("answers with its own literal rather than the string it was handed", () => {
    const found = findStepPhoto("cleaning", PIRANHA);
    expect(found?.file).toBe(PIRANHA);
    // The identity is the point: the route joins `found.file`, so a registry that
    // echoed its argument would be no registry at all.
    expect(found?.file).not.toBe(undefined);
  });

  /**
   * Each of these is a real request shape. None is in any list, so each is a
   * `not_found` before a byte is read.
   */
  it("refuses a traversal, an absolute path and a name from another step type", () => {
    const refused = [
      ["cleaning", "../../../../etc/passwd"],
      ["cleaning", "/etc/passwd"],
      ["cleaning", "..%2Fpasswd"],
      ["cleaning", "5.png"],
      ["chip_prep", PIRANHA],
      ["cleaning", ""],
    ] as const;
    for (const [stepType, file] of refused) {
      expect(findStepPhoto(stepType, file), `${stepType}/${file}`).toBeNull();
    }
  });

  /**
   * The same spelling in two folders is two rows. The two files are byte-identical
   * in the owner's own documents, which is a copy they made rather than anything
   * the code holds, so a registry keyed on the name alone would make replacing one
   * of them replace both.
   */
  it("keys on the pair, so one name in two documents is two photos", () => {
    expect(findStepPhoto("resist_coating", SHARED)?.stepType).toBe("resist_coating");
    expect(findStepPhoto("ebeam_litho", SHARED)?.stepType).toBe("ebeam_litho");
  });

  /**
   * An extension the table has no type for is refused rather than served as
   * something a browser has to guess at. The owner's own documents embed png, jpg
   * and one svg; the fourth here is in the fixture precisely because none of them
   * carries one.
   */
  it("serves the three image types the table names and refuses a fourth", () => {
    expect(findStepPhoto("chip_prep", CASSETTE)?.contentType).toBe("image/svg+xml");
    expect(findStepPhoto("chip_prep", "5.png")?.contentType).toBe("image/png");
    expect(findStepPhoto("resist_coating", SHARED)?.contentType).toBe("image/jpeg");
    expect(findStepPhoto("ebeam_litho", "beam.gif")).toBeNull();
  });

  /**
   * A step type whose document nobody placed shows no photo, which is the photo
   * route's half of the state a fresh clone is in. Without this the refusals above
   * would all pass on a box holding no documents at all.
   */
  it("offers nothing at all for a step type whose document is not there", () => {
    rmSync(path.dirname(stepDescriptionPath(root, "cleaning", "ko")), { recursive: true, force: true });

    expect(findStepPhoto("cleaning", PIRANHA)).toBeNull();
  });

  it("serves a figure only the English document embeds", () => {
    const file = stepDescriptionPath(root, "cleaning", "en");
    writeFileSync(file, documentOf("Cleaning", ["piranha-en.png"]));

    expect(findStepPhoto("cleaning", "piranha-en.png")?.file).toBe("piranha-en.png");
    expect(findStepPhoto("cleaning", PIRANHA)?.file).toBe(PIRANHA);
  });
});

describe("the href the page writes", () => {
  /** A name with a space in it has to survive the URL, and most of the owner's have one. */
  it("escapes a name the segment cannot carry raw", () => {
    expect(stepPhotoHref("cleaning", PIRANHA)).toBe(
      "/api/beta/step-photos/cleaning/Pasted%20image%2020261202144555.png",
    );
  });

  it("round-trips a name whatever is in it", () => {
    for (const file of [PIRANHA, SHARED, CASSETTE, "그림 1.png"]) {
      const segment = stepPhotoHref("cleaning", file).split("/").at(-1) ?? "";
      expect(decodeURIComponent(segment), file).toBe(file);
    }
  });
});
