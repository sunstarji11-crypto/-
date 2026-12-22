"""학교 축제 설정. 수정한 다음 서버를 껐다 켜세요."""

from random import randrange

# 정지를 누른 뒤 1, 2, 3번 화면이 각각 멈추기까지 걸리는 초
STOP_SECONDS = (1.8, 2.7, 3.6)


def draw():
    """작동을 누를 때 딱 한 번 실행. 세 자리에는 각각 0~9가 들어갑니다."""
    return (randrange(10), randrange(10), randrange(10))


def judge(digits):
    """위에서 처음 맞는 규칙이 적용됩니다. (화면에 띄울 문구, 색종이 효과 여부)"""
    left, middle, right = digits

    if digits == (7, 7, 7):
        return "럭키 세븐!", True
    if left == middle == right:
        return "트리플!", True
    if left == middle or middle == right or left == right:
        return "더블!", True
    return "아쉽다! 다음 기회에", False
