const API_BASE = 'https://jam-jam.org/api/v1';
const ALLOWED_OUTPUTS = new Set([
  'ascii-tab', 'pdf-tab', 'midi', 'musicxml', 'melody-json', 'chords-lab', 'key-bpm'
]);

export async function onRequestPost({ request, env }) {
  if (!env.JAM_JAM_API_KEY) {
    return json({
      error: 'Thiếu cấu hình JAM_JAM_API_KEY. Hãy thêm API key ở Cloudflare Pages → Settings → Variables and Secrets (Encrypt).'
    }, 503);
  }

  let incoming;
  try {
    incoming = await request.formData();
  } catch {
    return json({ error: 'Không đọc được dữ liệu upload. Vui lòng thử lại bằng file audio khác.' }, 400);
  }

  const audio = incoming.get('audio');
  const output = String(incoming.get('output') || 'ascii-tab');
  if (!(audio instanceof File) || audio.size === 0) {
    return json({ error: 'Bạn chưa chọn file audio hoặc file đang trống.' }, 400);
  }
  if (!ALLOWED_OUTPUTS.has(output)) {
    return json({ error: 'Định dạng đầu ra không được hỗ trợ.' }, 400);
  }

  const form = new FormData();
  form.set('file', audio, audio.name || 'audio-upload');
  form.set('inputFormat', 'audio-file');
  form.set('output', output);

  let upstream;
  try {
    upstream = await fetch(`${API_BASE}/jobs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.JAM_JAM_API_KEY}` },
      body: form
    });
  } catch {
    return json({ error: 'Không kết nối được máy chủ phân tích. Hãy thử lại sau.' }, 502);
  }

  return proxyResponse(upstream);
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function proxyResponse(upstream) {
  const headers = new Headers();
  headers.set('Content-Type', upstream.headers.get('Content-Type') || 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  const retryAfter = upstream.headers.get('Retry-After');
  if (retryAfter) headers.set('Retry-After', retryAfter);
  return new Response(upstream.body, { status: upstream.status, headers });
}
