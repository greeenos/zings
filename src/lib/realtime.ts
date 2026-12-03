import type PocketBase from 'pocketbase';

/** SSE does not replay changes missed while a device was asleep or offline. */
export function recoverRealtime(pb: PocketBase, resync: () => void): () => void {
  let stopped = false;
  let refresh: ReturnType<typeof setTimeout> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let unsubscribe: (() => Promise<void>) | undefined;
  const request = () => {
    if (stopped || !pb.authStore.isValid || document.visibilityState === 'hidden') return;
    clearTimeout(refresh);
    refresh = setTimeout(() => { if (!stopped && pb.authStore.isValid) resync(); }, 0);
  };
  const connect = () => {
    void pb.realtime.subscribe('PB_CONNECT', request).then((off) => {
      if (stopped) void off().catch(() => {});
      else { unsubscribe = off; request(); }
    }).catch(() => {
      if (!stopped) retry = setTimeout(connect, 2000);
    });
  };
  connect();
  window.addEventListener('online', request);
  window.addEventListener('focus', request);
  window.addEventListener('pageshow', request);
  document.addEventListener('visibilitychange', request);
  // Also recover a silently stalled stream and access changes (e.g. unsharing)
  // for which the server can no longer send this client a record event.
  const safety = setInterval(request, 30_000);
  return () => {
    stopped = true;
    clearTimeout(refresh);
    clearTimeout(retry);
    clearInterval(safety);
    void unsubscribe?.().catch(() => {});
    window.removeEventListener('online', request);
    window.removeEventListener('focus', request);
    window.removeEventListener('pageshow', request);
    document.removeEventListener('visibilitychange', request);
  };
}
