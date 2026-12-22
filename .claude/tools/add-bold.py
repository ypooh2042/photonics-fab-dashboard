#!/usr/bin/env python3
"""소유자 원고에 굵게 표시만 더한다.

왜 스크립트인가. 손으로 고치면 문장을 다듬고 싶은 유혹이 생기고, 실제로 한 번
소유자 문단을 통째로 날린 적이 있다. 이 도구는 `**` 두 쌍을 끼우는 것 말고는
아무것도 못 한다. 끼운 뒤 전부 떼어내 원본과 바이트가 같은지 확인하고, 다르면
파일을 쓰지 않는다. 검토자는 이 스크립트를 다시 돌려 같은 결과를 얻는다.
"""
import re, sys, pathlib

def apply(path, sentences):
    p = pathlib.Path(path)
    before = p.read_text(encoding="utf-8")
    after = before
    for s in sentences:
        if after.count(s) != 1:
            sys.exit(f"{path}: {after.count(s)}번 나옴, 1번이어야 함 → {s[:40]}")
        if f"**{s}**" in after:
            sys.exit(f"{path}: 이미 굵게임 → {s[:40]}")
        after = after.replace(s, f"**{s}**", 1)

    strip = lambda t: re.sub(r"\*\*", "", t)
    if strip(after) != strip(before):
        sys.exit(f"{path}: 굵게를 떼면 원본과 달라진다. 쓰지 않음")
    if strip(before) != before.replace("**", ""):
        sys.exit("불변식 검사 자체가 틀렸다")
    p.write_text(after, encoding="utf-8")
    return len(sentences)

CLEANING = [
    "오염은 대부분 먼지 입자나 유기물이라, 그 둘을 떼어내는 데 특화된 세정 약품을 많이 씁니다.",
    "연구실 수준에서는 대부분 다루기 간편한 습식 세정 방식을 많이 활용합니다.",
    "아래 구성비와 온도는 일반적으로 쓰는 범위이고, 실제 연구실에서 사용하는 값은 레시피에 들어 있습니다.",
    "표면 유기물을 녹여내는 것이 목적입니다.",
    "그런데 아세톤은 휘발성이 강하기 때문에 이 상태에서 바로 칩을 꺼내면 아세톤이 증발하면서 녹은 오염물이 표면에 재부착됩니다.",
    "순서가 이렇게 정해진 이유는 섞이는 성질 때문입니다.",
    "보통 각 단계를 5~10분씩 담그고, 세정 용액이 담긴 비커를 초음파 세척기에 넣습니다.",
    "하지만 아세톤의 세정력에 한계가 있어, 산 기반 세정만큼 깨끗해지지는 않습니다.",
    "유기 용매라서 금속에 쓸 수 있다는 점이 가장 큰 장점입니다.",
    "하지만 생식독성 물질로 분류되어 유해성이 크므로 다룰 때 조심해야 하고, 환기에 신경 써야 합니다.",
    "고온 공정 전에 금속 오염까지 없애야 할 때 쓰는 두 단계 묶음입니다.",
    "레시피를 고르면 단계 순서와 각 단계의 값이 한꺼번에 채워지고, 그 뒤에 직접 고쳐도 됩니다.",
]

CHIP_PREP = [
    "뒤에 오는 모든 공정이 수행될 기판을 고르고, 장비에 들어가는 크기의 칩을 준비하는 단계입니다.",
    "전자빔 공정을 직접 하는 경우에는 본인이 사용할 카세트 윈도우에 맞게 칩 크기를 자유롭게 정하면 됩니다.",
    "다만 뒤에 올 공정을 바꿔야 할 수 있으니, 유의사항을 본인이 잘 알아보고 공정을 설계해야 합니다.",
    "칩은 창 위에 걸쳐서 놓입니다.",
]

if __name__ == "__main__":
    for path, sents in (("docs/cleaning/step-descriptions.md", CLEANING),
                        ("docs/chip_prep/step-descriptions.md", CHIP_PREP)):
        print(f"{path}: 굵게 {apply(path, sents)}개 추가")
