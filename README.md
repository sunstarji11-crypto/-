<p align="center"><img src="web/logo.svg" width="460" alt="LUCKY SLOT"></p>

# 학교 축제용 슬롯머신

## [온라인 슬롯머신 바로 열기](https://lucky-slot-festival.sunstarji11.chatgpt.site/)

네 노트북이 인터넷에 연결되어 있으면 된다. **설치 없이 네 대에서 똑같은 주소를 연다.**

1. 왼쪽 노트북에서 **1**, 가운데에서 **2**, 오른쪽에서 **3**을 누른다. 숫자 화면 오른쪽 위에서 전체 화면을 켤 수 있다.
2. 네 번째 노트북은 첫 화면에 두고 세 개의 **연결됨** 표시를 확인한다. 처음에는 **화면 연결 3 / 3**도 뜬다.
3. **작동**을 누르면 온라인 서버가 세 숫자를 한 번 뽑는다. 버튼이 **정지**로 바뀌고 숫자가 회전한다. 스페이스바도 같은 역할을 한다.
4. **정지**를 누르면 1·2·3번이 각각 1.8초, 2.7초, 3.6초에 멈춘다. 세 자리 모두 멈추면 판정이 뜬다. 중간에 새로고침해도 같은 회차를 이어 간다.

**행사용 주소**에는 `?room=` 뒤에 운영진만 아는 긴 영문·숫자 조합을 붙인다. 예를 들어 `https://lucky-slot-festival.sunstarji11.chatgpt.site/?room=my-event-2026`에서 `my-event-2026`을 영문·숫자 조합으로 바꾼다. 코드는 1~60자이며 하이픈과 밑줄도 쓸 수 있다. 네 대에서 물음표 뒤까지 같은 주소를 사용한다. 링크를 아는 사람은 작동·정지할 수 있다. 위 기본 링크는 모두가 공유하는 방이므로 축제 리허설과 본행사에는 각기 다른 코드를 권장한다. 방별로 최근 회차와 결과, 자리별 접속 확인 시각이 저장된다.

## GitHub에서 결과와 효과 바꾸기

[**rules.py**](rules.py)의 `SETTINGS` 안을 수정하고 `festival-slot` 브랜치에 저장한다. 이 부분은 온라인 서버와 로컬 Python 서버가 함께 읽는다.

| 항목 | 의미 |
| --- | --- |
| `times` | 정지 버튼을 누른 뒤 각 자리가 멈출 때까지의 시간. 초 단위로 1~60 사이의 수 세 개를 넣는다. |
| `special` | 정확히 일치하는 배열을 가장 먼저 판정한다. 0으로 시작해도 큰따옴표 안에 세 자리를 모두 쓴다. |
| `triple` | 특별 배열을 제외하고 세 숫자가 모두 같을 때 |
| `double` | 두 숫자만 같을 때 |
| `miss` | 숫자가 모두 다를 때 |

예를 들어 012에 특별상을 추가하려면 `special` 부분을 아래처럼 바꾼다. 각 문구 다음의 1은 색종이 효과를 켜고 0은 끈다.

```python
    "special": {
        "777": ["럭키 세븐!", 1],
        "012": ["축제 특별상!", 1]
    },
```

온라인판은 `# BEGIN FESTIVAL SETTINGS`와 `# END FESTIVAL SETTINGS` 사이에서 설정값만 읽는다. 두 표시를 유지하고 큰따옴표와 숫자를 사용한다. 설정 안에 주석이나 마지막 항목 뒤의 쉼표를 넣지 않는다. Python 함수 본문을 직접 바꾸면 로컬판에만 반영된다. 서버가 시작 시점에 판정을 정하므로 감속 중에 설정을 바꿔도 이번 결과는 유지된다.

## 숫자 그림 바꾸기

<p align="center"><img src="web/images/1.svg" width="68" alt="1"> <img src="web/images/2.svg" width="68" alt="2"> <img src="web/images/3.svg" width="68" alt="3"></p>

