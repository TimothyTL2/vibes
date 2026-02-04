# Resonance Minimal — Specification

## Goal

Recreate the Resonance collaborative voting app with minimal complexity, matching the original's look, feel, and interaction design.

Resonance is a real-time group consensus tool where participants:
1. Queue statements (opinions, proposals)
2. Vote agree/disagree on one "live" statement at a time
3. Watch unanimously agreed statements accumulate into a flowing shared narrative

## Stack Decisions

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Language | TypeScript (minimal config) | Types help with session logic; `tsx` for zero-build server |
| Frontend | React via Vite | Collaboration compatibility, component model |
| CSS | Vanilla (~60-80 lines) | No build complexity |
| Animations | Framer Motion | Match original feel with minimal code |
| State | useReducer | Mirrors server logic pattern |
| WebSocket client | Native browser API | Learn fundamentals, no abstraction |
| Backend | Node.js + `ws` library | Single file, ~80 lines |
| Deployment | Railway or Fly.io | Simple Node hosting |

## File Structure

```
resonance-minimal/
├── server/
│   └── index.ts          # WebSocket server, room management, broadcasts
├── src/
│   ├── main.tsx          # React entry point
│   ├── App.tsx           # Main UI: input, voting area, agreed panel
│   ├── useSocket.ts      # Connect, send, subscribe to messages
│   └── session.ts        # Session/Statement types, reducer, selectors
├── index.html
├── styles.css
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## Data Types

```typescript
type Statement = {
  text: string;
  createdBy: string;
  present: string[];              // User IDs who must vote
  responses: Record<string, boolean>;  // userId -> true (agree) / false (disagree)
};

type Session = {
  statements: Statement[];
  liveStatementIndex: number | null;  // Currently active statement for voting
};
```

## Core Reducer Logic

The reducer handles three actions. This logic should be preserved exactly:

### ADD_STATEMENT
- Append new statement with empty responses
- `present` = all currently connected users
- If no live statement exists, set this as live
- Creator does NOT auto-vote (they vote manually like everyone else)

### RESPOND_TO_STATEMENT
- Record the vote: `responses[userId] = response`
- Check if resolved: `Object.keys(responses).length === present.length`
- If resolved AND this was the live statement, select next live statement

### Selecting Next Live Statement (Fairness Algorithm)
```typescript
function selectNextLiveStatementIndex(session: Session): number | null {
  const unresolvedStatements = session.statements.filter(s => !isResolved(s));
  if (unresolvedStatements.length === 0) return null;

  // Count resolved statements per creator
  const resolvedCountByCreator = new Map<string, number>();
  for (const s of session.statements.filter(isResolved)) {
    resolvedCountByCreator.set(s.createdBy, (resolvedCountByCreator.get(s.createdBy) || 0) + 1);
  }

  // Sort: prioritize creators with fewer resolved statements, then original order
  const sorted = [...unresolvedStatements].sort((a, b) => {
    const aCount = resolvedCountByCreator.get(a.createdBy) || 0;
    const bCount = resolvedCountByCreator.get(b.createdBy) || 0;
    if (aCount !== bCount) return aCount - bCount;
    return session.statements.indexOf(a) - session.statements.indexOf(b);
  });

  return session.statements.indexOf(sorted[0]);
}
```

### Helper Functions
```typescript
function isResolved(statement: Statement): boolean {
  return Object.keys(statement.responses).length === statement.present.length;
}

function isAgreed(statement: Statement): boolean {
  return isResolved(statement) && Object.values(statement.responses).every(v => v === true);
}

function getLiveStatement(session: Session): Statement | null {
  if (session.liveStatementIndex === null) return null;
  return session.statements[session.liveStatementIndex] ?? null;
}

function getAgreedStatements(session: Session): Statement[] {
  return session.statements.filter(isAgreed);
}
```

## WebSocket Protocol

### Client → Server

```typescript
// Join room (sent on connect)
{ type: "join", userId: string }

// Submit new statement
{ type: "add_statement", text: string, userId: string }

