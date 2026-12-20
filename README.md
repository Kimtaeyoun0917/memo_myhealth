# 온기록 — 음성 자동 분류 건강관리

체중, 혈압, 혈당, 심박수, 수면, 운동, 복약, 컨디션을 **말하거나 문장으로 입력하면 자동으로 분류해 기록**하고, 월별 그래프와 CSV·Excel 내보내기까지 제공하는 개인 건강관리 웹앱입니다.

- 🔗 배포 주소: https://kimtaeyoun0917.github.io/memo_myhealth/
- 스택: React 19 · Vite · TypeScript · Tailwind CSS v4 · Firebase(Auth·Firestore) · Chart.js, 서버 측 파싱용 Express + Gemini API(`server.ts`), 선택 백엔드 FastAPI(`backend/health_parser.py`)

## 주요 기능

- **Google 로그인**: Firebase Auth의 Google 계정으로 로그인하고, 기록은 사용자별 Firestore(`/users/{userId}/records`)에 저장됩니다.
- **음성·문장 입력**: 중앙 마이크 버튼(Web Speech API)으로 말하거나 문장을 입력하면 체중(kg), 혈압(수축기/이완기 mmHg), 혈당(mg/dL·공복/식후/수시), 심박수(bpm), 수면(시간), 운동(종류·분), 복약(여부·메모), 컨디션(좋음/보통/피곤/안좋음·메모)으로 자동 분류합니다. 결과를 확인하고 고친 뒤 저장합니다.
- **탭 구성**: 오늘 기록 / 대시보드 / 월별 추이 / 기록 내역
- **대시보드**: 최근 체중·혈압·혈당·심박·수면·운동 그래프(Chart.js)와 최근 복약·컨디션 메모, 혈압·혈당 상태 표시
- **월별 추이**: 월별 평균·최소·최대 지표 요약표와 최근 6개월 수면·운동 그래프
- **목표 설정**: 목표 체중(kg)을 차트 기준선으로 표시
- **샘플 데이터**: 기록이 없을 때 5개월치 샘플 8건을 불러와 화면을 미리 볼 수 있습니다.
- **내보내기**: 전체 기록과 월별 요약을 CSV 또는 Excel(`xlsx`) 파일로 저장
- **보안 규칙**: `firestore.rules`가 본인 문서만 읽고 쓰기, 이메일 인증, 필드·값 범위 검증을 강제합니다(`security_spec.md`, `firestore.rules.test.ts`).

## 파싱 동작 방식

| 환경 | 문장·음성 분류 |
| --- | --- |
| `npm run dev` 로컬 서버(`server.ts`, Express) | `POST /api/parse-health`, `POST /api/voice/parse` → Gemini API로 구조화(`GEMINI_API_KEY` 필요) |
| GitHub Pages 등 정적 호스팅 | `/api/parse-health`가 없으면(404/405) 브라우저 안 `src/utils/localKoreanParser.ts`의 로컬 한국어 파서로 폴백 |

## 로컬 실행

```bash
npm install --legacy-peer-deps
# 프로젝트 루트에 .env 파일을 만들고 GEMINI_API_KEY=... 를 넣습니다 (.env.example 참고)
npm run dev        # tsx server.ts → http://localhost:3000
npm run build      # vite build → dist/ (vite.config.ts 가 dist 를 docs/ 로도 복사)
npm run lint       # tsc --noEmit
```

- 배포: `main` 브랜치에 푸시하면 `.github/workflows/deploy.yml`이 `npm install --legacy-peer-deps` → `npm run build` → GitHub Pages로 배포합니다.
- `vite.config.ts`의 `base`는 `/memo_myhealth/` 입니다.

## 선택: Python 파서 (`backend/`)

```bash
pip install -r backend/requirements.txt
uvicorn backend.health_parser:app --reload --port 8000
```

Web Speech API로 바뀐 한국어 텍스트에서 건강 수치를 정규식으로 추출해 SQLite(`backend/health_records.db`, git 추적 제외)에 저장하는 독립 FastAPI 서버입니다.

## 파일 구성

| 경로 | 설명 |
| --- | --- |
| `index.html`, `src/` | React 앱(화면·컴포넌트·Firebase 서비스·통계/내보내기/로컬 파서) |
| `server.ts` | Express 서버 — 정적 배포와 Gemini 기반 파싱 API |
| `backend/health_parser.py` | FastAPI + SQLite 독립 파서 |
| `firestore.rules`, `firebase-blueprint.json`, `security_spec.md` | Firestore 데이터 구조와 보안 규칙·테스트 명세 |
| `firebase-applet-config.json` | Firebase 웹 앱 설정(공개 클라이언트 식별자) |
| `.github/workflows/deploy.yml` | GitHub Pages 자동 배포 |

> `firebase-applet-config.json`에 Firebase 웹 API 키가 포함되어 있고 이 저장소는 공개 상태입니다. Google Cloud 콘솔에서 이 키에 HTTP 리퍼러 제한(`https://kimtaeyoun0917.github.io/memo_myhealth/*` 등)과 필요한 API만 허용하는 제한을 걸어 두는 것을 권장합니다. 비밀 환경 변수(`GEMINI_API_KEY` 등)는 `.env`에만 두고 커밋하지 마세요(`.gitignore`에 `.env*` 제외).
