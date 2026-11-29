# Graph Report - VibeVoice  (2026-11-28)

## Corpus Check
- 38 files · ~19,362 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 281 nodes · 329 edges · 30 communities (21 shown, 9 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 2 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `46341034`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- livekit-token/route.ts
- compilerOptions
- dependencies
- RoomShell
- VibeVoice — Feature Specification
- devDependencies
- What You Must Do When Invoked
- room-shell.tsx
- VibeVoice
- package.json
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
- next-env.d.ts
- graphify reference: incremental update and cluster-only
- graphify reference: GitHub clone and cross-repo merge
- graphify reference: transcribe video and audio
- extraction-spec.md
- privacy/page.tsx
- tones.ts

## God Nodes (most connected - your core abstractions)
1. `RoomShell()` - 19 edges
2. `compilerOptions` - 16 edges
3. `VibeVoice — Feature Specification` - 12 edges
4. `What You Must Do When Invoked` - 11 edges
5. `POST()` - 10 edges
6. `/graphify` - 10 edges
7. `ScreenTrack()` - 9 edges
8. `graphify reference: extra exports and benchmark` - 8 edges
9. `HomeShell()` - 7 edges
10. `bindRoomEvents()` - 7 edges

## Surprising Connections (you probably didn't know these)
- `bindRoomEvents()` --calls--> `playJoinTone()`  [EXTRACTED]
  components/room-shell.tsx → lib/tones.ts
- `bindRoomEvents()` --calls--> `playLeaveTone()`  [EXTRACTED]
  components/room-shell.tsx → lib/tones.ts
- `onWheel()` --calls--> `zoomAt()`  [EXTRACTED]
  components/room-shell.tsx → lib/zoom.ts
- `POST()` --calls--> `getAppConfig()`  [EXTRACTED]
  app/api/livekit-token/route.ts → lib/config.ts
- `POST()` --calls--> `createLiveKitToken()`  [EXTRACTED]
  app/api/livekit-token/route.ts → lib/livekit.ts

## Import Cycles
- None detected.

## Communities (30 total, 9 thin omitted)

### Community 0 - "livekit-token/route.ts"
Cohesion: 0.16
Nodes (20): badRequest(), isTokenBody(), POST(), getRequestOrigin(), POST(), AppConfig, getAppConfig(), parsePositiveInt() (+12 more)

### Community 1 - "compilerOptions"
Cohesion: 0.07
Nodes (27): dom, dom.iterable, esnext, .next/dev/types/**/*.ts, next-env.d.ts, .next/types/**/*.ts, node_modules, **/*.ts (+19 more)

### Community 2 - "dependencies"
Cohesion: 0.13
Nodes (15): clsx, livekit-server-sdk, lucide-react, next, dependencies, clsx, livekit-client, livekit-server-sdk (+7 more)

### Community 3 - "RoomShell"
Cohesion: 0.16
Nodes (14): PageProps, micOptions(), RoomShell(), applyMute(), applyMuteToAll(), bindRoomEvents(), enableMicrophone(), joinRoom() (+6 more)

### Community 4 - "VibeVoice — Feature Specification"
Cohesion: 0.12
Nodes (16): 10. Known gaps (spec vs. current implementation), 11. Test report (2026-11-26), 1. Purpose and scope, 2. Privacy model (non-functional, applies to every feature), 3. Configuration, 4. Room creation — `POST /api/rooms`, 5. Private room naming, 6. Join token — `POST /api/livekit-token` (+8 more)

### Community 5 - "devDependencies"
Cohesion: 0.09
Nodes (23): eslint, eslint-config-next, jsdom, devDependencies, eslint, eslint-config-next, jsdom, @testing-library/jest-dom (+15 more)

### Community 6 - "What You Must Do When Invoked"
Cohesion: 0.08
Nodes (23): For /graphify add and --watch, For /graphify query, For the commit hook and native CLAUDE.md integration, For --update and --cluster-only, /graphify, Honesty Rules, Interpreter guard for subcommands, Part A - Structural extraction for code files (+15 more)

### Community 7 - "room-shell.tsx"
Cohesion: 0.17
Nodes (14): ChatMessage, ConnectionState, decodeMessage(), ParticipantView, ScreenTrack(), onPointerMove(), onWheel(), TokenResponse (+6 more)

### Community 8 - "VibeVoice"
Cohesion: 0.25
Nodes (7): ARM64 Docker Build, Development, Environment, Privacy Model, Required Services, Server setup that `deploy/deploy.sh` does not do, VibeVoice

### Community 9 - "package.json"
Cohesion: 0.15
Nodes (12): name, overrides, postcss, private, scripts, build, dev, lint (+4 more)

### Community 12 - "graphify reference: extra exports and benchmark"
Cohesion: 0.22
Nodes (8): graphify reference: extra exports and benchmark, Step 6b - Wiki (only if --wiki flag), Step 7 - Neo4j export (only if --neo4j or --neo4j-push flag), Step 7a - FalkorDB export (only if --falkordb or --falkordb-push flag), Step 7b - SVG export (only if --svg flag), Step 7c - GraphML export (only if --graphml flag), Step 7d - MCP server (only if --mcp flag), Step 8 - Token reduction benchmark (only if total_words > 5000)

### Community 13 - "room-shell.audio.test.tsx"
Cohesion: 0.25
Nodes (4): FakeRoom, Handler, setMicrophoneEnabled, sharing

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

### Community 23 - "graphify reference: incremental update and cluster-only"
Cohesion: 0.50
Nodes (3): For --cluster-only, For --update (incremental re-extraction), graphify reference: incremental update and cluster-only

### Community 29 - "tones.ts"
Cohesion: 0.36
Nodes (7): getContext(), JOIN_NOTES, LEAVE_NOTES, Note, play(), playJoinTone(), playLeaveTone()

## Knowledge Gaps
- **133 isolated node(s):** `metadata`, `viewport`, `metadata`, `dynamic`, `PageProps` (+128 more)
  These have ≤1 connection - possible missing edges or undocumented components.
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `RoomShell()` connect `RoomShell` to `HomeShell`, `room-shell.audio.test.tsx`, `room-shell.tsx`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Why does `devDependencies` connect `devDependencies` to `package.json`?**
  _High betweenness centrality (0.021) - this node is a cross-community bridge._
- **Why does `dependencies` connect `dependencies` to `package.json`?**
  _High betweenness centrality (0.015) - this node is a cross-community bridge._
- **What connects `metadata`, `viewport`, `metadata` to the rest of the system?**
  _133 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `compilerOptions` be split into smaller, more focused modules?**
  _Cohesion score 0.07142857142857142 - nodes in this community are weakly interconnected._
- **Should `dependencies` be split into smaller, more focused modules?**
  _Cohesion score 0.13333333333333333 - nodes in this community are weakly interconnected._
- **Should `VibeVoice — Feature Specification` be split into smaller, more focused modules?**
  _Cohesion score 0.11764705882352941 - nodes in this community are weakly interconnected._