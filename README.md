# Volatile Chat

Volatile Chat is a real-time single-room chat app with expiring messages.

## Project Structure

- `backend`: NestJS + Socket.IO server
- `frontend`: React + Vite client
- `docs/spec`: product and protocol specifications

## Prerequisites

- Node.js LTS (recommended: 20+)
- One package manager: `npm`, `pnpm`, or `yarn`

## Quick Start

Run backend and frontend in separate terminals.

### 1) Start Backend

```bash
cd backend

# npm
npm install
npm run dev
```

```bash
cd backend

# pnpm
pnpm install
pnpm dev
```

```bash
cd backend

# yarn
yarn
yarn dev
```

### 2) Start Frontend

Set `VITE_CHAT_SERVER_URL` so the frontend connects to your local backend.

```bash
cd frontend

# npm
npm install
VITE_CHAT_SERVER_URL=http://localhost:7777 npm run dev
```

```bash
cd frontend

# pnpm
pnpm install
VITE_CHAT_SERVER_URL=http://localhost:7777 pnpm dev
```

```bash
cd frontend

# yarn
yarn
VITE_CHAT_SERVER_URL=http://localhost:7777 yarn dev
```

## Default Local URLs

- Frontend: `http://localhost:4444`
- Backend HTTP/WebSocket base: `http://localhost:7777`
- Socket namespace: `/chat`

## Optional Frontend Runtime Modes

- `VITE_CHAT_MODE=socket` (default): connects to backend
- `VITE_CHAT_MODE=local`: local simulation without backend

Example:

```bash
cd frontend
VITE_CHAT_MODE=local npm run dev
```

