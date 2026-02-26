# 백엔드 명세서 (NestJS)

## 1. 목적과 범위
- 단일 공용방 실시간 채팅 백엔드를 NestJS로 구현하기 위한 결정완성형 명세다.
- 본 문서는 `/Users/universpace/coding-universe/volatile-chat/docs/spec/realtime-contract.md`의 이벤트 계약을 그대로 구현 대상으로 삼는다.
- 범위 밖: 회원가입/인증, 다중 룸, 파일 업로드, 읽음표시, DM, 관리자 기능.

## 2. 기술 스택
- Runtime: Node.js LTS
- Framework: NestJS
- Realtime: `@nestjs/websockets` + Socket.IO
- Storage: 인메모리만 사용 (DB 없음, SQLite 미사용)

## 3. 아키텍처

### 3.1 모듈 구성
- `ChatModule`
- `ChatGateway`
- `ChatService`
- `ValidationPipe` (DTO 검증)
- `WsExceptionFilter` (`error` 이벤트 표준화)

### 3.2 책임 분리
- `ChatGateway`: 소켓 연결, 이벤트 입출력, 브로드캐스트 경계
- `ChatService`: 도메인 규칙(검증, 속도 제한, 만료, 정렬, 스냅샷)
- `WsExceptionFilter`: 도메인 오류 -> `error` 이벤트 페이로드 매핑

## 4. 데이터 모델 (TypeScript)
```ts
type TimestampMs = number;
type ClientId = string;
type MessageId = string;

type ErrorCode =
  | "INVALID_NICKNAME"
  | "RATE_LIMITED"
  | "MESSAGE_TOO_LONG"
  | "EMPTY_MESSAGE"
  | "NOT_JOINED";

interface Participant {
  socketId: string;
  clientId: ClientId;
  nickname: string;
  joinedAt: TimestampMs;
  lastMessageAt: TimestampMs | null;
}

interface ChatMessage {
  messageId: MessageId;
  clientMessageId: string;
  clientId: ClientId;
  nickname: string;
  text: string;
  createdAt: TimestampMs;
  expiresAt: TimestampMs;
}

interface ExpiryItem {
  messageId: MessageId;
  expiresAt: TimestampMs;
}
```

## 5. 인메모리 저장 구조
- `participants: Map<string /* socketId */, Participant>`
- `messages: Map<MessageId, ChatMessage>`
- `expiryQueue: MinHeap<ExpiryItem>` (키: `expiresAt ASC`)

설계 규칙:
- 단일 프로세스 메모리 상태만 사용한다.
- 서버 재시작 시 상태는 모두 초기화된다.
- 참가자 식별은 `clientId`, 연결 식별은 `socketId`.

## 6. 이벤트 처리 규칙

## 6.1 연결 수립 (`handleConnection`)
- 연결 시점에는 참가자로 간주하지 않는다.
- 클라이언트는 반드시 `join`을 보내야 한다.

## 6.2 `join` 처리
입력 DTO:
```ts
interface JoinRequest {
  nickname: string;
}
```

검증:
- `nickname.trim()` 결과가 비어 있으면 `INVALID_NICKNAME`
- 길이 `1..20` 초과/미만이면 `INVALID_NICKNAME`
- 제어문자 포함 시 `INVALID_NICKNAME`

동작:
1. 현재 `socketId`가 이미 `participants`에 있으면 상태 변경 없이 최신 스냅샷만 `joined`로 재전송(idempotent).
2. 신규 소켓이면 `clientId` 생성 후 `participants`에 저장.
3. 요청자에게 `joined` 전송:
   - `clientId`
   - `serverNow = Date.now()`
   - `participants` 전체 목록(본인 포함)
   - `activeMessages` (만료 전 메시지, 정렬 규칙 적용)
4. 다른 참가자에게 `participant_joined` 브로드캐스트.

## 6.3 `send_message` 처리
입력 DTO:
```ts
interface SendMessageRequest {
  clientMessageId: string;
  text: string;
}
```

검증:
- 참가자 미가입(해당 `socketId` 없음): `NOT_JOINED`
- `text.trim()` 빈값: `EMPTY_MESSAGE`
- 길이 > 500: `MESSAGE_TOO_LONG`
- 전송 속도 제한: 같은 `clientId` 기준 `1000ms` 내 2회차 요청이면 `RATE_LIMITED`

동작:
1. `createdAt = Date.now()`
2. `expiresAt = createdAt + 60000`
3. `messageId` 생성
4. `messages` 저장 + `expiryQueue` push
5. 참가자의 `lastMessageAt = createdAt` 갱신
6. 전체 클라이언트에 `message_created` 브로드캐스트

