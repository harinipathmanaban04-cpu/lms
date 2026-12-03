export const MEETING_PHASE = {
  IDLE: 'IDLE',
  INITIALIZING: 'INITIALIZING',
  READY: 'READY',
  JOINED: 'JOINED',
  LEAVING: 'LEAVING',
  DISPOSING: 'DISPOSING',
  DISPOSED: 'DISPOSED',
  REINITIALIZING: 'REINITIALIZING',
};

/**
 * Pure lifecycle controller for managing a single JitsiExternalAPI session
 * with generation tokens, serialized idempotent disposal, and stale-callback guards.
 */
export function createJitsiLifecycleController(onPhaseChange = () => {}) {
  let phase = MEETING_PHASE.IDLE;
  let generation = 0;
  let activeSession = null;
  let disposePromise = null;

  const setPhase = (next) => {
    phase = next;
    onPhaseChange(next);
  };

  const getPhase = () => phase;
  const getGeneration = () => generation;
  const getSession = () => activeSession;
  const getDisposePromise = () => disposePromise;

  const disposeSession = (target = activeSession) => {
    if (!target || target.disposed) {
      if (activeSession === target) activeSession = null;
      return Promise.resolve();
    }
    if (disposePromise) return disposePromise;

    target.disposed = true;
    const { api, listeners } = target;

    const run = () => {
      try {
        if (api && Array.isArray(listeners) && typeof api.removeEventListener === 'function') {
          for (const [eventName, handler] of listeners) {
            try {
              api.removeEventListener(eventName, handler);
            } catch {
              // ignore listener removal errors during teardown
            }
          }
          target.listeners = [];
        }
        if (api && typeof api.dispose === 'function') {
          api.dispose();
        }
      } finally {
        if (activeSession === target) activeSession = null;
        disposePromise = null;
      }
    };

    const task = Promise.resolve();
    disposePromise = task;
    run();
    return task;
  };

  const beginAttempt = () => {
    generation += 1;
    return generation;
  };

  const isStale = (gen, session = null) =>
    gen !== generation || Boolean(session?.disposed);

  const attachSession = (gen, api) => {
    const session = { api, generation: gen, listeners: [], disposed: false };
    activeSession = session;
    return session;
  };

  return {
    getPhase,
    getGeneration,
    getSession,
    getDisposePromise,
    setPhase,
    disposeSession,
    beginAttempt,
    isStale,
    attachSession,
  };
}
