# Graph Report - VibeVoice  (2026-12-16)

## Corpus Check
- 64 files · ~42,711 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 444 nodes · 672 edges · 36 communities (29 shown, 7 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 13 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `aa42da75`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- livekit-token/route.ts
- compilerOptions
- dependencies
- screen-track.tsx
- Natuvella — Feature Specification
- devDependencies
- What You Must Do When Invoked
- speaker-audio.ts
- Natuvella
- chat.ts
- layout.tsx
- HomeShell
- graphify reference: extra exports and benchmark
- room-shell.audio.test.tsx
- deploy.sh
- graphify reference: add a URL and watch a folder
- graphify reference: commit hook and native CLAUDE.md integration
- AGENTS.md
- eslint.config.mjs
- next.config.ts
- graphify reference: query, path, explain
- RoomShell
- graphify reference: incremental update and cluster-only
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- privacy/page.tsx
- rnnoise.ts
- copy-rnnoise.mjs
- room-shell.tsx

## God Nodes (most connected - your core abstractions)
1. `RoomShell()` - 36 edges
2. `compilerOptions` - 16 edges
3. `bindRoomEvents()` - 15 edges
4. `Natuvella — Feature Specification` - 14 edges
5. `POST()` - 13 edges
6. `useRemoteAudio()` - 12 edges
7. `What You Must Do When Invoked` - 11 edges
8. `POST()` - 10 edges
9. `/graphify` - 10 edges
10. `getAppConfig()` - 9 edges

## Surprising Connections (you probably didn't know these)
- `previousToken()` --calls--> `createLiveKitToken()`  [EXTRACTED]
  app/api/routes.test.ts → lib/livekit.ts
- `RoomShell()` --calls--> `createChatRateLimiter()`  [EXTRACTED]
  components/room-shell.tsx → lib/chat.ts
- `RoomShell()` --calls--> `loadSession()`  [EXTRACTED]
  components/room-shell.tsx → lib/session.ts
- `RoomShell()` --calls--> `canChooseSpeaker()`  [EXTRACTED]
  components/room-shell.tsx → lib/speaker-audio.ts
- `RoomShell()` --calls--> `onSpeakerAudioState()`  [EXTRACTED]
  components/room-shell.tsx → lib/speaker-audio.ts

## Import Cycles
- None detected.

## Communities (36 total, 7 thin omitted)

### Community 0 - "livekit-token/route.ts"
Cohesion: 0.10
Nodes (40): badRequest(), isTokenBody(), POST(), readRoomStateOrUnlocked(), Action, ACTIONS, POST(), reply() (+32 more)

### Community 1 - "compilerOptions"
Cohesion: 0.07
Nodes (27): dom, dom.iterable, esnext, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts (+19 more)

### Community 2 - "dependencies"
Cohesion: 0.06
Nodes (32): clsx, lucide-react, next, dependencies, clsx, livekit-client, livekit-server-sdk, lucide-react (+24 more)

### Community 3 - "screen-track.tsx"
Cohesion: 0.23
Nodes (9): ScreenTrack(), onPointerMove(), onWheel(), clampZoom(), INITIAL_ZOOM, MAX_ZOOM, MIN_ZOOM, zoomAt() (+1 more)

### Community 4 - "Natuvella — Feature Specification"
Cohesion: 0.10
Nodes (19): 10. Known gaps (spec vs. current implementation), 11. Test report (2026-12-16), 12. Test report (2026-12-15), 13. Earlier test report (2026-11-26), 1. Purpose and scope, 2. Privacy model (non-functional, applies to every feature), 3. Configuration, 4. Room creation — `POST /api/rooms` (+11 more)

### Community 5 - "devDependencies"
Cohesion: 0.09
Nodes (23): eslint, eslint-config-next, jsdom, devDependencies, eslint, eslint-config-next, jsdom, @testing-library/jest-dom (+15 more)

### Community 6 - "What You Must Do When Invoked"
Cohesion: 0.08
Nodes (23): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+15 more)

### Community 7 - "speaker-audio.ts"
Cohesion: 0.14
Nodes (20): chooseSpeaker(), useRemoteAudio(), applyMute(), applyMuteToAll(), attach(), reset(), setVolume(), toggleDeafen() (+12 more)

