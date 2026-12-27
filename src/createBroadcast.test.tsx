// @vitest-environment jsdom
import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBroadcast } from './createBroadcast';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type Messages = {
  host: { 'app:open': { appId: string } };
  app1: { 'selection:request': null };
  app2: { 'order:selected': { orderId: number | null } };
  '*': { 'filter:cleared': null };
};
type Hook = ReturnType<typeof createBroadcast<Messages>>;
type AppName = 'host' | 'app1' | 'app2';
type Handler = (message: unknown) => void;
type Listener = (event: { data: unknown }) => void;

// Synchronous fake: copies data and never delivers to the sending channel.
class FakeChannel {
  static all: FakeChannel[] = [];
  name: string;
  listeners = new Set<Listener>();
  constructor(name: string) {
    this.name = name;
    FakeChannel.all.push(this);
  }
  addEventListener(_type: string, listener: Listener) { this.listeners.add(listener); }
  removeEventListener(_type: string, listener: Listener) { this.listeners.delete(listener); }
  postMessage(data: unknown) {
    const copy = structuredClone(data);
    for (const other of FakeChannel.all) {
      if (other !== this && other.name === this.name) {
        other.listeners.forEach((listener) => listener({ data: copy }));
      }
    }
  }
}
vi.stubGlobal('BroadcastChannel', FakeChannel);

// One factory call = one app with its own channel
const loadApp = (room = 'room') => createBroadcast<Messages>(room);

const roots: Root[] = [];