// Vote on live statement
{ type: "vote", statementIndex: number, userId: string, response: boolean }
```

### Server → Client

```typescript
// Broadcast full session state (sent after any mutation)
{ type: "session", session: Session }
```

### Server Behavior
- Maintain a Map of `roomId -> { session: Session, clients: Set<WebSocket> }`
- On client connect: add to room's client set, add userId to all unresolved statements' `present` arrays
- On client disconnect: remove from unresolved statements' `present` arrays (optionally with grace period)
- On any state change: broadcast full session to all clients in room

## UI Layout

Three-row grid filling viewport height:

```
┌─────────────────────────────────────┐
│  Input bar: text field + Add button │  auto height
├─────────────────────────────────────┤
│                                     │
│     Live statement (centered)       │  flex: 1
│     Agree / Disagree buttons        │
│                                     │
├─────────────────────────────────────┤
│  Agreed statements panel            │  300px fixed
│  (flowing text, inverted colors)    │
└─────────────────────────────────────┘
```

CSS grid approach:
```css
.app {
  display: grid;
  grid-template-rows: auto 1fr 300px;
  height: 100dvh;
}
```

## Animation Specifications

All animations use Framer Motion. Match these values from the original:

### Live Statement Entry
```tsx
<motion.div
  initial={{
    opacity: 0,
    y: 20,
    filter: "blur(8px) brightness(0.6)",
    scale: 0.95,
  }}
  animate={{
    opacity: 1,
    y: 0,
    filter: "blur(0px) brightness(1)",
    scale: 1,
  }}
  exit={{
    opacity: 0,
    y: -20,
    filter: "blur(4px) brightness(0.8)",
    scale: 1.05,
  }}
  transition={{
    duration: 1.2,
    ease: [0.25, 0.46, 0.45, 0.94],
    filter: { duration: 1.4 },
    scale: { duration: 1.0 },
  }}
>
```

### Statement Text (additional blur)
```tsx
<motion.p
  initial={{ filter: "blur(12px)" }}
  animate={{ filter: "blur(0px)" }}
  transition={{ duration: 1.8, delay: 0.3 }}
>
```

### Vote Buttons (delayed appearance)
```tsx
<motion.div
  initial={{ opacity: 0, y: 10 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: 0.8, delay: 0.8 }}
>
```

### Agreed Statements (staggered)
```tsx
<motion.span
  initial={{
    opacity: 0,
    filter: "blur(8px)",
    y: 10,
    scale: 0.98,
  }}
  animate={{
    opacity: 1,
    filter: "blur(0px)",
    y: 0,
    scale: 1,
  }}
  transition={{
    duration: 2.5,
    ease: [0.23, 1, 0.32, 1],
    filter: { duration: 3.0 },
    delay: index * 0.1,  // Stagger per statement
  }}
>
```

### AnimatePresence
Wrap dynamic content in `<AnimatePresence mode="wait">` for exit animations.

## Styling Notes

### Typography
- Live statement: serif font, large (1.875rem / text-3xl equivalent)
- Agreed panel: serif font, slightly smaller (1.5rem)

### Colors
- Main background: white/light
- Agreed panel: inverted (dark background, light text)
- Agree button: green
- Disagree button: red
- Input: subtle border, light background

### Button States
- Disabled state when user has already voted
- Clear visual distinction between agree/disagree

## What to Skip (vs. original)

- No Next.js App Router (just Vite + React)
- No PartyKit / Cloudflare Workers (plain Node WebSocket server)
- No partysocket library (native WebSocket)
- No shadcn/ui (raw HTML elements styled with CSS)
- No Tailwind (vanilla CSS)
- No Zod validation (TypeScript types sufficient for this scale)
- No dual server implementations (single server.ts)
- No context/room-naming feature (can add later)
- No localStorage userId persistence (can add later, or keep ephemeral)

## Development Workflow

### Running locally
```bash
# Terminal 1: WebSocket server
npx tsx server/index.ts

# Terminal 2: Vite dev server
npm run dev
```

### Dependencies (package.json)
```json
{
  "dependencies": {
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "framer-motion": "^11.0.0",
    "ws": "^8.0.0"
  },
  "devDependencies": {
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@types/ws": "^8.0.0",
    "tsx": "^4.0.0",
    "typescript": "^5.0.0",
    "vite": "^6.0.0",
    "@vitejs/plugin-react": "^4.0.0"
  }
}
```

## Testing the App

1. Open two browser windows to the same room URL
2. Add a statement from window 1
3. Both windows should see the live statement appear
4. Vote agree in both windows
5. Statement should move to agreed panel, flowing as text
6. Add more statements, test disagreement (statement resolves but doesn't appear in agreed panel)

## Future Enhancements (out of scope for initial build)

- Persistent userId in localStorage
- Reconnection logic with grace period
- Room creation UI / room codes
- Context/prompt at top of agreed panel
- AI participant (votes, suggests statements)