### Community 8 - "Natuvella"
Cohesion: 0.22
Nodes (8): ARM64 Docker Build, Development, Environment, License, Natuvella, Privacy Model, Required Services, Server setup that `deploy/deploy.sh` does not do

### Community 9 - "chat.ts"
Cohesion: 0.18
Nodes (13): ChatMessage, ChatPanel(), sendMessage(), appendChatMessage(), CHAT_BURST, CHAT_REFILL_MS, CHAT_TOPIC, ChatRateLimiter (+5 more)

### Community 11 - "HomeShell"
Cohesion: 0.18
Nodes (5): jsonLd, CreatedRoom, HomeShell(), hostLink(), linkWithKey()

### Community 12 - "graphify reference: extra exports and benchmark"
Cohesion: 0.22
Nodes (8): graphify reference: extra exports and benchmark, Step 6b - Wiki (only if --wiki flag), Step 7 - Neo4j export (only if --neo4j or --neo4j-push flag), Step 7a - FalkorDB export (only if --falkordb or --falkordb-push flag), Step 7b - SVG export (only if --svg flag), Step 7c - GraphML export (only if --graphml flag), Step 7d - MCP server (only if --mcp flag), Step 8 - Token reduction benchmark (only if total_words > 5000)

### Community 13 - "room-shell.audio.test.tsx"
Cohesion: 0.10
Nodes (13): FakeAudioContext, FakeRoom, Handler, joinAndGetRoom(), joinAs(), joinRoom(), joinWithScreenSharing(), live (+5 more)

### Community 14 - "deploy.sh"
Cohesion: 0.70
Nodes (4): die(), remote(), deploy.sh script, step()

### Community 15 - "graphify reference: add a URL and watch a folder"
Cohesion: 0.50
Nodes (3): For /graphify add, For --watch, graphify reference: add a URL and watch a folder

### Community 16 - "graphify reference: commit hook and native CLAUDE.md integration"
Cohesion: 0.50
Nodes (3): For git commit hook, For native CLAUDE.md integration, graphify reference: commit hook and native CLAUDE.md integration

### Community 19 - "next.config.ts"
Cohesion: 0.50
Nodes (3): csp, nextConfig, securityHeaders

### Community 20 - "graphify reference: query, path, explain"
Cohesion: 0.50
Nodes (3): For /graphify explain, For /graphify path, graphify reference: query, path, explain

### Community 21 - "RoomShell"
Cohesion: 0.13
Nodes (27): metadata, PageProps, isCancelledPicker(), micOptions(), RoomShell(), applyNoiseCancellation(), applyRoomState(), attemptRejoin() (+19 more)

### Community 23 - "graphify reference: incremental update and cluster-only"
Cohesion: 0.50
Nodes (3): For --cluster-only, For --update (incremental re-extraction), graphify reference: incremental update and cluster-only

### Community 29 - "rnnoise.ts"
Cohesion: 0.38
Nodes (5): createRnnoiseProcessor(), start(), stop(), Library, load()

### Community 30 - "copy-rnnoise.mjs"
Cohesion: 0.50
Nodes (3): from, root, to

### Community 34 - "room-shell.tsx"
Cohesion: 0.06
Nodes (37): CallControls(), CallControlsProps, DeviceMenu(), useDevices(), JoinCard(), MicIntroDialog(), ParticipantsPanel(), ParticipantView (+29 more)

## Knowledge Gaps
- **163 isolated node(s):** `ACTIONS`, `Action`, `livekit`, `ROOM_NAME`, `HOST_KEY` (+158 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `RoomShell()` connect `RoomShell` to `room-shell.tsx`, `speaker-audio.ts`, `chat.ts`, `HomeShell`, `room-shell.audio.test.tsx`?**
  _High betweenness centrality (0.050) - this node is a cross-community bridge._
- **Why does `RoomState` connect `livekit-token/route.ts` to `room-shell.tsx`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **Why does `parseRoomState()` connect `livekit-token/route.ts` to `room-shell.tsx`, `RoomShell`?**
  _High betweenness centrality (0.023) - this node is a cross-community bridge._
- **What connects `ACTIONS`, `Action`, `livekit` to the rest of the system?**
  _163 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `livekit-token/route.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.1013277428371768 - nodes in this community are weakly interconnected._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.07142857142857142 - nodes in this community are weakly interconnected._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.06060606060606061 - nodes in this community are weakly interconnected._