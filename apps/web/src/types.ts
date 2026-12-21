export type Identity = { sub: string; org: string; role: 'admin' | 'engineer' | 'viewer'; name: string };
export type Session = { accessToken: string; user: Identity };
export type Reading = { eventId: string; observedAt: string; ingestedAt: string; processedAt: string; battery: number;
  temperature: number; speed: number; load: number; position: { x: number; z: number }; anomalies: { reason: string }[];
  correlationId: string; componentState: string };
export type Vehicle = { id: string; name: string; zone: string; model: string; facility_name: string;
  status: 'healthy' | 'degraded' | 'offline' | 'maintenance'; telemetry: Reading | null };
export type Incident = { id: string; vehicle: string; title: string; status: string; severity: string;
  created: string; updated: string; version: number; owner: string | null; owner_name?: string; correlation_id: string;
  evidence: { component: string; observed: number; threshold: number; reason: string } };
export type Timeline = { id: number; action: string; actor_name: string | null; occurred: string;
  details: { note?: string; status?: string; version?: number } };
export type Detail = { incident: Incident; timeline: Timeline[]; notifications: {
  channel: string; delivered: string; delivery_key: string; timelineAt: string; clockDiscontinuity: number
}[] };
export type Replay = Detail & { samples: Reading[]; source: Reading | null; start: string; end: string; truncated: boolean; afterWindowOpen: boolean };
export type Summary = { count: number; healthy: number; offline: number; critical: number; active: number; lastMinute: number; rate: number };
export type Health = { api: boolean; mysql: boolean; mongo: boolean; redis: boolean;
  kafka: {up: boolean; rawLag?: number; processedLag?: number; deadLetterOffsetSpan?: number};
  processor: {up: boolean}; search: {up: boolean}; graph: {up: boolean}; outboxPending: number | null;
  metrics: {accepted: number; processed: number; duplicate: number; failures: number; lastLatencyMs: number | null} };
export const label = (value: string) => value.toLowerCase().split('_').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
export const hour = (value?: string) => value ? new Date(value).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit' }) : '—';
export const fullTime = (value?: string) => value ? new Date(value).toLocaleString([], { hour12: false }) : '—';
