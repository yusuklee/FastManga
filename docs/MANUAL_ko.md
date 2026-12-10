# 사용 설명서

[English](../MANUAL.md) | 한국어 | [简体中文](MANUAL_zh-CN.md) | [日本語](MANUAL_ja.md)

## 1. 번역
- 우상단에 있는 process 버튼을 눌러주세요  
![process 버튼](../manual/설명1.png)

- 현재 페이지가 기본으로 선택이 됩니다.
- Text는 일반대사(말풍선, 나레이션, 캡션) 번역을 sound effects 는 효과음을 나타냅니다.
- 효과음도 번역하고 싶은경우 체크를 하셔야 합니다.
![process 창](../manual/설명2.png)

## 2. API key
- 처음 사용하시게될 경우에는 api key가 필요하게 될텐데 제미나이를 사용하시는것을 추천드립니다.
- 안내하는 주소로 들어가여 key를 발급받아 입력해주세요.
- Claude Code · Codex 구독이 있으면 설정 → 번역 모델 → 방식에서 고르세요. 키 없이 됩니다.

![API key](../manual/설명3.png)
- 번역 퀄리티는 flash 가 더좋으나 느리고 안될때가 좀있습니다. 퀄리티를 중시하면 flash 로 하시고 상관없으시면 flash lite를 추천드립니다.
- flash 가 **api 호출 횟수 제한**이 있기때문에 하실거면 한번에 여러장을 번역하시기 바랍니다.

## 3. 결과

- 번역이 완료된 경우 우측에 페이지의 대사들이 뜨며 글을 수정하거나 폰트를 변경하실수 있습니다.
- 우측상단 export 를 눌러 내보낼수 있습니다.
- original -> 원본 , Erased -> 글자 인페인팅 , Translated -> 번역 완성본
![결과](../manual/image-7.png)

## 4. 도구 줄
- 그림 왼쪽 위: 고르기 · 손바닥 · 영역 추가 · 휴지통 · 잇기 · 지우기 붓 · 검열 붓 · 쪽 초기화 · 숨기기

![도구](../manual/tools.webp)

- 영역 추가: 앱이 못 찾은 글자를 네모로 그리고 PROCESS → 새 상자만 번역
![영역 추가](../manual/add_area.webp)

- 상자 옮기기: Original · Erased 보기에서 상자를 눌러 끌기, 손잡이로 크기
![상자 옮기기](../manual/move_box.webp)

- 잇기: 떨어진 두 상자를 한 단어로 읽게 연결
- ex ) 콰 (중간에 캐릭터) 앙 -> 이때 서로 연결하지 않으면 콰 ->한글자 번역이 되어 어색해집니다.
![이은 상자](<../manual/스크린샷 2026-11-23 205408.png>)

- 지우기 붓: 칠한 곳을 지움 (LaMa / FLUX)
![지우기 붓](../manual/brush.webp)

## 5. 화면 보기
- 오른쪽 아래 % 버튼 → − / +
- Ctrl + 휠 = 확대 · 축소, Ctrl + 0 = 화면 맞춤, 손바닥 = 끌어서 이동

![확대](../manual/zoom.webp)

## 6. TEXT 칸
- Unmove · Direction(가로/세로) · Erase(다시 지우기) · Render(다시 그리기) · Delete(원본으로)
![버튼](../manual/text_buttons.webp)

- 톱니바퀴: Erase = LaMa / FLUX, Render = 폰트 / Codex
![톱니바퀴](../manual/gears.webp)

## 7. CHAT (Claude Code · Codex)
- TEXT 옆 CHAT 탭에 말로 시키기: 번역 검수 · 못 찾은 글자 찾기 · 덜 지워진 곳 다시 지우기
- 이 PC 에 로그인된 Claude Code · Codex 를 씀 (구독, API 키 X)

![CHAT](../manual/chat.webp)

- 톱니바퀴: 누가(Claude Code / Codex) · 모델 · 생각 수준
![CHAT 톱니바퀴](../manual/chat_gear.webp)

## 8. Agent detect
- 번역 없는 상자(새로 그린 상자 등)를 고르면 Agent detect 버튼 → 원문 · 번역을 채워 줌
- 그다음 PROCESS 나 Render 로 그리기

![Agent detect](../manual/agent_detect.webp)

## 9. 검열 붓
- 칠한 곳은 Claude Code · Codex 에 회색으로 가려서 보냄 (내보낸 그림엔 없음)
- Hide / Unhide / Clear

![검열 붓](../manual/censor.webp)

## 10. Codex 효과음 그리기
- 설정 → 모델 → 효과음 그리기 → Codex: 원문 느낌 그대로 효과음을 그려 줌
- 그림 모델 Flare(빠름) / Sunburst(최고), Quality

![Codex 설정](../manual/codex_settings.webp)

- TEXT 칸 Render 톱니바퀴 → Codex: 고른 효과음을 한꺼번에 다시 그림
![Codex Render](../manual/codex_render.webp)

## 11. 설정
- 우하단의 settings 를 눌러 언어, 모델을 변경하실수 있습니다.
- 효과음 폰트는 모델 탭의 효과음 그리기에서 큰 글씨 · 작은 글씨마다 고릅니다.

![설정: 언어](../manual/settings_language.webp)

- ocr은 글자를 읽는 모델로 기본은 HAYAI고 만약 장문일시 paddle ocr로 변경을 추천드립니다.
![설정: 모델](../manual/settings_models.webp)

- **문턱값**(모델 탭) = 탐지기가 얼마나 확실할 때 상자로 남길지 정하는 값입니다. 기본값: 글자 0.25 · 효과음 0.4 (0.1 ~ 0.95).
- 낮추면 → 더 많이 찾지만 글자가 아닌 것도 잡습니다. 높이면 → 잘못 잡는 상자가 줄지만 놓치는 것이 늘어납니다.
- 효과음을 놓칠 때 → 효과음 값을 낮춥니다(예: 0.3). 장식이 효과음으로 잡혀 지워질 때 → 높입니다(예: 0.5).
- 다음 **PROCESS** 부터 적용됩니다. 이미 처리한 쪽은 상자가 그대로라서 **쪽 초기화**를 누른 뒤 다시 PROCESS 합니다.
![설정: 문턱값](../manual/settings_thresholds.webp)

## 12. 번외
- 방향키로 페이지를 넘길수있으며 f를 누르면 전체화면으로 볼수있습니다.
- repeat은 화면을 자동으로 넘겨주는 기능으로 사용자가 간격조정을 할수있으며 끝에도달하면 처음으로 돌아갑니다.
- 화면 오른쪽 위 ? = 기능별 설명 · 단축키
![repeat](../manual/image-10.png)
