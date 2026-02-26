# Volatile Chat Frontend

React + Vite client for the Volatile Chat app.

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

## Environment Setup

Create your local env file from the example:

```bash
cp .env.example .env
```

Default values in `.env.example`:

```env
VITE_CHAT_SERVER_URL=http://localhost:7777
VITE_CHAT_MODE=socket
```

## Run (Development)

Dev server runs on `http://localhost:4444`.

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

## Runtime Modes

- `VITE_CHAT_MODE=socket` (default): connect to backend
- `VITE_CHAT_MODE=local`: local simulation without backend

Example:

```bash
VITE_CHAT_MODE=local npm run dev
```

## Test

```bash
# npm
npm run test
```

```bash
# pnpm
pnpm test
```

```bash
# yarn
yarn test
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

## Preview Build

```bash
# npm
npm run preview
```

```bash
# pnpm
pnpm preview
```

```bash
# yarn
yarn preview
```