function mount<A extends AppName>(
  useBroadcast: Hook,
  appId: A,
  handler: Handler | null = vi.fn<Handler>(),
  strict = false,
) {
  let send!: ReturnType<typeof useBroadcast<A>>;
  function Harness({ onMessage }: { onMessage: Handler | null }) {
    send = useBroadcast(appId, onMessage ?? undefined);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  const render = (next: Handler | null) => act(() => {
    const element = <Harness onMessage={next} />;
    root.render(strict ? <StrictMode>{element}</StrictMode> : element);
  });
  render(handler);
  return {
    onMessage: handler,
    render,
    unmount: () => act(() => root.unmount()),
    get send() { return send; },
  };
}

const setup = () => ({
  host: mount(loadApp(), 'host'),
  app1: mount(loadApp(), 'app1'),
  app2: mount(loadApp(), 'app2'),
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  FakeChannel.all = [];
});

describe('delivery', () => {
  it('delivers a targeted message only to its target', () => {
    const { host, app1, app2 } = setup();
    app1.send('app2', 'order:selected', { orderId: 7 });

    expect(app2.onMessage).toHaveBeenCalledExactlyOnceWith({
      source: 'app1', target: 'app2', type: 'order:selected', payload: { orderId: 7 },
    });
    expect(host.onMessage).not.toHaveBeenCalled();
    expect(app1.onMessage).not.toHaveBeenCalled();
  });

  it('delivers "*" to every app except the sender', () => {
    const { host, app1, app2 } = setup();
    app1.send('*', 'filter:cleared', null);

    expect(host.onMessage).toHaveBeenCalledOnce();
    expect(app2.onMessage).toHaveBeenCalledOnce();
    expect(app1.onMessage).not.toHaveBeenCalled();
  });

  it('does not deliver to other components in the sending app', () => {
    const hook = loadApp();
    const sender = mount(hook, 'app1');
    const sibling = mount(hook, 'app1');
    sender.send('*', 'filter:cleared', null);

    expect(sibling.onMessage).not.toHaveBeenCalled();
  });

  it('delivers to every component in the receiving app', () => {
    const app1 = mount(loadApp(), 'app1');
    const hook = loadApp();
    const first = mount(hook, 'app2');
    const second = mount(hook, 'app2');
    app1.send('app2', 'order:selected', { orderId: 1 });

    expect(first.onMessage).toHaveBeenCalledOnce();
    expect(second.onMessage).toHaveBeenCalledOnce();
  });

  it('keeps channel names separate', () => {
    const app1 = mount(loadApp('orders'), 'app1');
    const app2 = mount(loadApp('hr'), 'app2');
    app1.send('*', 'filter:cleared', null);

    expect(app2.onMessage).not.toHaveBeenCalled();
  });

  it('reaches another browser-tab copy of the sending app', () => {
    const tab1 = mount(loadApp(), 'app1');
    const tab2 = mount(loadApp(), 'app1');
    tab1.send('*', 'filter:cleared', null);

    expect(tab2.onMessage).toHaveBeenCalledOnce();
  });

  it('supports request and reply', () => {
    const reply = vi.fn<Handler>();
    const app2 = mount(loadApp(), 'app2', reply);
    const app1 = mount(loadApp(), 'app1', () => {
      app1.send('app2', 'order:selected', { orderId: 3 });
    });
    app2.send('app1', 'selection:request', null);

    expect(reply).toHaveBeenCalledOnce();
  });
});

describe('edge cases', () => {
  it.each([null, undefined, 'text', 42, {}, { target: 'app9' }])(
    'ignores malformed data: %j',
    (data) => {
      const app2 = mount(loadApp(), 'app2');
      new FakeChannel('room').postMessage(data);

      expect(app2.onMessage).not.toHaveBeenCalled();
    },
  );

  it('does not validate payloads at runtime', () => {
    const app2 = mount(loadApp(), 'app2');
    new FakeChannel('room').postMessage({
      source: 'app1', target: 'app2', type: 'order:selected', payload: 'bad',
    });

    expect(app2.onMessage).toHaveBeenCalledOnce();
  });

  it('does not replay messages to late subscribers', () => {
    const app1 = mount(loadApp(), 'app1');
    app1.send('app2', 'order:selected', { orderId: 1 });
    const app2 = mount(loadApp(), 'app2');

    expect(app2.onMessage).not.toHaveBeenCalled();
  });

  it('allows a send-only component', () => {
    const app1 = mount(loadApp(), 'app1', null);
    const app2 = mount(loadApp(), 'app2');

    expect(() => app2.send('app1', 'selection:request', null)).not.toThrow();
    app1.send('app2', 'order:selected', { orderId: 1 });
    expect(app2.onMessage).toHaveBeenCalledOnce();
  });

  it('throws for a payload that cannot be cloned', () => {
    const app1 = mount(loadApp(), 'app1');
    const bad = (() => 1) as unknown as number;

    expect(() => app1.send('app2', 'order:selected', { orderId: bad })).toThrow();
  });
});

describe('lifecycle', () => {
  it('creates one channel per factory call, not per component', () => {
    const hook = loadApp();
    mount(hook, 'app1');
    mount(hook, 'app2');
    expect(FakeChannel.all).toHaveLength(1);

    loadApp();
    expect(FakeChannel.all).toHaveLength(2);
  });

  it('keeps one listener and a stable send, using the latest handler', () => {
    const app1 = mount(loadApp(), 'app1');
    const app2 = mount(loadApp(), 'app2');
    const firstSend = app2.send;
    const latest = vi.fn<Handler>();
    app2.render(latest);
    app1.send('app2', 'order:selected', { orderId: 1 });

    expect(app2.send).toBe(firstSend);
    expect(FakeChannel.all[1]!.listeners.size).toBe(1);
    expect(latest).toHaveBeenCalledOnce();
    expect(app2.onMessage).not.toHaveBeenCalled();
  });

  it('removes listeners on unmount', () => {
    const app1 = mount(loadApp(), 'app1');
    const hook = loadApp();
    const gone = mount(hook, 'app2');
    const stays = mount(hook, 'app2');
    gone.unmount();
    app1.send('app2', 'order:selected', { orderId: 1 });

    expect(gone.onMessage).not.toHaveBeenCalled();
    expect(stays.onMessage).toHaveBeenCalledOnce();

    stays.unmount();
    expect(FakeChannel.all[1]!.listeners.size).toBe(0);
  });

  it('does not duplicate delivery in StrictMode', () => {
    const app1 = mount(loadApp(), 'app1');
    const app2 = mount(loadApp(), 'app2', vi.fn<Handler>(), true);
    app1.send('app2', 'order:selected', { orderId: 1 });

    expect(app2.onMessage).toHaveBeenCalledOnce();
  });
});

// Compile-time only: checked by TypeScript, never run
export function typeChecks(send: ReturnType<Hook>) {
  send('app2', 'order:selected', { orderId: null });
  // @ts-expect-error wrong payload type
  send('app2', 'order:selected', { orderId: '1' });
  // @ts-expect-error app1 does not receive this
  send('app1', 'order:selected', { orderId: 1 });
  // @ts-expect-error unknown app
  send('app9', 'filter:cleared', null);
}