## 6.4 만료 처리 (`@Interval(500)`)
- 주기: `500ms`
- 알고리즘:
1. `now = Date.now()`
2. `expiryQueue`의 top이 `expiresAt <= now`인 동안 pop
3. pop한 `messageId`가 `messages`에 존재하면 삭제
4. 전체에 `message_expired` 브로드캐스트:
   - `messageId`
   - `expiredAt`은 해당 메시지의 원래 `expiresAt` 값

보장:
- 메시지는 서버에서 단 한 번만 만료 확정된다.
- 클라이언트 로컬 타이머와 무관하게 서버 이벤트가 최종 진실이다.

## 6.5 연결 종료 (`handleDisconnect`)
- 종료 소켓이 참가자였다면 `participants`에서 제거
- 전체에 `participant_left` 브로드캐스트:
  - `clientId`
  - `leftAt = Date.now()`

## 7. 출력 이벤트 스키마 (계약서 일치)
```ts
interface ParticipantSummary {
  clientId: string;
  nickname: string;
  joinedAt: number;
}

interface JoinedEvent {
  clientId: string;
  serverNow: number;
  participants: ParticipantSummary[];
  activeMessages: ChatMessage[];
}

type ParticipantJoinedEvent = ParticipantSummary;

interface ParticipantLeftEvent {
  clientId: string;
  leftAt: number;
}

type MessageCreatedEvent = ChatMessage;

interface MessageExpiredEvent {
  messageId: string;
  expiredAt: number;
}

interface ErrorEvent {
  code: ErrorCode;
  message: string;
  event: "join" | "send_message" | null;
  ts: number;
}
```

## 8. 오류 처리
- 도메인 오류는 커스텀 예외로 발생시키고 `WsExceptionFilter`에서 `error` 이벤트로 직렬화한다.
- 코드 목록은 아래 5개만 사용한다:
  - `INVALID_NICKNAME`
  - `RATE_LIMITED`
  - `MESSAGE_TOO_LONG`
  - `EMPTY_MESSAGE`
  - `NOT_JOINED`

## 9. 구성/환경 변수
- `PORT=7070` (고정)
- `CORS_ORIGIN=http://localhost:4000` (고정)
- `CHAT_TTL_MS=60000`
- `EXPIRY_TICK_MS=500`
- `RATE_LIMIT_WINDOW_MS=1000`
- `MAX_MESSAGE_LENGTH=500`

주의:
- 현재 MVP에서는 값 변경이 계약 변경을 유발할 수 있으므로 상수값 동결을 권장한다.

## 10. 보안 및 운영 기준
- CORS는 명시된 Origin만 허용한다.
- 입력값은 DTO + 서버 비즈니스 검증(공백/길이/제어문자)을 모두 통과해야 한다.
- 로그 필드 표준:
  - `ts`, `event`, `clientId`, `messageId`, `socketId`, `code`
- 최소 로그 이벤트:
  - `join_success`, `join_error`, `message_created`, `message_rejected`, `message_expired`, `participant_left`

## 11. 성능/복잡도
- 메시지 생성: `O(log n)` (`expiryQueue` push)
- 만료 처리: 메시지당 `O(log n)` pop + `O(1)` map delete
- 스냅샷 생성 시 활성 메시지 정렬 필요 (`O(m log m)`), 메시지 수가 작다는 MVP 가정 하에 허용

## 12. 테스트 명세

### 12.1 단위 테스트 (서비스)
- `join` 성공 시 참가자 저장 및 스냅샷 구성 검증
- 공백 닉네임/20자 초과 닉네임에서 `INVALID_NICKNAME`
- `send_message` 공백 텍스트 시 `EMPTY_MESSAGE`
- 501자 텍스트 시 `MESSAGE_TOO_LONG`
- 1초 내 연속 전송 시 `RATE_LIMITED`
- `@Interval` 만료 루프가 60초 경과 메시지만 삭제하는지 검증

### 12.2 통합 테스트 (Gateway + Socket client)
- 클라이언트 A/B가 `join` 후 서로 `participant_joined`/`participant_left` 수신
- A가 메시지 전송 시 A/B 모두 `message_created` 수신
- 60초 후 A/B 모두 `message_expired` 수신

### 12.3 E2E 시나리오
- 재접속한 사용자에게 `joined.activeMessages`가 남은 TTL 메시지만 포함되는지 검증
- 로컬 시계를 인위적으로 어긋나게 해도 서버 기준 만료 이벤트 타이밍이 동일한지 검증

## 13. 수용 기준 체크리스트
- 이벤트명 6개 고정: `joined`, `message_created`, `message_expired`, `participant_joined`, `participant_left`, `error`
- 입력 이벤트 2개 고정: `join`, `send_message`
- 메시지 만료 책임이 서버에 있고 브로드캐스트 삭제 이벤트가 발생한다.
- DB 관련 코드가 없어야 한다 (인메모리만).
