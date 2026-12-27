# @dhavalptl/react-broadcast

Type-safe cross-application messaging for React applications using the browser's native `BroadcastChannel` API.

`@dhavalptl/react-broadcast` enables communication between same-origin React applications, including host applications, iframe apps, and micro-frontends, using a shared channel and strongly typed message contracts.

## Features

- **Type-safe messaging** – Validate message names, targets, and payloads at compile time.
- **App-to-app communication** – Send messages to specific applications.
- **Wildcard broadcasting** – Broadcast messages to all other applications.
- **React hooks API** – Integrates naturally with React components.
- **Shared channel** – Reuses a single channel instance per factory.
- **Cross-tab communication** – Communicate between browser tabs on the same origin.
- **Lightweight** – Built on the native browser `BroadcastChannel` API.

## Installation

```bash
npm install @dhavalptl/react-broadcast
```

**React requirement:** React 19.2+ when using the native `useEffectEvent` implementation.

## Getting Started

### 1. Define your message contracts

Create `src/broadcast.ts` in each participating application.

```ts
import { createBroadcast } from '@dhavalptl/react-broadcast';

type Messages = {
  // Messages received by the host
  host: {
    'app:open': { appId: string };
  };

  // Messages received by app1
  app1: {
    'selection:request': null;
  };

  // Messages received by app2
  app2: {
    'order:selected': { orderId: number | null };
  };

  // App that only sends messages
  app3: Record<never, never>;

  // Messages received by all applications
  '*': {
    'filter:cleared': null;
  };
};

export const useBroadcast =
  createBroadcast<Messages>('orders-room');
```

**Important:**
- Every participating application must use the same channel name.
- Each application must have an app ID in the `Messages` type.
- Each app key defines the messages that application can receive.
- The `'*'` key defines messages available to all applications.
- Create the factory once per app and channel, at module level.

### 2. Receive messages

Use `useBroadcast` with the current application's ID and a message handler.

```tsx
import { useState } from 'react';
import { useBroadcast } from './broadcast';

function OrderDetails() {
  const [orderId, setOrderId] = useState<number | null>(null);

  useBroadcast('app2', (message) => {
    if (message.type === 'order:selected') {
      setOrderId(message.payload.orderId);
    }
  });

  return <div>Selected order: {orderId}</div>;
}
```

### 3. Send messages

Call the returned `send` function from an event handler or effect.

```tsx
import { useBroadcast } from './broadcast';

function OrderList() {
  const send = useBroadcast('app1');

  function selectOrder() {
    send('app2', 'order:selected', {
      orderId: 7,
    });
  }

  return (
    <button onClick={selectOrder}>
      Select Order
    </button>
  );
}
```

TypeScript validates:
- The target application exists.
- The message is declared for that target.
- The payload matches the declared structure.

## Broadcasting Messages

Use `'*'` as the target to broadcast a message to all other applications.

```ts
const send = useBroadcast('app1');

send('*', 'filter:cleared', null);
```

Every participating application can receive this message through its own `useBroadcast` handler.

Wildcard messages can also be sent to a specific application:

```ts
send('app2', 'filter:cleared', null);
```

## Message Contracts

Messages follow a receiver-oriented structure.

```ts
type Messages = {
  host: {
    'app:open': { appId: string };
  };

  grid: {
    'selection:changed': { rowIds: number[] };
  };

  details: {
    'record:updated': { recordId: string };
  };

  '*': {
    'filter:cleared': null;
  };
};
```

Naming conventions:

- Use `noun:verb` for message names.
- Declare messages under the receiving application's key.
- Use `null` for messages without payloads.
- Avoid reusing wildcard message names under individual app keys.
- Add a new message name when changing an existing payload contract.

## Synchronizing Application State

Messages are not persisted. If an application sends a message before another application is ready, the receiver will miss it.

For applications that need initial synchronization, use a request-response pattern.

For example:

**Receiver:**

```tsx
const send = useBroadcast('app1', (message) => {
  if (message.type === 'selection:changed') {
    setSelection(message.payload.rowIds);
  }
});

useEffect(() => {
  send('host', 'selection:request', null);
}, [send]);
```

**Sender:**

Handle `selection:request` in the host and respond with the current selection.

Avoid response handlers that trigger another request, as this can create infinite message loops.

## How It Works

The library uses the browser's native `BroadcastChannel` API.

- Applications sharing the same origin and channel name can communicate.
- Messages are delivered to other channel instances.
- An application does not receive its own message through the same BroadcastChannel instance.
- Other browser tabs using the same channel can receive messages.
- Messages are not stored or replayed.
- Communication is asynchronous.

## Requirements and Limitations

| Requirement | Details |
|---|---|
| React | 19.2+ for native `useEffectEvent` implementation |
| Browser | Requires `BroadcastChannel` support |
| Origin | Applications must share the same origin |
| Messaging | Asynchronous, without persistence |
| Payloads | Structured-clone-compatible data |
| SSR | Not directly supported with module-level browser initialization |

### SSR Compatibility

The library initializes `BroadcastChannel` at module scope. Therefore, importing it in an SSR environment where `BroadcastChannel` is unavailable can cause errors.

Ensure browser-only initialization before integrating it into SSR applications.

### Security

- Never transmit authentication tokens or sensitive personal information.
- Treat incoming messages as runtime data, not trusted TypeScript values.
- Validate payloads when necessary.
- Send minimal data such as IDs instead of large application datasets.
- Validate app IDs before using them to navigate or open applications.

## Best Practices

1. Maintain a shared message contract across participating applications.
2. Keep the factory at module scope.
3. Use one factory instance per application and channel.
4. Keep payloads small and serializable.
5. Handle messages using explicit `message.type` checks.
6. Use request-response synchronization for late-loading applications.
7. Update local state directly when sending messages that affect the sender.
8. Avoid circular message responses.
9. Validate incoming data when crossing application boundaries.

## Example Use Cases

- Host-to-iframe communication.
- Synchronizing grid selections between micro-frontends.
- Sharing filters across applications.
- Notifying applications about record updates.
- Coordinating application navigation.
- Synchronizing state across browser tabs.