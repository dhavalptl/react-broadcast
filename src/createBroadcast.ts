import { useCallback, useEffect, useEffectEvent } from 'react';

type AppId<M> = Exclude<keyof M & string, '*'>;
type Inbox<M, T extends keyof M> = M[T] & ('*' extends keyof M ? M['*'] : unknown);

export type TypedMessage<M, A extends keyof M> = {
  [K in keyof Inbox<M, A>]: { source: AppId<M>; target: A | '*'; type: K; payload: Inbox<M, A>[K] };
}[keyof Inbox<M, A>];

export function createBroadcast<M extends Record<keyof M, object>>(channelName: string) {
  // Created once per app
  const channel = new BroadcastChannel(channelName);

  return function useBroadcast<A extends AppId<M>>(
    appId: A,
    onMessage?: (message: TypedMessage<M, A>) => void,
  ) {
    const handleMessage = useEffectEvent((data: TypedMessage<M, A> | null) => {
      if (data?.target === appId || data?.target === '*') onMessage?.(data);
    });

    useEffect(() => {
      const listener = ({ data }: MessageEvent) => handleMessage(data);
      channel.addEventListener('message', listener);
      return () => channel.removeEventListener('message', listener);
    }, []);

    return useCallback(<T extends keyof M & string, K extends keyof Inbox<M, T> & string>(
      target: T, type: K, payload: Inbox<M, T>[K],
    ) => {
      channel.postMessage({ source: appId, target, type, payload });
    }, [appId]);
  };
}