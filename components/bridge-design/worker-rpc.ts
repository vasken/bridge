// Minimal request/response over postMessage.
type Request = { id: number; method: string; payload: unknown };
type Response = { id: number; result?: unknown; error?: string };

type Methods = Record<string, (payload: never) => unknown>;

/** Worker side: answer requests with `methods`, once `ready` has resolved. */
export function serve(methods: Methods, ready: Promise<unknown>) {
  const scope = self as unknown as {
    onmessage: ((event: MessageEvent<Request>) => void) | null;
    postMessage(message: Response): void;
  };
  scope.onmessage = async ({ data: { id, method, payload } }) => {
    try {
      await ready;
      scope.postMessage({ id, result: await methods[method](payload as never) });
    } catch (error) {
      scope.postMessage({
        id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  };
}

export type RpcClient<M extends Methods> = {
  call<K extends keyof M & string>(
    method: K,
    payload: Parameters<M[K]>[0],
  ): Promise<Awaited<ReturnType<M[K]>>>;
  close(): void;
};

/** Page side. A worker that fails to load rejects everything outstanding. */
export function connect<M extends Methods>(worker: Worker): RpcClient<M> {
  const pending = new Map<
    number,
    { resolve: (value: never) => void; reject: (error: Error) => void }
  >();
  let nextId = 0;
  let failure: Error | null = null;

  const fail = (error: Error) => {
    failure = error;
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
  };
  worker.onmessage = ({ data }: MessageEvent<Response>) => {
    const request = pending.get(data.id);
    pending.delete(data.id);
    if (data.error !== undefined) request?.reject(new Error(data.error));
    else request?.resolve(data.result as never);
  };
  worker.onerror = (event) => fail(new Error(event.message || "Worker failed to load"));

  return {
    call: (method, payload) =>
      new Promise((resolve, reject) => {
        if (failure) return reject(failure);
        const id = nextId++;
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, method, payload } satisfies Request);
      }),
    close() {
      worker.terminate();
      fail(new Error("Worker closed"));
    },
  };
}

/**
 * Resolves with every result, or with those ready after `ms`. Always waits for
 * at least one, and rejects if any request fails before then.
 */
export function readyWithin<T>(requests: Promise<T>[], ms: number): Promise<T[]> {
  return new Promise((resolve, reject) => {
    const ready: T[] = [];
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      if (ready.length > 0) resolve(ready);
    }, ms);
    for (const request of requests)
      request.then(
        (result) => {
          ready.push(result);
          if (!late && ready.length < requests.length) return;
          clearTimeout(timer);
          resolve([...ready]);
        },
        (error) => {
          clearTimeout(timer);
          reject(error);
        },
      );
  });
}
