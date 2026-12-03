import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type PocketBase from 'pocketbase';
import { recoverRealtime } from './realtime';
let stop: (() => void) | undefined;
beforeEach(() => vi.useFakeTimers());
afterEach(() => { stop?.(); vi.useRealTimers(); });
function setup() {
  let connected: () => void = () => {};
  const off = vi.fn().mockResolvedValue(undefined);
  const subscribe = vi.fn().mockImplementation((_topic, fn) => { connected = fn; return Promise.resolve(off); });
  const authStore = { isValid: true };
  const resync = vi.fn();
  stop = recoverRealtime({ realtime: { subscribe }, authStore } as unknown as PocketBase, resync);
  return { subscribe, off, resync, authStore, connected: () => connected() };
}
it('reconciles missed changes on SSE reconnect and return from sleep', async () => {
  const s = setup();
  await vi.advanceTimersByTimeAsync(0);
  s.resync.mockClear();
  s.connected();
  await vi.advanceTimersByTimeAsync(0);
  expect(s.resync).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('focus'));
  window.dispatchEvent(new Event('pageshow'));
  window.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(0);
  expect(s.resync).toHaveBeenCalledTimes(2);
});
it('refreshes visible clients when a stream silently stalls, and stops after unmount', async () => {
  const s = setup();
  await vi.advanceTimersByTimeAsync(30_010);
  expect(s.resync.mock.calls.length).toBeGreaterThanOrEqual(2);
  stop!();
  await vi.advanceTimersByTimeAsync(0);
  const count = s.resync.mock.calls.length;
  window.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(s.resync).toHaveBeenCalledTimes(count);
  expect(s.off).toHaveBeenCalledTimes(1);
  stop = undefined;
});
it('does not refresh hidden or signed-out clients', async () => {
  const s = setup();
  await vi.advanceTimersByTimeAsync(0);
  s.resync.mockClear();
  const spy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  window.dispatchEvent(new Event('focus'));
  await vi.advanceTimersByTimeAsync(30_010);
  expect(s.resync).not.toHaveBeenCalled();
  spy.mockRestore();
  s.authStore.isValid = false;
  s.connected();
  await vi.advanceTimersByTimeAsync(30_010);
  expect(s.resync).not.toHaveBeenCalled();
});
it('retries a rejected subscription without an unhandled rejection', async () => {
  const s = setup();
  stop!();
  s.subscribe.mockRejectedValueOnce(new Error('offline'));
  stop = recoverRealtime({ realtime: { subscribe: s.subscribe }, authStore: s.authStore } as unknown as PocketBase, s.resync);
  await vi.advanceTimersByTimeAsync(2100);
  expect(s.subscribe).toHaveBeenCalledTimes(3);
});
