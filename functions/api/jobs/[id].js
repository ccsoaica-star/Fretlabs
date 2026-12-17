const API_BASE = 'https://jam-jam.org/api/v1';

export async function onRequestGet({ params, env }) {
  if (!env.JAM_JAM_API_KEY) return json({ error: 'Chưa cấu hình API key trên Cloudflare.' }, 503);
  const id = String(params.id || '');
  if (!/^[A-Za-z0-9_-]{3,100}$/.test(id)) return json({ error: 'Mã tác vụ không hợp lệ.' }, 400);

  const upstream = await fetch(`${API_BASE}/jobs/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${env.JAM_JAM_API_KEY}` },
    cf: { cacheTtl: 0, cacheEverything: false }
  });
  const headers = new Headers({
    'Content-Type': upstream.headers.get('Content-Type') || 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  const retryAfter = upstream.headers.get('Retry-After');
  if (retryAfter) headers.set('Retry-After', retryAfter);
  return new Response(upstream.body, { status: upstream.status, headers });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
