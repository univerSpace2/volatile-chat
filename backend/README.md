# Volatile Chat Backend

NestJS + Socket.IO backend for the Volatile Chat app.

## Install

```bash
# npm
npm install
```

```bash
# pnpm
pnpm install
```

```bash
# yarn
yarn
```

## Run (Development)

```bash
# npm
npm run dev
```

```bash
# pnpm
pnpm dev
```

```bash
# yarn
yarn dev
```

## Environment Variables

You can run without a `.env` file (defaults are built in), or create one manually.

| Variable | Default |
| --- | --- |
| `HOST` | `0.0.0.0` |
| `PORT` | `7777` |
| `CORS_ORIGIN` | `http://localhost:4444` |
| `CHAT_TTL_MS` | `60000` |
| `EXPIRY_TICK_MS` | `100` |
| `RATE_LIMIT_WINDOW_MS` | `400` |
| `MAX_MESSAGE_LENGTH` | `500` |

Example `.env`:

```env
HOST=0.0.0.0
PORT=7777
CORS_ORIGIN=http://localhost:4444
CHAT_TTL_MS=60000
EXPIRY_TICK_MS=100
RATE_LIMIT_WINDOW_MS=400
MAX_MESSAGE_LENGTH=500
```

## Build

```bash
# npm
npm run build
```

```bash
# pnpm
pnpm build
```

```bash
# yarn
yarn build
```

## Start (Production Build)

```bash
# npm
npm run start
```

```bash
# pnpm
pnpm start
```

```bash
# yarn
yarn start
```

## Type Check

```bash
# npm
npm run typecheck
```

```bash
# pnpm
pnpm typecheck
```

```bash
# yarn
yarn typecheck
```

## WebSocket Contract

- Namespace: `/chat`
- Client events: `join`, `send_message`
- Server events: `joined`, `participant_joined`, `participant_left`, `message_created`, `message_expired`, `error`
