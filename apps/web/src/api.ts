import { useQuery } from '@tanstack/react-query';
import type { Session } from './types';

let session: Session | null = null;
let refreshing: Promise<Session | null> | null = null;
let onSession: ((value: Session | null) => void) | undefined;
export function setSession(value: Session | null) {
  session = value;
  onSession?.(value);
}
export function watchSession(callback: (session: Session | null) => void) {
  onSession = callback;
  return () => { onSession = undefined; };
}
export function refresh() {
  if (!refreshing) refreshing = fetch('/api/auth/refresh',{ method:'POST' })
    .then(async response => response.ok ? await response.json() as Session : null)
    .then(value => { setSession(value); return value; })
    .finally(() => { refreshing = null; });
  return refreshing;
}
export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
export async function api<T>(path: string, options: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(options.headers);
  if (session) headers.set('Authorization','Bearer ' + session.accessToken);
  if (options.body) headers.set('Content-Type','application/json');
  const result = await fetch('/api' + path,{ ...options,headers });
  if (result.status === 401 && session && retry && !path.startsWith('/auth/')) {
    const used = headers.get('Authorization');
    if ('Bearer ' + session.accessToken !== used || await refresh()) return api<T>(path,options,false);
  }
  if (!result.ok) {
    const error = await result.json().catch(() => null);
    throw new ApiError(result.status,Array.isArray(error?.message) ? error.message.join('. ') : error?.message ?? 'The service is unavailable');
  }
  return result.status === 204 ? undefined as T : result.json();
}
export function resource<T>(path: string, interval?: number, enabled = true) {
  return useQuery({ queryKey:[path], queryFn:({signal})=>api<T>(path,{signal}), refetchInterval:interval, enabled,
    retry:(count,error)=>!(error instanceof ApiError && error.status < 500) && count < 1 });
}
export async function connectLive(signal: AbortSignal, onChange: () => void, onConnected: (connected: boolean)=>void) {
  let wait = 600;
  while (!signal.aborted && session) {
    try {
      const response = await fetch('/api/live/stream',{signal,headers:{Authorization:'Bearer ' + session.accessToken}});
      if (response.status === 401) { await refresh(); continue; }
      if (!response.ok || !response.body) throw new Error('Live stream unavailable');
      wait = 600;
      onConnected(true);
      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let pending = '';
      try {
        while (!signal.aborted) {
          const item = await reader.read();
          if (item.done) break;
          pending += item.value;
          const frames = pending.split('\n\n');
          pending = frames.pop() ?? '';
          if (frames.some(frame => frame.includes('event: change'))) onChange();
        }
      } finally { reader.releaseLock(); }
    } catch { /* Reconnect and retain the polling fallback. */ }
    if (!signal.aborted) {
      onConnected(false);
      await new Promise(resolve => window.setTimeout(resolve,wait));
      wait = Math.min(wait * 2,10000);
    }
  }
}