1. [**web/images**](https://github.com/sunstarji11-crypto/-/tree/festival-slot/web/images)에서 **Add file → Upload files**를 선택한다.
2. 바꾸고 싶은 숫자만 소문자 확장자로 `0.png`부터 `9.png`까지 올린다. 정사각형에 가까운 PNG가 좋다. 예를 들어 `7.png`를 추가하면 판정상 숫자 7에 그 그림이 뜬다. 기본 SVG는 남겨 둔다. 화면 선택용 1·2·3은 그대로다.
3. **festival-slot** 브랜치에 저장한다. 공개 저장소이므로 공개할 수 있는 이미지만 올린다.

설정과 그림은 GitHub와 서버의 캐시 때문에 반영까지 몇 분이 걸릴 수 있다. 이후 네 화면을 새로고침하고 리허설한다. 설정 형식이 잘못됐거나 GitHub에 연결하지 못하면 마지막으로 읽은 설정 또는 배포된 기본값을 쓴다. PNG를 가져올 수 없으면 기본 숫자를 표시한다.

## GitHub Pages 주소도 사용하려면

[Pages 설정](https://github.com/sunstarji11-crypto/-/settings/pages)에서 **Deploy from a branch → festival-slot → /docs → Save**를 선택한다. [docs/index.html](docs/index.html)은 방 코드를 유지하며 온라인 게임으로 연결한다. 맨 위의 온라인 링크는 이 설정과 무관하게 사용할 수 있다.

## 인터넷이 안 될 때 사용하는 로컬판

[프로젝트 ZIP 받기](https://github.com/sunstarji11-crypto/-/archive/refs/heads/festival-slot.zip)

- 조작용 노트북에 Python 3.10 이상을 설치하고 ZIP을 푼다. Windows는 `start.bat`, macOS·Linux는 `python3 server.py --open`으로 시작한다. 서버 창을 열어 둔다.
- 네 대를 기기 간 통신이 허용되는 같은 공유기나 핫스팟에 연결한다. 표시 노트북은 서버 창에 적힌 **표시 노트북** 주소에 접속한다. `127.0.0.1`은 조작용 노트북에서만 쓴다. 로컬판과 온라인판은 별도 방이므로 네 대 모두 같은 방식을 사용한다.
- 조작용 PC에서만 명령을 내리려면 `python server.py --open --local-control`로 실행한다. 포트가 이미 사용 중이면 `--port 8080`을 추가한다. 외부 인터넷에 포트를 열지 않는다.
- 로컬판은 압축을 푼 폴더의 설정과 이미지를 사용한다. 수정 후 서버를 재시작하고 네 화면을 새로고침한다. 서버 재시작 시 로컬 회차가 초기화된다.

## 개발 및 테스트

- Python 서버 테스트는 `python -m unittest -v`로 실행한다. 기본 판정을 바꿨다면 예상값도 바꾼다.
- 온라인판은 [온라인 서버](online/worker.js)와 [브라우저 동기화](online/cloud.js)를 사용한다. 서버가 각 회차를 데이터베이스에 저장하고 브라우저가 상태를 주기적으로 확인한다. 화면 연결 표시가 사라지기까지 약 15초가 걸린다.
- Python 3.10 이상과 Node.js 24 환경에서 `python3 online/build.py` 후 `node online/test.mjs`로 온라인판을 테스트한다. `npm run dev`로 테스트용 서버를 열 수 있다. 이 서버는 메모리 SQLite와 로컬 설정 및 이미지를 사용한다.
- 온라인판의 코드 변경은 서버 재배포가 필요하다. 운영 서버는 Cloudflare Worker 모듈과 D1의 `DB` 바인딩, [테이블 정의](online/drizzle/0000_games.sql)를 사용한다. 위에 설명한 설정과 PNG 변경은 재배포 없이 불러온다.
