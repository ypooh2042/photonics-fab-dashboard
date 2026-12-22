#!/usr/bin/env python3
"""공정 설명에 붙는 스크린샷에 빨간 네모와 가림막을 그린다.

소유자가 2026-12-01에 맡겼다. `내가 일일이 빨간네모표시 하기 귀찮거덩? 앞으로 내가
스크린샷 올려주면 너가 거기에 문맥에 맞춰서 네모표시 해줘라잉.`

**좌표를 비율(0~1)로 받는 것이 이 스크립트의 요점이다.** 내가 이미지를 볼 때 하네스가
원본이 아니라 축소본을 보여준다. 2094×890 이미지가 2000×850으로 와서 ×1.05 보정이
필요했던 적이 있다. 픽셀로 받으면 그 보정을 매번 손으로 해야 하고, 한 번 빼먹으면 네모가
어긋난다. 비율로 받으면 축소본에서 눈대중한 값을 그대로 넣어도 맞는다.

선 두께는 이미지 폭에 비례시킨다. 해상도가 다른 스크린샷들에 같은 굵기를 쓰면 작은
그림에서는 뭉개지고 큰 그림에서는 안 보인다. 소유자가 직접 그린 기존 네모가 2094px 폭에
4px이었고 그 비율을 따랐다.

가림막은 공개 저장소 때문이 아니라 제3자 정보 때문에 남겨 둔다. 사이트는 로그인 뒤라
연구실 사람의 실명은 괜찮지만, 다른 학생의 신청 건이나 비밀번호가 찍힌 화면은 가려야
한다.

사용법:

    python3 .claude/tools/annotate-screenshot.py <원본> <결과> '<사각형 JSON>'

사각형은 `[x0, y0, x1, y1]`을 0~1 비율로 적는다. 왼쪽 위가 (0, 0)이다.

    '[{"box": [0.10, 0.26, 0.29, 0.34]}, {"mask": [0.59, 0.14, 0.68, 0.20]}]'
"""

import json
import sys

from PIL import Image, ImageDraw

RED = (255, 0, 0, 255)
BLACK = (0, 0, 0, 255)


def to_pixels(rect: list[float], size: tuple[int, int]) -> tuple[int, int, int, int]:
    width, height = size
    x0, y0, x1, y1 = rect
    box = (round(x0 * width), round(y0 * height), round(x1 * width), round(y1 * height))
    if box[0] >= box[2] or box[1] >= box[3]:
        raise ValueError(f"사각형이 뒤집혔거나 넓이가 0이다: {rect}")
    return box


def annotate(source: str, target: str, rects: list[dict]) -> None:
    image = Image.open(source).convert("RGBA")
    draw = ImageDraw.Draw(image)
    stroke = max(2, round(image.size[0] / 500))

    for rect in rects:
        if "box" in rect:
            draw.rectangle(to_pixels(rect["box"], image.size), outline=RED, width=stroke)
        elif "mask" in rect:
            draw.rectangle(to_pixels(rect["mask"], image.size), fill=BLACK)
        else:
            raise ValueError(f"`box`도 `mask`도 아니다: {rect}")

    image.save(target)
    print(f"{target} ← {source}, {image.size[0]}×{image.size[1]}, 선 {stroke}px, 사각형 {len(rects)}개")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        print(__doc__)
        sys.exit(2)
    annotate(sys.argv[1], sys.argv[2], json.loads(sys.argv[3]))
