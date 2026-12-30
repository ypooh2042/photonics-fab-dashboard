import { describe, expect, it } from "vitest";
import { NBSP, withUnit } from "../fact-run";
import { fitLines, widestWord } from "./text-fit";

/** Every character ten points wide, so a width is a count of characters. */
const measure = (text: string) => [...text].length * 10;

describe("where a printed line ends", () => {
  it("ends a Korean line at a space and never inside a word", () => {
    expect(fitLines("전자빔 노광 스텝의 정렬 마크", 80, measure)).toEqual([
      "전자빔 노광",
      "스텝의 정렬",
      "마크",
    ]);
  });

  it("keeps a particle on the Latin word it follows", () => {
    expect(fitLines("레지스트 ZEP520A를 도포", 90, measure)).toEqual(["레지스트", "ZEP520A를", "도포"]);
  });

  it("keeps a figure beside its unit", () => {
    expect(fitLines(`두께 ${withUnit("350", "nm")}`, 60, measure)).toEqual(["두께", `350${NBSP}nm`]);
  });

  it("cuts a file name wider than its cell after one of its own marks", () => {
    const lines = fitLines("coupler_array_revision_seven.gds", 160, measure);
    expect(lines).toEqual(["coupler_array_", "revision_seven.", "gds"]);
    expect(lines.join("")).toBe("coupler_array_revision_seven.gds");
  });

  it("cuts a name with no mark in it between two characters and adds nothing", () => {
    const lines = fitLines("가".repeat(25), 100, measure);
    expect(lines.map((line) => line.length)).toEqual([10, 10, 5]);
  });

  it("does not leave a line all but empty for one early mark", () => {
    expect(fitLines("a_bcdefghijklmnop", 100, measure)[0]).toBe("a_bcdefghi");
  });

  it("never prints a line wider than the cell", () => {
    const text = "긴 이름 aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa_b 와 뒤따르는 말 가나다라마바사아자차카타파하";
    for (const width of [30, 70, 110, 200]) {
      for (const line of fitLines(text, width, measure)) {
        expect(measure(line)).toBeLessThanOrEqual(width);
      }
    }
  });

  it("keeps a typed line feed and gives empty text one line", () => {
    expect(fitLines("첫 줄\n\n둘째 줄\n", 200, measure)).toEqual(["첫 줄", "", "둘째 줄"]);
    expect(fitLines("", 200, measure)).toEqual([""]);
  });

  it("reads a column's floor off its widest word", () => {
    expect(widestWord("전자빔 노광\nZEP520A", measure)).toBe(70);
  });
});
