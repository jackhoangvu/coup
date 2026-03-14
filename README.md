# Coup Reformation

Realtime multiplayer Coup implementation built with Svelte + Vite + Firebase Realtime Database.

## Stack

- Svelte 5
- Vite 7
- Firebase Auth (anonymous), Realtime Database, Functions, App Check
- `svelte-spa-router` (history mode)

## Requirements

- Node.js `>=20.19.0 <23`
- npm 10+
- Firebase CLI (`npm i -g firebase-tools`) for deployment/emulator workflows

## Quick Start

1. Install dependencies:
   - `npm ci`
2. Create env file:
   - `cp .env.example .env`
3. Fill Firebase values in `.env`.
4. Start dev server:
   - `npm run dev`

## Environment Variables

See [.env.example](./.env.example) for the full schema.

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_DB_URL`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`
- `VITE_FIREBASE_APPCHECK_SITE_KEY` (recommended in prod)
- `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` (optional local debug token)

## Scripts

- `npm run dev` local development
- `npm run build` production build
- `npm run preview` preview build locally
- `npm run check` svelte-check
- `npm run lint` eslint
- `npm run validate:assets` verify sound asset integrity/size thresholds
- `npm run check:bundle` enforce bundle size budget
- `npm run analyze` produce Rollup visualization report
- `npm run ci` full local quality gate (lint/check/assets/build/bundle/audit)

## Project Structure

- `src/pages/GameShell.svelte`: primary game scene
- `src/core/firebase.js`: Firebase bootstrap + App Check initialization
- `src/core/validation.js`: input and room/chat sanitization
- `src/game-engine/action-rules.js`: action identity + block claim rules
- `database.rules.json`: RTDB security rules
- `functions/`: backend handlers (intent processor + timeout enforcement)

## Firebase Security and Authority Model

The repo now versions both:

- Realtime Database rules (`database.rules.json`)
- Functions runtime (`functions/index.js`)

Key protections:

- membership-gated room reads/writes
- path-level validation for chat/log payloads
- action timeouts resolved server-side (`resolveExpiredActions`)
- App Check bootstrap support in client

## Local Firebase Emulator

1. Install Functions dependencies:
   - `cd functions && npm ci && cd ..`
2. Start emulators:
   - `firebase emulators:start`
3. Run app:
   - `npm run dev`

## Deploy

1. Validate locally:
   - `npm run ci`
2. Deploy rules and functions:
   - `firebase deploy --only database,functions`
3. Build and deploy static app via your host/CDN:
   - `npm run build`

For history-routing support (`useHash={false}`), configure your host to rewrite all non-file routes to `index.html`.

## CI

GitHub Actions workflow: [.github/workflows/ci.yml](./.github/workflows/ci.yml)

Checks on push/PR:

- install with pinned Node 20.19
- lint + check + build
- asset existence and bundle budget
- dependency audit
