"""학교 축제 설정. 아래 두 줄의 표시 사이를 수정하면 온라인판에도 적용됩니다."""

from random import randrange

# 따옴표는 큰따옴표를 사용합니다. [문구, 효과]에서 1은 색종이 켜기, 0은 끄기입니다.
# BEGIN FESTIVAL SETTINGS
SETTINGS = {
    "times": [1.8, 2.7, 3.6],
    "special": {
        "777": ["럭키 세븐!", 1]
    },
    "triple": ["트리플!", 1],
    "double": ["더블!", 1],
    "miss": ["아쉽다! 다음 기회에", 0]
}
# END FESTIVAL SETTINGS

STOP_SECONDS = tuple(SETTINGS["times"])


def draw():
    """로컬판 추첨. 각 자리에 0~9를 독립적으로 뽑습니다."""
    return (randrange(10), randrange(10), randrange(10))


def judge(digits):
    """정확한 배열이 먼저, 그 다음 세 자리 일치, 두 자리 일치, 나머지 순입니다."""
    key = "".join(map(str, digits))
    kinds = {1: "triple", 2: "double", 3: "miss"}
    label, effect = SETTINGS["special"].get(key, SETTINGS[kinds[len(set(digits))]])
    return label, bool(effect)
