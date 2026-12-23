"""학교 축제 설정. 아래 두 줄의 표시 사이를 수정하면 온라인판에도 적용됩니다."""

from random import randrange
import random
# BEGIN FESTIVAL SETTINGS
SETTINGS = {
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


def draw():
    op=random.random()
    digits= (randrange(10), randrange(10), randrange(10))
    if len(set(digits))==1 and op <= 0.2:
        return(7,7,7)
    for i in range(10):
        if digits.count(i)==2 and op <= 0.5:
            return (i,i,i)
    return digits


def judge(digits):
    """정확한 배열이 먼저, 그 다음 세 자리 일치, 두 자리 일치, 나머지 순입니다."""
    key = "".join(map(str, digits))
    kinds = {1: "triple", 2: "double", 3: "miss"}
    label, effect = SETTINGS["special"].get(key, SETTINGS[kinds[len(set(digits))]])
    return label, bool(effect)
