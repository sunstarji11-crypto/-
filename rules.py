"""온라인판과 로컬판의 공통 설정. 아래 SETTINGS에서 확률과 판정을 수정하세요."""

import random
from random import randrange

# triple_to_777은 처음부터 세 자리가 같은 경우에만 적용됩니다.
# double_to_triple은 두 자리만 같은 경우에 적용됩니다. 예: 121 → 111
# 확률은 0~1 사이의 수입니다. 0은 끄기, 0.5는 50%, 1은 항상 변환입니다.
# 문구 뒤 1은 색종이 효과 켜기, 0은 끄기입니다.
# 아래 설정 안에는 큰따옴표를 쓰고 마지막 항목 뒤에는 쉼표를 붙이지 마세요.
# BEGIN FESTIVAL SETTINGS
SETTINGS = {
    "triple_to_777": 0.1,
    "double_to_triple": 0.2,
    "times": [1.8, 2.7, 3.6],
    "special": {
        "777": ["잭팟!!!", 1],
        "888": ["심바오.", 0],
        "111": ["Chaos, Chaos!", 0]
    },
    "triple": ["트리플!", 1],
    "double": ["진짜 아쉽다! 다음 기회에", 0],
    "miss": ["아쉽다! 다음 기회에", 0]
}
# END FESTIVAL SETTINGS

STOP_SECONDS = tuple(SETTINGS["times"])
for name in ("triple_to_777", "double_to_triple"):
    if type(SETTINGS[name]) not in (int, float) or not 0 <= SETTINGS[name] <= 1:
        raise ValueError(f"{name}에는 0~1 사이의 숫자를 입력하세요.")


# 아래 함수는 로컬판용입니다. 온라인판은 위 SETTINGS를 읽어 같은 순서로 처리합니다.
def apply_chance(digits, op):
    if len(set(digits)) == 1:
        chance = SETTINGS["triple_to_777"]
        if chance > 0 and op <= chance:
            return (7, 7, 7)
    else:
        chance = SETTINGS["double_to_triple"]
        if chance > 0 and op <= chance:
            for i in digits:
                if digits.count(i) == 2:
                    return (i, i, i)
    return digits


def draw():
    op = random.random()
    digits = (randrange(10), randrange(10), randrange(10))
    return apply_chance(digits, op)


def judge(digits):
    """변환을 마친 숫자로 특별 배열을 먼저 확인합니다."""
    key = "".join(map(str, digits))
    kinds = {1: "triple", 2: "double", 3: "miss"}
    label, effect = SETTINGS["special"].get(key, SETTINGS[kinds[len(set(digits))]])
    return label, bool(effect)
