# LUMEN

nemochonk nano in one spark

![LUMEN 게임 캡처](./docs/lumen-screenshot.png)

## 실행

이 폴더를 HTTP 서버로 열어 `index.html`에 접속해.

```bash
uv run python -m http.server 8000 --bind 0.0.0.0
```

Three.js와 폰트는 CDN에서 로드되므로 인터넷 연결이 필요해.

## 컨트롤

- WASD: 이동
- 마우스: 시점
- Space: 점프·수중 상승
- Shift: 달리기
- 좌클릭: 블록 부수기
- 우클릭: 수집한 블록 설치
- 1–6: 블록 선택
- R: respawn
- Esc: 일시정지

## 젬과 점수

- Stage 1: 지면 젬 2개
- Stage 2: 지하 매장 젬 2개
- Stage 3: 블록을 쌓아 올라가야 하는 고지대 젬 2개
- 블록 파괴·조각 수집·combo·남은 시간은 점수를 주지 않아
- 젬 1개 +100, stage clear bonus 250 / 500 / 750
- 결과 화면에서 점수 내역과 로컬 최고 기록 5개를 확인할 수 있어
- 맵의 vertical range와 지하 cavern, climb 공간을 확장했어
