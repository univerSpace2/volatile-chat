# 프론트엔드 명세서 (React)

## 1. 목적과 범위
- 1분 소멸 채팅 MVP의 React 클라이언트 구현 명세다.
- 본 문서는 `/Users/universpace/coding-universe/volatile-chat/docs/spec/realtime-contract.md`를 그대로 소비하는 것을 전제로 한다.
- 화면은 `JoinView`와 `ChatView` 두 상태를 중심으로 구성한다.

## 2. 기술 스택
- Framework: React + TypeScript
- Realtime Client: `socket.io-client`
- 상태 관리: React 기본 상태(`useState`, `useReducer`, `useMemo`) 범위 내
- 라우팅: 단일 페이지(라우터 불필요)

## 2.1 실행/연결 포트
- 프론트 개발 서버 포트: `4000` (고정)
- 백엔드 서버 포트: `7070` (고정)
- 소켓 연결 기준 URL: `http://localhost:7070/chat`

## 3. 화면 상태 모델

### 3.1 상위 화면 상태
- `JoinView`: 닉네임 입력/입장
- `ChatView`: 참가자 목록 + 메시지 목록 + 입력창

### 3.2 연결 상태 (`connection`)
```ts
type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";
```

`JoinView`/`ChatView` 위에서 보조 상태로 사용한다.

## 4. 로컬 상태 스키마
```ts
type TimestampMs = number;

interface ClientState {
  clientId: string;
  nickname: string;
}

interface ParticipantSummary {
  clientId: string;
  nickname: string;
  joinedAt: TimestampMs;
}

interface ChatMessage {
  messageId: string;
  clientMessageId: string;
  clientId: string;
  nickname: string;
  text: string;
  createdAt: TimestampMs;
  expiresAt: TimestampMs;
}

interface UiError {
  code:
    | "INVALID_NICKNAME"
    | "RATE_LIMITED"
    | "MESSAGE_TOO_LONG"
    | "EMPTY_MESSAGE"
    | "NOT_JOINED";
  message: string;
  event: "join" | "send_message" | null;
  ts: TimestampMs;
}

interface ChatStore {
  connection: ConnectionState;
  client: ClientState | null;
  participants: ParticipantSummary[];
  messages: ChatMessage[];
  clockOffsetMs: number; // serverNow - Date.now()
  errors: UiError[];
}
```

## 5. 소켓 연결 및 이벤트 처리

## 5.1 연결 정책
- 소켓 네임스페이스: `/chat`
- `JoinView`에서 사용자 제출 시 소켓 연결(또는 기존 소켓 재사용) 후 `join` emit
- `socket.io` 자동 재연결 활성화
- 재연결 성공 시 마지막 닉네임으로 `join` 재전송

## 5.2 수신 이벤트 처리 규칙
- `joined`
  - `client`, `participants`, `messages` 전체를 스냅샷으로 교체
  - `clockOffsetMs = serverNow - Date.now()` 갱신
  - 화면 전환: `JoinView -> ChatView`
- `participant_joined`
  - `participants` upsert (`clientId` 기준)
- `participant_left`
  - `participants`에서 해당 `clientId` 제거
- `message_created`
  - `messages` upsert (`messageId` 기준)
  - 정렬 유지: `createdAt ASC`, 동률 `messageId ASC`
- `message_expired`
  - `messages`에서 `messageId` 제거
- `error`
  - `errors`에 append (최신 우선 UI 표시 가능)

## 5.3 송신 이벤트 처리 규칙
- `join`
  - payload: `{ nickname }`
  - 전송 전 `trim()` 후 빈값이면 클라이언트에서 즉시 차단
- `send_message`
  - payload: `{ clientMessageId, text }`
  - 전송 전 검증:
    - `trim()` 빈값이면 차단
    - 길이 > 500이면 차단
  - 서버가 최종 권한이므로 클라이언트 검증 통과 후에도 `error` 처리를 반드시 유지

## 6. 시간 동기화 및 표시 기준
- 서버 기준 시간 계산:
```ts
const correctedNow = Date.now() + clockOffsetMs;
```
- `clockOffsetMs`는 `joined.serverNow` 수신 시 갱신한다.
- 메시지 표시/투명도/제거는 `correctedNow`를 기준으로 계산한다.

