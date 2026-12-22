#!/usr/bin/env python3
"""엑셀 통합문서에서 지정한 셀의 값을 지우고, 그 값이 남는 다른 자리까지 함께 턴다.

셀만 비우면 안 된다. 2026-12-13에 포토마스크 발주 양식에서 측정했다. 여섯 칸을
`<c r="J15"/>` 로 비운 뒤에도 실명·소속·휴대폰·메일이 11군데 남아 있었다.

  xl/sharedStrings.xml            값이 문자열 풀에 그대로 있다. 셀이 더 가리키지 않을 뿐이다.
  xl/worksheets/_rels/sheet1.xml.rels   메일 칸의 `mailto:` 하이퍼링크 관계.
  xl/worksheets/sheet1.xml        그 관계를 가리키는 <hyperlink> 요소.
  docProps/core.xml               dc:creator 와 cp:lastModifiedBy.

openpyxl 로 열었다 저장하는 길은 쓸 수 없다. 그 발주 양식은 체크박스 48개와 도형 3개,
이미지 6개를 들고 있는데 openpyxl 은 ctrlProps 와 vmlDrawing 을 안 쓴다. 그래서 여기서는
zip 안의 해당 파트만 고치고 나머지 엔트리는 바이트 그대로 옮긴다.

`.xls` 는 zip 이 아니라 OLE2 복합 문서라서 이 도구가 못 연다. 형제인
`strip-xls-pii.py` 가 그쪽을 맡는다. 변환해서 이 도구에 넣지 마라. 변환본이
독자가 여는 파일이 되므로 변환기가 옮긴 칸이 곧 독자가 잘못 읽는 칸이다.

쓰는 법

    strip-xlsx-pii.py 원본.xlsx 결과.xlsx --cells J15 AG15 J17 --scan 홍길동 010-0000-0000

--cells 는 비울 셀, --scan 은 끝나고 통합문서 전체에서 찾아볼 문자열이다. --scan 에 적은
값은 공유 문자열에서도 비운다. 남은 것이 있으면 0이 아닌 코드로 끝난다.

결과를 반드시 렌더해서 원본과 비교해라. 지운 칸 말고 달라진 데가 있으면 변환이 깨진 것이다.

    libreoffice --headless --convert-to pdf ... && pdftoppm -r 110 -png ...
"""
import argparse
import re
import sys
import zipfile

SHEET = "xl/worksheets/sheet1.xml"
RELS = "xl/worksheets/_rels/sheet1.xml.rels"
SHARED = "xl/sharedStrings.xml"
CORE = "docProps/core.xml"


def blank_cells(sheet: str, refs: list[str]) -> tuple[str, list[str]]:
    """값과 타입 속성을 지우고 스타일은 남긴다. 스타일이 빠지면 칸의 테두리가 사라진다."""
    missing = []
    for ref in refs:
        pattern = re.compile(
            r'<c r="%s"((?:\s+[a-zA-Z]+="[^"]*")*)\s*(?:/>|>.*?</c>)' % re.escape(ref), re.S
        )
        found = pattern.search(sheet)
        if found is None:
            missing.append(ref)
            continue
        attrs = re.sub(r'\s+t="[^"]*"', "", found.group(1))
        sheet = sheet[: found.start()] + f'<c r="{ref}"{attrs}/>' + sheet[found.end() :]
    return sheet, missing


def drop_mail_links(sheet: str, rels: str) -> tuple[str, str, int]:
    ids = {
        a or b
        for a, b in re.findall(
            r'<Relationship[^>]*Target="mailto:[^"]*"[^>]*Id="([^"]+)"'
            r'|<Relationship[^>]*Id="([^"]+)"[^>]*Target="mailto:[^"]*"',
            rels,
        )
    }
    rels = re.sub(r'<Relationship[^>]*Target="mailto:[^"]*"[^>]*/>', "", rels)
    for rid in ids:
        sheet = re.sub(r'<hyperlink[^>]*r:id="%s"[^>]*/>' % re.escape(rid), "", sheet)
    return re.sub(r"<hyperlinks>\s*</hyperlinks>", "", sheet), rels, len(ids)


