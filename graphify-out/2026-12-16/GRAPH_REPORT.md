# Graph Report - VibeVoice  (2026-12-15)

## Corpus Check
- 58 files · ~35,762 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 393 nodes · 535 edges · 36 communities (29 shown, 7 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 13 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `0dad7d05`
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
- useRemoteAudio
- Natuvella
- names.ts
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
- tones.ts
- room-shell.tsx

## God Nodes (most connected - your core abstractions)
1. `RoomShell()` - 30 edges
2. `compilerOptions` - 16 edges
3. `Natuvella — Feature Specification` - 13 edges
4. `bindRoomEvents()` - 12 edges
5. `useRemoteAudio()` - 12 edges
6. `What You Must Do When Invoked` - 11 edges
7. `POST()` - 10 edges
8. `/graphify` - 10 edges
9. `scripts` - 9 edges
10. `ScreenTrack()` - 8 edges

## Surprising Connections (you probably didn't know these)
- `POST()` --calls--> `createRoom()`  [EXTRACTED]
  app/api/rooms/route.ts → lib/rooms.ts
- `RoomShell()` --calls--> `onSpeakerAudioState()`  [EXTRACTED]
  components/room-shell.tsx → lib/speaker-audio.ts
- `RoomShell()` --calls--> `resumeSpeakerAudio()`  [EXTRACTED]
  components/room-shell.tsx → lib/speaker-audio.ts
- `beginJoin()` --calls--> `randomName()`  [EXTRACTED]
  components/room-shell.tsx → lib/names.ts
- `startJoin()` --calls--> `resumeSpeakerAudio()`  [EXTRACTED]
  components/room-shell.tsx → lib/speaker-audio.ts

## Import Cycles
- None detected.

## Communities (36 total, 7 thin omitted)

### Community 0 - "livekit-token/route.ts"
Cohesion: 0.16
Nodes (19): badRequest(), isTokenBody(), POST(), POST(), AppConfig, getAppConfig(), parsePositiveInt(), requireEnv() (+11 more)

### Community 1 - "compilerOptions"
Cohesion: 0.07
Nodes (27): dom, dom.iterable, esnext, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts (+19 more)

### Community 2 - "dependencies"
Cohesion: 0.06
Nodes (32): clsx, livekit-server-sdk, lucide-react, next, dependencies, clsx, livekit-client, livekit-server-sdk (+24 more)

### Community 3 - "screen-track.tsx"
Cohesion: 0.23
Nodes (9): ScreenTrack(), onPointerMove(), onWheel(), clampZoom(), INITIAL_ZOOM, MAX_ZOOM, MIN_ZOOM, zoomAt() (+1 more)

### Community 4 - "Natuvella — Feature Specification"
Cohesion: 0.11
Nodes (17): 10. Known gaps (spec vs. current implementation), 11. Test report (2026-12-15), 12. Earlier test report (2026-11-26), 1. Purpose and scope, 2. Privacy model (non-functional, applies to every feature), 3. Configuration, 4. Room creation — `POST /api/rooms`, 5. Private room naming (+9 more)

### Community 5 - "devDependencies"
Cohesion: 0.09
Nodes (23): eslint, eslint-config-next, jsdom, devDependencies, eslint, eslint-config-next, jsdom, @testing-library/jest-dom (+15 more)

### Community 6 - "What You Must Do When Invoked"
Cohesion: 0.08
Nodes (23): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+15 more)

### Community 7 - "useRemoteAudio"
Cohesion: 0.18
Nodes (16): useRemoteAudio(), applyMute(), applyMuteToAll(), attach(), reset(), setVolume(), toggleDeafen(), toggleStreamMute() (+8 more)

### Community 8 - "Natuvella"
Cohesion: 0.22
Nodes (8): ARM64 Docker Build, Development, Environment, License, Natuvella, Privacy Model, Required Services, Server setup that `deploy/deploy.sh` does not do

### Community 9 - "names.ts"
Cohesion: 0.50
Nodes (4): ADJECTIVES, ANIMALS, pick(), randomName()

### Community 11 - "HomeShell"
Cohesion: 0.18
Nodes (3): jsonLd, CreatedRoom, HomeShell()

### Community 12 - "graphify reference: extra exports and benchmark"
Cohesion: 0.22
Nodes (8): graphify reference: extra exports and benchmark, Step 6b - Wiki (only if --wiki flag), Step 7 - Neo4j export (only if --neo4j or --neo4j-push flag), Step 7a - FalkorDB export (only if --falkordb or --falkordb-push flag), Step 7b - SVG export (only if --svg flag), Step 7c - GraphML export (only if --graphml flag), Step 7d - MCP server (only if --mcp flag), Step 8 - Token reduction benchmark (only if total_words > 5000)

### Community 13 - "room-shell.audio.test.tsx"
Cohesion: 0.11
Nodes (11): FakeAudioContext, FakeRoom, Handler, joinAndGetRoom(), joinRoom(), joinWithScreenSharing(), live, local (+3 more)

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
Cohesion: 0.12
Nodes (29): metadata, PageProps, isCancelledPicker(), micOptions(), RoomShell(), applyNoiseCancellation(), attemptRejoin(), beginJoin() (+21 more)

### Community 23 - "graphify reference: incremental update and cluster-only"
Cohesion: 0.50
Nodes (3): For --cluster-only, For --update (incremental re-extraction), graphify reference: incremental update and cluster-only

### Community 29 - "rnnoise.ts"
Cohesion: 0.38
Nodes (5): createRnnoiseProcessor(), start(), stop(), Library, load()

### Community 30 - "copy-rnnoise.mjs"
Cohesion: 0.50
Nodes (3): from, root, to

### Community 32 - "tones.ts"
Cohesion: 0.36
Nodes (7): getContext(), JOIN_NOTES, LEAVE_NOTES, Note, play(), playJoinTone(), playLeaveTone()

### Community 34 - "room-shell.tsx"
Cohesion: 0.08
Nodes (28): CallControls(), CallControlsProps, ChatMessage, ChatPanel(), JoinCard(), MicIntroDialog(), ParticipantsPanel(), ParticipantView (+20 more)

## Knowledge Gaps
- **152 isolated node(s):** `metadata`, `viewport`, `jsonLd`, `metadata`, `dynamic` (+147 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **7 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `RoomShell()` connect `RoomShell` to `room-shell.tsx`, `HomeShell`, `room-shell.audio.test.tsx`, `useRemoteAudio`?**
  _High betweenness centrality (0.040) - this node is a cross-community bridge._
- **Why does `useRemoteAudio()` connect `useRemoteAudio` to `room-shell.tsx`, `RoomShell`?**
  _High betweenness centrality (0.019) - this node is a cross-community bridge._
- **Why does `ScreenTrack()` connect `screen-track.tsx` to `room-shell.tsx`?**
  _High betweenness centrality (0.012) - this node is a cross-community bridge._
- **Are the 7 inferred relationships involving `useRemoteAudio()` (e.g. with `attach()` and `detach()`) actually correct?**
  _`useRemoteAudio()` has 7 INFERRED edges - model-reasoned connections that need verification._
- **What connects `metadata`, `viewport`, `jsonLd` to the rest of the system?**
  _152 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.07142857142857142 - nodes in this community are weakly interconnected._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.06060606060606061 - nodes in this community are weakly interconnected._