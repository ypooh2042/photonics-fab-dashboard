#!/usr/bin/env python3
"""BIFF `.xls` 에서 사람 이름을 턴다.

`strip-xlsx-pii.py` 의 형제다. 그쪽은 zip 안의 XML 파트를 고치고, 이쪽은
OLE2 복합 문서의 바이트를 제자리에서 고친다. 둘을 하나로 합치지 않은 것은
두 포맷이 공유하는 것이 확장자뿐이기 때문이다.

`.xls` 에서 이름이 숨는 자리는 셀이 아니다. 측정한 세 자리는 이렇다.

- BIFF `WRITEACCESS` 레코드. 엑셀이 저장할 때 쓴 사람 이름을 112바이트
  공백 패딩 필드에 박는다. 통합문서를 다 비워도 남는다.
- OLE 속성 집합의 `Author`. 2005년에 이 양식을 처음 만든 사람 이름이다.
- 같은 집합의 `Last Saved By`. 마지막으로 저장한 사람 이름이다.

고치는 방법은 제자리 덮어쓰기 하나뿐이다. OLE2 는 섹터 테이블과 스트림
오프셋이 전부 절대 위치라서 한 바이트라도 길이가 바뀌면 그 뒤가 전부
어긋난다. 그래서 이 도구는 **파일 크기를 절대 바꾸지 않는다.** 길이가
바뀌면 마지막에 거절한다.

VT_LPSTR 속성(`\\x1e\\x00\\x00\\x00` + 길이 DWORD 뒤에 오는 문자열)은 NUL 로
덮어 빈 문자열이 되게 한다. 선언된 길이는 그대로 두므로 그 뒤 오프셋이
움직이지 않는다. 그 밖의 자리는 공백으로 덮는다. `WRITEACCESS` 가 이미
공백 패딩 필드라 공백이 그 필드의 본래 모양이다.

쓰는 법:

    strip-xls-pii.py 원본.xls 결과.xls --scan 홍길동 "Gildong Hong"

`--scan` 에 적은 값은 지운 뒤 세 인코딩으로 다시 찾는다. 하나라도 남으면
1 로 끝난다.
"""

import argparse
import sys

ENCODINGS = (("utf-16-le", "UTF16"), ("cp949", "CP949"), ("utf-8", "UTF8"))
LPSTR_MARKER = b"\x1e\x00\x00\x00"


def occurrences(raw: bytes, needle: bytes) -> list[int]:
    found, start = [], 0
    while True:
        i = raw.find(needle, start)
        if i < 0:
            return found
        found.append(i)
        start = i + 1


def is_lpstr_value(raw: bytes, offset: int) -> bool:
    """속성 집합의 문자열인지 본다. 타입 마커와 길이 DWORD 가 바로 앞에 온다."""
    return offset >= 8 and raw[offset - 8 : offset - 4] == LPSTR_MARKER


def blank(raw: bytearray, offset: int, length: int, wide: bool) -> str:
    if is_lpstr_value(raw, offset):
        raw[offset : offset + length] = b"\x00" * length
        return "속성값 → 빈 문자열"
    filler = b"\x20\x00" if wide else b"\x20"
    raw[offset : offset + length] = filler * (length // len(filler))
    return "그 밖 → 공백"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("source")
    ap.add_argument("target")
    ap.add_argument("--scan", nargs="+", required=True, help="지우고 다시 찾을 값")
    args = ap.parse_args()

    original = open(args.source, "rb").read()
    raw = bytearray(original)

    for value in args.scan:
        for encoding, tag in ENCODINGS:
            try:
                needle = value.encode(encoding)
            except UnicodeEncodeError:
                continue
            for offset in occurrences(bytes(raw), needle):
                how = blank(raw, offset, len(needle), encoding == "utf-16-le")
                print(f"  {value!r} [{tag}] off={offset:#08x} {how}")

    if len(raw) != len(original):
        print(f"✗ 길이가 {len(original)} → {len(raw)} 로 바뀌었습니다. 쓰지 않습니다.")
        return 1

    open(args.target, "wb").write(raw)

    survivors = []
    for value in args.scan:
        for encoding, tag in ENCODINGS:
            try:
                needle = value.encode(encoding)
            except UnicodeEncodeError:
                continue
            if needle in raw:
                survivors.append(f"{value!r} [{tag}]")
    if survivors:
        print("✗ 아직 남아 있습니다: " + ", ".join(survivors))
        return 1

    print(f"✓ {args.target} ({len(raw):,}바이트, 원본과 같음). --scan 값 전부 사라짐.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
