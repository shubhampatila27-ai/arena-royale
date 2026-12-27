# Arena Royale — Unified Multi-Game Esports Stadium (v1.0.0)

A glossy, stadium-esports multi-game arena web & Android app featuring **Ludo Royale (2–6 Players)**, **Snakes & Ladders: World Tour (2–6 Players)**, **Carrom Star: Pro Champions (2P & 2v2)**, and **Tic-Tac-Toe Blitz: Grand Finals (2P)**.

## Highlights
- **Unified Stadium-Esports UI**: Deep floodlit navy stadium backdrop, confetti particles, metallic gold-beveled HUD, prize pot badges, live countdown turn timers, fire-aura win streaks, floating coin/point popups, screen shake, and procedural Web Audio SFX.
- **Stylized Animated Avatars Only**: Built-in cartoon portrait generator & selector (skin tone, hair, facial hair, accessories, jersey color, country flag, live mood expressions) with real photo uploads strictly disabled.
- **Quick Reactions & One-Tap Nudges Only**: Floating edge emoji rail + game-specific preset speech-bubble nudges (auto-fade after 2.5s with anti-spam cooldown). No free-text messenger or chat box.
- **Low-Latency Online Multiplayer & Instant Invite Links**:
  - Authoritative Node.js + Express + Socket.IO room server.
  - 6-character Room Codes + direct `/play/<roomCode>` frictionless join links.
  - One-tap **Copy Invite**, **WhatsApp Share**, and **Web Share API** support.
  - Supports **Online Private Room**, **Quick 2-Player Match**, **Local Pass-and-Play**, and **AI Champions (Bot Backfill)**.
- **Zero Cloud Lock-In**: Standard Node.js + Socket.IO backend runs identically on **Google Cloud Run (Starter Tier)**, **Render Free (`render.yaml` included)**, or any VPS/Node host. Both the web app and Android APK include a **Settings → Multiplayer Server URL** override.

## Games Included
1. **Ludo Royale (2–6 Players)**: Dynamic 4-arm classic (2–4p), 5-arm pentagonal (5p), and 6-arm hexagonal (6p) boards with miniature corner castles, central glowing golden pyramid HOME, lightning dice, move-path previews, blue shield auras, knockout flame arcs, and `LUCKY DICE` / `SHIELD` / `SPEED x2` power-ups (toggleable Classic vs. Royale).
2. **Snakes & Ladders: World Tour (2–6 Players)**: 3D isometric stepped stone-temple mountain (1–100) with amphitheater crowds, floating islands, waterfalls, summit golden temple + trophy + crown, coiled crowned 3D snakes, golden rocket ladders, shield tiles, twin golden dice, and `LUCKY ROLL` / `SHIELD` / `SPEED x2`.
3. **Carrom Star: Pro Champions (2P & 2v2)**: Wood-grain brass-cornered board, mesh pockets, deterministic 2D rigid-body physics, glowing striker with neon-green aim & wall-rebound guide (`% ACCURACY`), curved Aim & Power controls, and `PRECISION AIM` / `STRIKER SKIN` / `SHOT BOOST`.
4. **Tic-Tac-Toe Blitz: Grand Finals (2P)**: Neon metallic 3x3 arena, glossy ruby `X` & electric-blue neon-ring `O`, Best-of-3 match-point flow, lightning 3-in-a-row beam, and `EXTRA TURN` / `FREEZE MOVE` (shielded locked tile) / `DOUBLE SCORE`.

## Local Development
```bash
npm install
npm run build
npm start
# Open http://localhost:8080
```

## Portable Hosting (Zero Lock-In)
- **Render (Free, No Credit Card)**: Connect this GitHub repo to Render — `render.yaml` configures build & start automatically.
- **Google Cloud Run (Starter Tier)**: `npm run build` followed by `gcloud alpha run deploy` with `--max=1 --no-cpu-boost`.
- **Self-Hosted / VPS**: `PORT=8080 NODE_ENV=production npm start`.

## Android APK
The `android/` folder contains the native Android WebView shell (`com.arenaroyale.app`) that bundles the compiled frontend via `WebViewAssetLoader` and connects to the live multiplayer server (configurable in-app).
```bash
VITE_SERVER_URL="https://your-server-url" npm run build:client
cp -r dist/client/* android/app/src/main/assets/www/
cd android && gradle assembleDebug
```
