#!/usr/bin/env python3
"""마크다운의 하드랩을 푼다. 한 문단이 한 줄이 된다.

소유자가 2026-12-02에 지적했다. `야 근데 왜 자꾸 중간에 줄바꿈 (\\n) 하는거냐
보기힘들게`. 옵시디언은 창 폭에 맞춰 알아서 접으므로 하드랩은 읽기만 방해한다.

내가 반복해서 틀린 자리라서 도구로 만들었다. 기억에 `마크다운 초안은 옵시디언 기준`
이라고 적어 두고도 임베드 문법만 따르고 줄바꿈 습관은 그대로였다.

건드리지 않는 것. 코드 울타리 안, 표의 행, 제목 줄, 그리고 줄 끝 공백 두 칸(마크다운의
강제 줄바꿈)이다. 목록은 항목 하나가 한 줄이 되도록 이어 붙이되 원래 들여쓰기를 지킨다.

사용법:

    python3 .claude/tools/unwrap-markdown.py <파일...>        # 고친다
    python3 .claude/tools/unwrap-markdown.py --check <파일...>  # 고칠 줄 수만 센다
"""

import re
import sys

LIST = re.compile(r"^(\s*)([-*+]|\d+\.)\s")
HARD_BREAK = re.compile(r"\S {2,}$")
# 임베드만 있는 줄. 옵시디언에서 임베드는 자기 줄에 있어야 블록으로 그려진다.
# 문단에 이어 붙이면 글 안에 인라인으로 들어가 버린다.
EMBED_ONLY = re.compile(r"^\s*(!\[\[[^\]]+\]\]|!\[[^\]]*\]\([^)]*\))+\s*$")


def join(parts: list[str]) -> str:
    return " ".join(p.strip() for p in parts if p.strip())


def unwrap_block(lines: list[str]) -> list[str]:
    first = lines[0]

    if first.lstrip().startswith(("#", "```", "~~~")) or first.lstrip().startswith("|"):
        return lines
    if any(HARD_BREAK.search(l) for l in lines):
        return lines

    if first.lstrip().startswith(">"):
        body = join([re.sub(r"^\s*>\s?", "", l) for l in lines])
        return [f"> {body}"] if body else lines

    if LIST.match(first):
        items: list[list[str]] = []
        indents: list[str] = []
        for line in lines:
            m = LIST.match(line)
            if m is not None:
                items.append([line])
                indents.append(m.group(1))
            elif items:
                items[-1].append(line)
            else:
                items.append([line])
                indents.append("")
        return [indent + join(item) for indent, item in zip(indents, items)]

    return [join(lines)]


def unwrap(text: str) -> str:
    out: list[str] = []
    block: list[str] = []
    fenced = False

    for line in text.split("\n"):
        if line.lstrip().startswith(("```", "~~~")):
            if block:
                out += unwrap_block(block)
                block = []
            fenced = not fenced
            out.append(line)
            continue
        if fenced:
            out.append(line)
            continue
        if line.strip() == "":
            if block:
                out += unwrap_block(block)
                block = []
            out.append(line)
            continue
        # 표·제목·임베드는 자기 줄을 지키므로 블록을 끊는다
        if line.lstrip().startswith(("|", "#")) or EMBED_ONLY.match(line):
            if block:
                out += unwrap_block(block)
                block = []
            out.append(line)
            continue
        # 임베드 바로 다음 줄은 사진 설명이다. 앞 문단에 이어 붙이면 설명이 본문
        # 안으로 섞여 들어간다. 소유자의 규약은 설명 뒤에 빈 줄이지만, 빠뜨린 자리가
        # 전자빔 초안에 둘 있었다.
        if out and EMBED_ONLY.match(out[-1]) and not block:
            out.append(line)
            continue
        # 목록은 문단 중간에서 시작할 수 있다. 그 줄을 앞 문단에 이어 붙이면
        # 목록 전체가 한 줄로 뭉개진다. 표면 세정의 사진 설명줄 바로 아래 주의사항
        # 네 항목이 그렇게 날아갈 뻔했다.
        if LIST.match(line) and block and not LIST.match(block[0]):
            out += unwrap_block(block)
            block = []
        block.append(line)

    if block:
        out += unwrap_block(block)
    return "\n".join(out)


if __name__ == "__main__":
    args = sys.argv[1:]
    check = "--check" in args
    files = [a for a in args if a != "--check"]
    if not files:
        print(__doc__)
        sys.exit(2)

    for path in files:
        with open(path, encoding="utf-8") as handle:
            before = handle.read()
        after = unwrap(before)
        shrank = len(before.split("\n")) - len(after.split("\n"))
        if check:
            print(f"{path}: {shrank}줄 줄어듦")
        elif before != after:
            with open(path, "w", encoding="utf-8") as handle:
                handle.write(after)
            print(f"{path}: {shrank}줄 품")
        else:
            print(f"{path}: 그대로")
