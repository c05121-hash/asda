# 다락

캐릭터와 1:1로 대화하는 AI 캐릭터 채팅 웹서비스 (샘플 단계). Next.js 16 + Gemini(Vertex AI).

## 실행

```bash
npm install
cp .env.example .env.local   # GEMINI_API_KEY 값을 채운다 (커밋 금지)
npm run dev                  # http://localhost:3000
```

| 환경변수 | 설명 |
| --- | --- |
| `GEMINI_API_KEY` | Google Cloud Vertex AI(익스프레스 모드) API 키. 서버에서만 읽는다. |
| `GEMINI_USE_VERTEX` | Vertex AI 키면 `true`, Google AI Studio 키면 `false` |
| `GEMINI_MODEL` | 대화 모델. 기본 `gemini-3-flash-preview` |
| `GEMINI_IMAGE_MODEL` | 프로필 이미지 생성 모델. 기본 `gemini-2.5-flash-image` |
| `DATA_DIR` | (선택) 사용자 캐릭터 임시 저장 폴더. 기본 `.data/` |

## 화면

| 경로 | 내용 |
| --- | --- |
| `/` | 탐색: 공개 캐릭터 + 기본 캐릭터 |
| `/characters/[id]` | 캐릭터 소개, 대화 시작 |
| `/chat/[id]` | 대화 (스트리밍) |
| `/chats` | 내 대화 목록 |
| `/create` | 캐릭터 만들기·공개 |
| `/characters/[id]/edit` | 내 캐릭터 수정·삭제 |
| `/me` | 내가 만든 캐릭터 |

모바일은 하단 탭, PC(768px 이상)는 왼쪽 사이드바로 이동한다.

## 현재 단계의 임시 구현 (로그인 전)

- 신원: 브라우저마다 발급하는 익명 쿠키 `darak_uid`. 이 쿠키로 내 캐릭터 수정 권한을 판단한다.
- 사용자 캐릭터: 서버의 `.data/characters.json` (`src/lib/store.ts`). 서버리스(Vercel)에서는 유지되지 않으므로 Supabase로 교체 예정.
- 대화 기록: 브라우저 localStorage.
- 프로필 이미지: 만들기 화면에서 2D 일러스트/실사 중 골라 생성 (`POST /api/avatars`). 512px WebP로 `.data/avatars/`에 저장, Supabase Storage로 교체 예정. 기본 캐릭터 이미지는 `public/characters/`.
- 성인 캐릭터: 19세 이상 자가 확인 후 이용. 정식 서비스 전 본인인증으로 교체 필요.
- 메시지 한도 없음 (한 번에 2,000자 제한만 있음).