def blank_shared(shared: str, needles: list[str]) -> str:
    """`<si>` 를 통째로 비운다. 인덱스가 밀리면 모든 셀이 엉뚱한 글자를 가리킨다."""
    for needle in needles:
        shared = re.sub(
            r"<si>(?:(?!</si>).)*?%s(?:(?!</si>).)*?</si>" % re.escape(needle),
            "<si><t/></si>",
            shared,
            flags=re.S,
        )
    return shared


def main() -> int:
    ap = argparse.ArgumentParser(description="엑셀 통합문서에서 민감정보를 턴다")
    ap.add_argument("source")
    ap.add_argument("target")
    ap.add_argument("--cells", nargs="*", default=[], help="비울 셀 (예: J15 AG15)")
    ap.add_argument("--scan", nargs="*", default=[], help="공유 문자열에서도 비우고, 끝나고 찾아볼 값")
    ap.add_argument("--keep-properties", action="store_true", help="creator·lastModifiedBy 를 남긴다")
    args = ap.parse_args()

    try:
        archive = zipfile.ZipFile(args.source)
    except (OSError, zipfile.BadZipFile) as error:
        print(f"열 수 없습니다: {args.source} ({error})", file=sys.stderr)
        print(".xls 라면 먼저 libreoffice --convert-to xlsx 로 바꾸세요.", file=sys.stderr)
        return 2

    with archive:
        names = set(archive.namelist())
        if SHEET not in names:
            print(f"{SHEET} 가 없습니다. 시트가 여럿인 통합문서는 이 도구가 다루지 않습니다.", file=sys.stderr)
            return 2

        patched: dict[str, str] = {}
        sheet = archive.read(SHEET).decode("utf-8")
        sheet, missing = blank_cells(sheet, args.cells)
        if missing:
            print(f"셀을 못 찾았습니다: {', '.join(missing)}", file=sys.stderr)
            return 2
        print(f"  비움  셀 {len(args.cells)}개")

        if RELS in names:
            sheet, rels, dropped = drop_mail_links(sheet, archive.read(RELS).decode("utf-8"))
            patched[RELS] = rels
            if dropped:
                print(f"  비움  mailto 하이퍼링크 {dropped}개와 그 관계")
        patched[SHEET] = sheet

        if args.scan and SHARED in names:
            patched[SHARED] = blank_shared(archive.read(SHARED).decode("utf-8"), args.scan)
            print(f"  비움  공유 문자열 {len(args.scan)}건 대조")

        if not args.keep_properties and CORE in names:
            core = archive.read(CORE).decode("utf-8")
            core = re.sub(r"<dc:creator>.*?</dc:creator>", "<dc:creator/>", core, flags=re.S)
            core = re.sub(
                r"<cp:lastModifiedBy>.*?</cp:lastModifiedBy>", "<cp:lastModifiedBy/>", core, flags=re.S
            )
            patched[CORE] = core
            print("  비움  문서 속성 creator / lastModifiedBy")

        with zipfile.ZipFile(args.target, "w", zipfile.ZIP_DEFLATED) as out:
            for item in archive.infolist():
                body = patched.get(item.filename)
                out.writestr(item, body.encode("utf-8") if body is not None else archive.read(item.filename))

    remaining = 0
    with zipfile.ZipFile(args.target) as out:
        for name in out.namelist():
            try:
                text = out.read(name).decode("utf-8")
            except UnicodeDecodeError:
                continue
            for needle in args.scan:
                if needle in text:
                    remaining += 1
                    print(f"  ✗ {name}: {needle!r}", file=sys.stderr)

    if remaining:
        print(f"{remaining}건이 남았습니다. 결과를 쓰지 마세요.", file=sys.stderr)
        return 1
    print(f"  ✓ --scan 값 {len(args.scan)}개 모두 0건. {args.target} 을 렌더해서 원본과 비교하세요.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
