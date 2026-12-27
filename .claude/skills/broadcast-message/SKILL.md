---
name: broadcast-message
description: Send and receive typed messages between a React host app and same-origin iframe apps with @dhavalptl/react-broadcast. Use this skill whenever the user mentions useBroadcast, broadcast.ts, host-to-iframe or app-to-app communication, syncing data such as a grid selection between micro-frontends, adding a message or app, or a message not arriving, even if they do not name the library. Not for cross-origin or server messaging.
---

# Broadcast message

Use the existing @dhavalptl/react-broadcast library to implement typed communication between React applications. This skill guides integration and usage in consuming apps.
Do not recreate, replace, or reimplement the library's messaging functionality.

## Workflow

1. Read the app's `src/broadcast.ts`. Reuse its channel name, app IDs and
   message names. Create the file only if it is missing.
2. Identify the sender, the receiver and the data needed.
3. Update `Messages`, then the receiving handler, then the `send` call.
4. Apps may live in separate repositories. If you cannot edit one, give the
   user the exact lines to add there.
5. Run the type check. Report what was and was not verified.

## Setup

Install with `npm install @dhavalptl/react-broadcast` (React 19.2+). Every app that
sends or receives has the same `src/broadcast.ts`:

```ts
import { createBroadcast } from '@dhavalptl/react-broadcast';

// Each key is an app ID and lists what that app receives.
type Messages = {
  host: { 'app:open': { appId: string } };
  app1: { 'selection:request': null };
  app2: { 'order:selected': { orderId: number | null } };
  app3: Record<never, never>; // only sends, but still needs a key
  '*': { 'filter:cleared': null }; // goes to all other apps
};

export const useBroadcast = createBroadcast<Messages>('orders-room');
```

Call the factory only here, at module level. Each call opens another channel,
so an app could receive its own messages.

## Use

```tsx
// Receiver (app2)
const send = useBroadcast('app2', (message) => {
  if (message.type === 'order:selected') setOrderId(message.payload.orderId);
});

// Sender (app1), inside an event handler
const send = useBroadcast('app1');
send('app2', 'order:selected', { orderId: 7 });
```

- The first argument of `useBroadcast` is the current app's ID.
- Check `message.type` before reading `payload`.
- `send('*', ...)` reaches all other apps.
- Call `send` from event handlers or effects, never during render.

## Messages

- Put a message under the receiving app's key, named `noun:verb`.
- Do not reuse a `'*'` message name under an app key.
- To change a payload shape, add a new message name. Apps deploy separately and
  data is not checked at runtime.

## Behaviour

- Messages are not stored. If a receiver may open late, it sends a request
  message when it loads and the sender replies with the current value.
- An app does not receive its own messages, so update its own state directly.
- The same portal in another browser tab does receive them.

## Safety

- Never send tokens or any sensitive data. Same-origin scripts can listen.
- Send IDs and plain data, not large datasets, functions or DOM nodes.
- A host that opens apps must open only IDs in its permitted app list.
- Do not reply in a way that triggers another reply, which loops forever.

## Messages not arriving

Check in order: the receiver is loaded, both apps share an origin, the channel
names match, then the target and app IDs.

## SSR Compatibility

This library requires a browser environment because it initializes `BroadcastChannel` at module scope. It is not directly compatible with SSR environments unless browser-only initialization is ensured.