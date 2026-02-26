# 실시간 이벤트 계약서 (Realtime Contract)

## 1. 문서 목적
- 이 문서는 1분 소멸 채팅 MVP의 프론트엔드-백엔드 간 실시간 인터페이스를 고정한다.
- 본 문서를 기준으로 이벤트명, DTO, 오류코드, 타임스탬프 규약을 변경 없이 구현한다.
- 범위는 단일 공용방 채팅이며 인증/회원가입은 없다.

## 2. 고정 조건
- Transport: `Socket.IO` over WebSocket
- Namespace: `/chat`
- Room: 단일 공용방 1개
- Timestamp 단위: 모든 시간 값은 `UTC epoch milliseconds` 숫자
- 서버 시각이 기준(authoritative)이며 클라이언트는 보정해서 렌더링한다.
- 로컬 실행 기준 포트:
  - 프론트: `http://localhost:4000`
  - 백엔드: `http://localhost:7070` (소켓 네임스페이스 `/chat`)

## 3. 공통 타입 (TypeScript)
```ts
type TimestampMs = number;
type ClientId = string; // server-generated, unique per socket session
type MessageId = string; // server-generated
type ClientMessageId = string; // client-generated correlation id

type ErrorCode =
  | "INVALID_NICKNAME"
  | "RATE_LIMITED"
  | "MESSAGE_TOO_LONG"
  | "EMPTY_MESSAGE"
  | "NOT_JOINED";

interface ParticipantSummary {
  clientId: ClientId;
  nickname: string;
  joinedAt: TimestampMs;
}

interface ChatMessage {
  messageId: MessageId;
  clientMessageId: ClientMessageId;
  clientId: ClientId;
  nickname: string;
  text: string;
  createdAt: TimestampMs;
  expiresAt: TimestampMs; // createdAt + 60000
}
```

## 4. 클라이언트 -> 서버 이벤트

### 4.1 `join`
```ts
interface JoinRequest {
  nickname: string;
}
```

검증 규칙:
- `nickname`은 `trim()` 기준 비어 있으면 안 된다.
- 길이: `1..20` 문자
- 제어문자(`\n`, `\r`, `\t`, 기타 non-printable`) 불가

오류 시:
- `INVALID_NICKNAME`

비고:
- 닉네임 중복은 허용한다.
- 동일 소켓에서 `join`이 재호출되면 서버는 현재 세션 스냅샷(`joined`)을 다시 반환하는 idempotent 처리로 간주한다.

### 4.2 `send_message`
```ts
interface SendMessageRequest {
  clientMessageId: string;
  text: string;
}
```

검증 규칙:
- `join` 이전 전송 시 `NOT_JOINED`
- `text`는 `trim()` 후 비어 있으면 `EMPTY_MESSAGE`
- `text` 길이 최대 `500`자, 초과 시 `MESSAGE_TOO_LONG`
- 전송 속도 제한: 클라이언트 세션당 `1초에 1회`, 초과 시 `RATE_LIMITED`

비고:
- `clientMessageId`는 상관관계 식별용이며 서버 중복 제거 키로 사용하지 않는다.

## 5. 서버 -> 클라이언트 이벤트

### 5.1 `joined`
`join` 성공 시 요청자에게 전송되는 초기 스냅샷.

```ts
interface JoinedEvent {
  clientId: ClientId;
  serverNow: TimestampMs;
  participants: ParticipantSummary[];
  activeMessages: ChatMessage[];
}
```

규칙:
- `participants`에는 본인 포함 현재 접속자 전체를 담는다.
- `activeMessages`는 아직 만료되지 않은 메시지만 포함한다 (`expiresAt > serverNow`).
- 정렬 기준: `createdAt ASC`, 동률 시 `messageId ASC`.

### 5.2 `participant_joined`
다른 사용자가 입장했을 때 전체 클라이언트(입장자 제외)에게 전송.

```ts
type ParticipantJoinedEvent = ParticipantSummary;
```

### 5.3 `participant_left`
사용자 연결 종료 시 전체 클라이언트에게 전송.

```ts
interface ParticipantLeftEvent {
  clientId: ClientId;
  leftAt: TimestampMs;
}
```

### 5.4 `message_created`
메시지 생성 즉시 전체 클라이언트에게 전송.

```ts
type MessageCreatedEvent = ChatMessage;
```

### 5.5 `message_expired`
메시지 TTL(60초) 만료 시 전체 클라이언트에게 전송.

```ts
interface MessageExpiredEvent {
  messageId: MessageId;
  expiredAt: TimestampMs;
}
```

규칙:
- 서버가 만료를 확정하고 브로드캐스트한다.
- 클라이언트는 수신 즉시 해당 메시지를 목록에서 제거한다.

### 5.6 `error`
요청 실패나 프로토콜 위반 시 호출자에게 전송.

```ts
interface ErrorEvent {
  code: ErrorCode;
  message: string;
  event: "join" | "send_message" | null;
  ts: TimestampMs;
}
```

## 6. 정렬/일관성 규약
- 메시지 정렬: `createdAt ASC`, 동률 시 `messageId ASC`.
- 서버가 단일 소스 오브 트루스이며, 만료 판단도 서버 기준이다.
- 모든 클라이언트는 동일 `expiresAt`을 사용해 시각 효과를 계산한다.

## 7. 상태 동기화 규약
- 재접속/새로고침 후 다시 `join` 성공 시 `joined.activeMessages`로 남은 TTL 메시지를 재동기화한다.
- 이미 만료된 메시지는 어떠한 경우에도 재동기화하지 않는다.

## 8. 보안/운영 최소 규약
- 허용 Origin만 CORS로 열어야 한다.
- 입력값은 DTO 유효성 검사 + 서버측 `trim()` 검증을 함께 적용한다.
- 로그 필드는 최소 `clientId`, `messageId`, `event`, `ts`를 유지한다.

## 9. 이벤트 예시
```json
{
  "event": "joined",
  "data": {
    "clientId": "c_01HTYV6M0N96Q8WZP42N8AHG6Q",
    "serverNow": 1763884800000,
    "participants": [
      {
        "clientId": "c_01HTYV6M0N96Q8WZP42N8AHG6Q",
        "nickname": "alice",
        "joinedAt": 1763884799123
      }
    ],
    "activeMessages": []
  }
}
```

```json
{
  "event": "message_created",
  "data": {
    "messageId": "m_01HTYV7D6X3X5SP4JPB2ZMNWJ0",
    "clientMessageId": "cli-1712424",
    "clientId": "c_01HTYV6M0N96Q8WZP42N8AHG6Q",
    "nickname": "alice",
    "text": "안녕하세요",
    "createdAt": 1763884801000,
    "expiresAt": 1763884861000
  }
}
```

## 10. 하위 호환성 규칙
- 이벤트명/필드명/오류코드는 본 문서 버전 내에서 변경 금지.
- 필드 추가가 필요하면 optional 신규 필드만 허용하며 기존 필드는 삭제/이름변경하지 않는다.