## 7. 60초 비선형 페이드 명세

## 7.1 투명도 함수 (필수)
```ts
function getOpacity(ageMs: number): number {
  const ageSec = ageMs / 1000;
  if (ageSec >= 60) return 0;
  if (ageSec <= 40) {
    return 1 - 0.3 * (ageSec / 40);
  }
  return 0.7 * (1 - (ageSec - 40) / 20);
}
```

의미:
- `0s -> 40s`: `1.0 -> 0.7` (천천히 감소)
- `40s -> 60s`: `0.7 -> 0.0` (빠르게 감소)
- `>= 60s`: 렌더 제거 대상

## 7.2 렌더 제거 규칙 (필수)
- `ageMs >= 60000` 이면 목록에서 렌더하지 않는다.
- 서버 `message_expired` 수신 시 즉시 제거한다.
- 즉, 로컬 시간 기반 제거와 서버 이벤트 제거를 모두 허용하되, 서버 이벤트가 최종 정합성 기준이다.

## 7.3 CSS 애니메이션 사용 정책 (허용)
아래 방식 사용을 허용한다:
```css
@keyframes fadeMessage {
  0% { opacity: 1; }
  66.666% { opacity: 0.7; }
  100% { opacity: 0; }
}
```

```ts
style={{
  animationName: "fadeMessage",
  animationDuration: "60000ms",
  animationTimingFunction: "linear",
  animationFillMode: "forwards",
  animationDelay: `-${ageMs}ms`,
}}
```

주의:
- 동기화된 과거 메시지(`joined.activeMessages`)에도 `animation-delay: -ageMs`를 적용해 즉시 맞는 진행률로 표시한다.
- 테스트 용이성을 위해 JS `getOpacity()`를 기준 로직으로 유지하고, CSS는 시각 구현 수단으로 사용한다.

## 8. 메시지 정렬/중복 처리
- 정렬은 항상 다음 비교식을 사용한다:
```ts
messages.sort((a, b) => (a.createdAt - b.createdAt) || a.messageId.localeCompare(b.messageId));
```
- 같은 메시지가 중복 수신될 수 있으므로 `messageId` 기준 upsert 후 정렬한다.

## 9. UX 규칙
- `JoinView`
  - 닉네임 입력 후 Enter/버튼으로 입장
  - 서버 오류 `INVALID_NICKNAME` 시 에러 문구 표시
- `ChatView`
  - 상단: 참가자 목록
  - 중앙: 메시지 목록(투명도 반영)
  - 하단: 입력창 + 전송 버튼
  - 전송 제한(`RATE_LIMITED`) 오류는 짧은 토스트 또는 인라인 경고로 노출

## 10. 프론트 테스트 명세

### 10.1 단위 테스트
- `getOpacity()` 경계값:
  - `age=0ms` -> `1`
  - `age=20000ms` -> `0.85`
  - `age=40000ms` -> `0.7`
  - `age=50000ms` -> `0.35`
  - `age>=60000ms` -> `0`
- 정렬 함수가 `createdAt` 우선, 동률 `messageId` 보조 정렬을 지키는지 검증

### 10.2 컴포넌트 테스트
- `joined` 수신 시 `JoinView`에서 `ChatView`로 전환되는지
- `message_created` 수신 시 메시지가 추가되고 opacity가 기대값으로 계산되는지
- `message_expired` 수신 시 즉시 목록에서 제거되는지

### 10.3 E2E 테스트
- 사용자 A/B 동시 접속 후 메시지 전파 확인
- A가 새로고침 후 재입장 시 `joined.activeMessages` 기반 복원 확인
- 로컬 시계 차이가 있어도 만료 시점 표시가 서버 기준으로 수렴하는지 확인

## 11. 수용 기준 체크리스트
- 계약서 이벤트명/필드명/오류코드와 100% 일치
- 화면 상태는 `JoinView`, `ChatView` 2개를 기본으로 유지
- 페이드 규칙이 40초 완만 + 20초 급격으로 동작
- `createdAt ASC` + `messageId ASC` 정렬을 일관되게 적용
