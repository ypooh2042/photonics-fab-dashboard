import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The ledger is addressed by number. The owner says `2번은 네 말이 맞아` about a
 * numbered rule and `D85를 고쳐줘` about a numbered row, and a comment in the
 * code points a reader at one. So an id naming two findings is not untidiness;
 * it is the one failure that makes the file unusable for the thing it is for.
 *
 * IT HAS HAPPENED TWICE, which is why this is a gate rather than a third
 * instruction. Two units running in parallel each append a run of rows, each
 * starts from the max id it read before the other merged, and both runs land.
 * Nothing in tsc, eslint or the suite saw either collision; the second one was
 * found by counting ids by hand after the owner asked how full the ledger was.
 *
 * Renumbering is also where the hand fix goes wrong: the first repair copied a
 * run to free numbers instead of moving it, so the ledger then held seven
 * findings twice and six ids collided anyway.
 */
const LEDGER = path.resolve(import.meta.dirname, "../../../../docs/beta-design-debt.md");

/**
 * A row's id, as the file's tables spell one. `D28b` is a deliberate sub-id.
 *
 * The prefix is any letters and not the `[DFA]` this first shipped as, which
 * left the 정리 대기 table's four `C` rows ungated for exactly the collision
 * the test exists to stop. A fifth table with a fifth letter is the next way
 * that happens, so the class is open rather than a list to remember to extend.
 */
const ROW = /^\| ([A-Z]{1,2}\d+[a-z]?) \|/;

function rows(): readonly {
  readonly id: string;
  readonly line: number;
  readonly screen: string;
  readonly verdict: string;
}[] {
  return readFileSync(LEDGER, "utf8")
    .split("\n")
    .map((text, index) => ({ text, line: index + 1 }))
    .flatMap(({ text, line }) => {
      const found = ROW.exec(text);
      if (found === null) return [];
      const cells = text.split("|");
      return [{ id: found[1], line, screen: cells[2]?.trim() ?? "", verdict: cells[3] ?? "" }];
    });
}

/**
 * The state a row carries, as a token at the head of its verdict.
 *
 * READ OFF A TOKEN AND NOT OUT OF THE PROSE, WHICH IS WHAT D350 TURNED OUT TO
 * BE. This file had used seven spellings to say a row was done (`닫힘`,
 * `고쳐졌다`, `이미 고쳐져 있었다`, `죽었다`, `철회한다`, `낡았다`, `닫았다`) and
 * some rows said nothing while the work finished under a task. I measured two
 * classifiers over that prose. Asking whether any of those words appears
 * anywhere gave 104 rows declaring nothing; asking whether one opens the verdict
 * gave 119. Neither figure is this file's state any more, and both are kept
 * because they are why the token exists rather than a count of anything today. They disagreed on 21 rows and each was wrong where the other was
 * not, and three things made it unfixable by a better regex.
 *
 *   `안 닫혔다` contains `닫혔다`, so the loose reading closed D39 and D258,
 *   whose verdicts say in as many words that they did not close.
 *
 *   `주인이 결정했다 (11-23). 닫힘, 안 고친다.` puts the word in the second
 *   sentence, so the strict reading opened F6, F7 and F9, which the owner closed.
 *
 *   MOST OFTEN THE CLOSED WORD WAS ABOUT THE ROW'S OWN PROSE. D174 reads
 *   `교정 수치가 세 번째로 낡았다`, D186 `71/62는 낡았다`, D226 `서술이
 *   낡았다`. Those are the row saying its own figures went stale while the
 *   defect it reports is live. A classifier cannot tell that from the defect
 *   itself going stale, and nine of the 21 were this.
 *
 * And some rows are genuinely in between. D67 reads `반쯤 고쳐졌다`, D227
 * `계기 절반은 고쳐졌다. 페이지 절반은 열려 있다`, F2 names what remains after
 * the owner decided the rest. No single state is true of them, so the token set
 * carries `[반쯤]` rather than making somebody pick one and be wrong.
 *
 * `[되살아남]` is its own token and not a kind of `[열림]`, because a reopened
 * row says both things: D36 carries the `고쳐졌다` it earned the first time. Any
 * reading that lets the closed half win loses four live defects.
 *
 * THE TOKEN IS MATCHED AT THE HEAD OF THE VERDICT, never anywhere in the line.
 * D350's own row quotes all five tokens to explain them, and an earlier draft of
 * this gate read one of those quotes as a use and reported five reopened rows
 * where there are four. The same mistake one level down is why `fact-run.ts`'s
 * gate blanks code spans. A classifier over prose cannot tell a mention from a
 * use, and the head position is the one place prose cannot reach.
 */
const TOKENS = ["닫힘", "열림", "반쯤", "되살아남"] as const;
type State = (typeof TOKENS)[number] | "none";

const HEAD = /^\s*\[(닫힘|열림|반쯤|되살아남)\]/;

function stateOf(verdict: string): State {
  const found = HEAD.exec(verdict);
  return found === null ? "none" : (found[1] as (typeof TOKENS)[number]);
}

