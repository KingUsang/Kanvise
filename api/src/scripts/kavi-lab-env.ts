// Ensures in-memory Kavi Lab can boot locally on Node 20+ even when SUPABASE_URL /
// SUPABASE_SERVICE_ROLE_KEY are not yet filled in `api/.env`.
if (process.env.NODE_ENV !== 'production') {
  process.env.SUPABASE_URL ||= 'http://127.0.0.1:54321'
  process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'kavi-lab-in-memory-placeholder'
  if (typeof (globalThis as any).WebSocket === 'undefined') {
    ;(globalThis as any).WebSocket = class FakeLocalWebSocket {}
  }
}