describe("the design debt ledger", () => {
  it("gives every finding an id of its own", () => {
    const seen = new Map<string, { line: number; screen: string }[]>();
    for (const row of rows()) {
      const at = seen.get(row.id) ?? [];
      at.push({ line: row.line, screen: row.screen });
      seen.set(row.id, at);
    }

    const collisions = [...seen]
      .filter(([, at]) => at.length > 1)
      .map(([id, at]) => `${id}: ${at.map((one) => `line ${one.line} (${one.screen})`).join(" and ")}`);

    expect(collisions).toEqual([]);
  });

  /**
   * A run appended from a stale max leaves a hole as readily as a collision, and
   * a hole is the thing somebody fills next, which is how the collision arrives.
   * So the ledger is allowed holes from struck rows and this only pins that the
   * ids are read as numbers at all.
   */
  it("numbers every row", () => {
    const unparsed = rows().filter((row) => !Number.isInteger(Number(row.id.replace(/^[A-Z]{1,2}|[a-z]$/g, ""))));
    expect(unparsed).toEqual([]);
  });

  /**
   * PINNED EXACTLY, AND A FALL FAILS IT TOO, WHICH IS THE POINT.
   *
   * IT IS NOW ZERO, AND EVERY ROW IN THIS FILE DECLARES ITS STATE. That is the
   * whole of D350 and the figure that proves it. A `>=` would let a unit token
   * ten rows while the figure stayed 92, and the file would be lying about its
   * own size again. Pinning it exactly means a row arriving without a token
   * fails here rather than going quiet, so the floor holds as well as the
   * ceiling did: a new finding costs one token in the commit that writes it.
   *
   * It was 358 untokenized when this started. 236 came mechanically, from the
   * rows where both prose classifiers agreed, and 21 by hand from the rows where
   * they disagreed. It has fallen since by closing rows: 101 after that pass,
   * then 100 at D286, 99 at D242, 98 at D334, 97 at D320, 93 at D295, D77, D182 and D252 together, and 92 at D259, which a reproduction moved from
   * untokenized to `[열림]` rather than closing, 91 at D94 90 at D193 89 at D58 88 at D331 and 87 at D225, which a measurement moved from untokenized
   * to `[열림]` rather than closing, 86 at D233 and 85 at D39, which went to `[반쯤]`, and 83 at D280 and D303 together. D110 moved from
   * `[반쯤]` to `[닫힘]` and so did not move the figure at all. It did
   * NOT move at D247, because that row already
   * carried `[열림]`: closing a tokened row changes which token it wears and not
   * this count, and the gate caught me getting that wrong, each lowered in the commit that
   * closed the row, which is what pinning it exactly is for.
   *
   * AND THEN 0, ON 2026-11-30, WITH THE LAST 83 READ AGAINST THE CODE IN THREE
   * READ-ONLY SLICES. 23 closed, 3 half, 57 open. The worklist came out of this
   * gate: the message below prints the ids, and forcing it to fail was how the
   * slices were cut, because a hand-written parser over the same table counted
   * 332. Four rows could not be tokened from prose and were decided here. D181
   * and D263 I settled from the code, since the first is arithmetic over two
   * tiles' padding and the second claims no defect at all. D293's target no
   * longer exists and #156 closed another way. D327 is an owner call with
   * nothing to measure, so it stays `[열림]` on D355's precedent, which is what
   * this file does with a question nobody has ruled on.
   */
  it("holds the untokenized rows at a figure that only falls", () => {
    const none = rows().filter((row) => stateOf(row.verdict) === "none");
    // The ids ride in the message rather than in the expectation, because an
    // expectation holding them against themselves asserts nothing and reads as
    // if it did. The first draft of this did exactly that.
    expect(none.length, `no state token: ${none.map((row) => row.id).join(", ")}`).toBe(0);
  });

  /**
   * The four rows that came back, pinned by id rather than by count.
   *
   * By id because the point is which defects are live, and a count would pass
   * while one reopened row went quiet and another came back in its place. These
   * four are the ones no reading of this file may report as done.
   */
  it("names the rows that were closed and came back", () => {
    const reopened = rows().filter((row) => stateOf(row.verdict) === "되살아남");
    // Empty since 2026-11-29, when the owner ratified the result the four had
    // reopened over: `쓰레기통 이건 그냥 지금그대로 가자.` The token stays in the
    // vocabulary because the state is real and will happen again; this list is
    // which rows are in it today, and today none are.
    expect(reopened.map((row) => row.id)).toEqual([]);
  });

  /**
   * Every row is in exactly one state, which is what makes the figure above mean
   * anything, and no row carries a second token after its first.
   */
  it("gives every row one state and no row two", () => {
    const all = rows();
    const counted = [...TOKENS, "none" as const].reduce(
      (sum, state) => sum + all.filter((row) => stateOf(row.verdict) === state).length,
      0,
    );
    expect(counted).toBe(all.length);
    expect(all.length).toBeGreaterThanOrEqual(358);
    const doubled = all.filter((row) => /^\s*\[[^\]]+\]\s*\[[^\]]+\]/.test(row.verdict));
    expect(doubled.map((row) => row.id)).toEqual([]);
  });
});
