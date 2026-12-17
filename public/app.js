(() => {
  const $ = (id) => document.getElementById(id);
  const API = '/api';
  const outputLabels = {
    'ascii-tab': 'Guitar tab',
    'melody-json': 'Nốt / Melody',
    'chords-lab': 'Hợp âm',
    'key-bpm': 'Tông / BPM',
    'pdf-tab': 'PDF Guitar Tab',
    midi: 'MIDI'
  };
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  let selectedFile = null;
  let currentResult = null;
  let currentDownloadUrl = null;
  let currentDownloadName = 'fretlab-result';
  let latestJob = null;

  function humanSize(bytes) {
    if (!Number.isFinite(bytes)) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function setNotice(message, kind = 'error') {
    const box = $('notice');
    box.textContent = message;
    box.className = `notice${kind === 'success' ? ' success' : ''}`;
    box.classList.remove('hidden');
  }

  function clearNotice() {
    $('notice').classList.add('hidden');
  }

  function setStatus(text, type = 'idle') {
    const pill = $('statusPill');
    pill.className = `status-pill${type === 'busy' ? ' busy' : type === 'done' ? ' done' : ''}`;
    pill.innerHTML = `<i></i>${escapeHtml(text.toUpperCase())}`;
  }

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[char]);
  }

  function setFile(file) {
    if (!file) return;
    selectedFile = file;
    $('fileName').textContent = file.name;
    $('fileMeta').textContent = `${humanSize(file.size)} · ${file.type || 'audio file'}`;
    $('fileCard').classList.remove('hidden');
    $('dropzone').classList.add('hidden');
    $('audioPreviewWrap').classList.remove('hidden');
    if ($('audioPreview').src) URL.revokeObjectURL($('audioPreview').src);
    $('audioPreview').src = URL.createObjectURL(file);
    $('analyzeButton').disabled = false;
    clearNotice();
  }

  function removeFile() {
    selectedFile = null;
    $('audioFile').value = '';
    $('fileCard').classList.add('hidden');
    $('dropzone').classList.remove('hidden');
    $('audioPreviewWrap').classList.add('hidden');
    $('audioPreview').removeAttribute('src');
    $('analyzeButton').disabled = true;
  }

  $('audioFile').addEventListener('change', (event) => setFile(event.target.files?.[0]));
  $('removeFile').addEventListener('click', removeFile);
  $('dropzone').addEventListener('dragover', (event) => {
    event.preventDefault();
    $('dropzone').classList.add('dragover');
  });
  $('dropzone').addEventListener('dragleave', () => $('dropzone').classList.remove('dragover'));
  $('dropzone').addEventListener('drop', (event) => {
    event.preventDefault();
    $('dropzone').classList.remove('dragover');
    const file = event.dataTransfer?.files?.[0];
    if (file) setFile(file);
  });

  document.querySelectorAll('input[name="output"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      document.querySelectorAll('.option-card').forEach((card) => card.classList.remove('selected'));
      radio.closest('.option-card').classList.add('selected');
      clearNotice();
    });
  });

  function selectedOutput() {
    return document.querySelector('input[name="output"]:checked')?.value || 'ascii-tab';
  }

  function updateProgress(percent, label, detail) {
    const value = Math.max(0, Math.min(100, Number(percent) || 0));
    $('progressWrap').classList.remove('hidden');
    $('progressBar').style.width = `${value}%`;
    $('progressPercent').textContent = `${Math.round(value)}%`;
    $('progressLabel').textContent = label;
    $('progressDetail').textContent = detail || '';
  }

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function readError(response) {
    let body = '';
    try {
      const data = await response.clone().json();
      body = data.detail || data.message || data.problem?.detail || data.error || data.title || JSON.stringify(data);
    } catch {
      try { body = await response.clone().text(); } catch { body = ''; }
    }
    return body || `Lỗi máy chủ (${response.status}).`;
  }

  async function startAnalysis() {
    if (!selectedFile) return;
    const output = selectedOutput();
    clearNotice();
    $('analyzeButton').disabled = true;
    $('analyzeButton').querySelector('span').textContent = 'Đang phân tích...';
    $('progressWrap').classList.remove('hidden');
    updateProgress(4, 'Đang gửi audio...', `Đầu ra: ${outputLabels[output]}.`);
    setStatus('ĐANG XỬ LÝ', 'busy');

    const form = new FormData();
    form.append('audio', selectedFile, selectedFile.name);
    form.append('output', output);

    try {
      const response = await fetch(`${API}/convert`, { method: 'POST', body: form });
      if (!response.ok) throw new Error(await readError(response));
      const job = await response.json();
      if (!job.id) throw new Error('Máy chủ không trả về mã tác vụ.');
      latestJob = job.id;
      await pollJob(job.id, output);
    } catch (error) {
      setStatus('CÓ LỖI', 'idle');
      setNotice(error.message || 'Không thể khởi tạo phân tích.');
      $('progressWrap').classList.add('hidden');
    } finally {
      $('analyzeButton').disabled = !selectedFile;
      $('analyzeButton').querySelector('span').textContent = 'Phân tích audio';
    }
  }

  async function pollJob(jobId, output) {
    const started = Date.now();
    let lastJob = null;
    for (let attempt = 0; attempt < 360; attempt++) {
      const response = await fetch(`${API}/jobs/${encodeURIComponent(jobId)}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(await readError(response));
      lastJob = await response.json();
      const phase = String(lastJob.phase || lastJob.status || 'processing').toLowerCase();
      const percent = lastJob.percent ?? lastJob.progress ?? (phase === 'queued' ? 8 : phase === 'done' ? 100 : 25 + Math.min(65, attempt / 4));
      const steps = Array.isArray(lastJob.steps) ? lastJob.steps.map((step) => step.label || step.name || step.phase).filter(Boolean).join(' · ') : '';
      updateProgress(percent, phase === 'queued' ? 'Đang chờ máy chủ...' : phase === 'done' ? 'Đã phân tích xong' : 'Đang xử lý audio...', steps || `Đã chạy ${Math.max(1, Math.round((Date.now() - started) / 1000))} giây.`);

      if (['done', 'completed', 'success'].includes(phase)) {
        updateProgress(100, 'Hoàn tất', 'Đang tải kết quả phân tích.');
        await loadResult(jobId, output);
        return;
      }
      if (['failed', 'error', 'cancelled', 'canceled'].includes(phase)) {
        throw new Error(lastJob.problem?.detail || lastJob.problem || lastJob.error || 'Tác vụ phân tích thất bại.');
      }
      const retry = Number(response.headers.get('Retry-After'));
      await wait(Number.isFinite(retry) && retry > 0 ? Math.min(retry * 1000, 8000) : 1800);
    }
    throw new Error('Tác vụ mất quá nhiều thời gian. Hãy kiểm tra lại file hoặc thử một đoạn audio ngắn hơn.');
  }

  async function loadResult(jobId, output) {
    const response = await fetch(`${API}/jobs/${encodeURIComponent(jobId)}/result`, { cache: 'no-store' });
    if (!response.ok) throw new Error(await readError(response));
    const blob = await response.blob();
    const contentType = response.headers.get('Content-Type') || blob.type || 'application/octet-stream';
    const disposition = response.headers.get('Content-Disposition') || '';
    const nameMatch = disposition.match(/filename\*?=(?:UTF-8''|\")?([^\";]+)/i);
    const extension = output === 'ascii-tab' ? 'txt' : output === 'melody-json' ? 'json' : output === 'chords-lab' ? 'csv' : output === 'key-bpm' ? 'txt' : output === 'pdf-tab' ? 'pdf' : output === 'midi' ? 'mid' : 'bin';
    currentDownloadName = nameMatch ? decodeURIComponent(nameMatch[1].replace(/"/g, '')) : `fretlab-${output}.${extension}`;
    if (currentDownloadUrl) URL.revokeObjectURL(currentDownloadUrl);
    currentDownloadUrl = URL.createObjectURL(blob);
    currentResult = { output, blob, contentType, text: null, data: null };

    if (contentType.includes('text') || contentType.includes('json') || ['ascii-tab', 'melody-json', 'chords-lab', 'key-bpm'].includes(output)) {
      const text = await blob.text();
      currentResult.text = text;
      try { currentResult.data = JSON.parse(text); } catch { currentResult.data = null; }
      renderTextResult(output, text, currentResult.data);
    } else {
      renderDownloadResult(output, contentType);
    }

    $('resultActions').classList.remove('hidden');
    $('downloadButton').onclick = downloadCurrentResult;
    $('copyButton').onclick = copyCurrentResult;
    $('progressWrap').classList.add('hidden');
    setStatus('ĐÃ PHÂN TÍCH', 'done');
    $('tabState').textContent = `Đã nhận kết quả: ${outputLabels[output]}`;
    setNotice(`Đã nhận kết quả ${outputLabels[output]}. Bạn có thể tiếp tục chạy loại phân tích khác trên cùng file audio.`, 'success');
  }

  function renderDownloadResult(output, contentType) {
    $('tabEmpty').classList.add('hidden');
    $('tabOutput').classList.remove('hidden');
    $('tabOutput').textContent = `${outputLabels[output]} đã sẵn sàng.\n\nĐịnh dạng: ${contentType}\nTên file: ${currentDownloadName}\n\nNhấn “Tải kết quả” để lưu file về thiết bị.`;
  }

  function renderTextResult(output, text, data) {
    if (output === 'ascii-tab') {
      $('tabEmpty').classList.add('hidden');
      $('tabOutput').classList.remove('hidden');
      $('tabOutput').textContent = text.trim() || 'Không có dữ liệu tab trong kết quả.';
      return;
    }
    if (output === 'key-bpm') {
      renderKeyAndScale(data, text);
      return;
    }
    if (output === 'chords-lab') {
      renderChords(text, data);
      return;
    }
    if (output === 'melody-json') {
      renderNotes(data, text);
      return;
    }
  }

  function textFromData(data, fallback) {
    if (typeof data === 'string') return data;
    if (data && typeof data === 'object') {
      for (const key of ['text', 'content', 'result', 'output', 'value', 'report']) {
        if (typeof data[key] === 'string') return data[key];
      }
      return JSON.stringify(data, null, 2);
    }
    return fallback || '';
  }

  function collectStrings(value, depth = 0, output = []) {
    if (depth > 7 || value == null) return output;
    if (typeof value === 'string' || typeof value === 'number') output.push(String(value));
    else if (Array.isArray(value)) value.slice(0, 500).forEach((item) => collectStrings(item, depth + 1, output));
    else if (typeof value === 'object') Object.values(value).slice(0, 300).forEach((item) => collectStrings(item, depth + 1, output));
    return output;
  }

  function renderKeyAndScale(data, rawText) {
    const text = textFromData(data, rawText);
    let key = '';
    let bpm = '';
    let timeSig = '';

    function scan(value, depth = 0) {
      if (depth > 8 || !value || typeof value !== 'object') return;
      if (Array.isArray(value)) { value.forEach((item) => scan(item, depth + 1)); return; }
      for (const [field, val] of Object.entries(value)) {
        const k = field.toLowerCase();
        if (!key && typeof val === 'string' && /(key|tonality|scale)/.test(k)) key = val;
        if (!bpm && (k === 'bpm' || k.includes('tempo')) && Number.isFinite(Number(val))) bpm = String(Math.round(Number(val)));
        if (!timeSig && /(time.?signature|meter)/.test(k) && typeof val === 'string') timeSig = val;
        if (val && typeof val === 'object') scan(val, depth + 1);
      }
    }
    scan(data);

    const allText = `${key} ${text}`;
    if (!key) {
      const match = allText.match(/\b([A-G](?:#|b)?)\s*(major|minor|maj|min|m)\b/i) || allText.match(/\b([A-G](?:#|b)?m)\b/);
      if (match) key = match[0].trim();
    }
    if (!bpm) {
      const match = text.match(/(?:bpm|tempo)\D{0,12}(\d{2,3}(?:\.\d+)?)/i) || text.match(/\b(\d{2,3}(?:\.\d+)?)\s*bpm\b/i);
      if (match) bpm = String(Math.round(Number(match[1])));
    }
    if (!timeSig) {
      const match = text.match(/\b(\d\s*\/\s*\d)\b/);
      if (match) timeSig = match[1].replace(/\s/g, '');
    }

    const parsed = parseKey(key);
    if (key) $('keyValue').textContent = normalizeKeyLabel(key);
    if (bpm) $('bpmValue').innerHTML = `${escapeHtml(bpm)} <em>BPM</em>`;
    if (timeSig) $('timeValue').textContent = timeSig;
    if (parsed) {
      const scale = getScale(parsed.root, parsed.mode);
      $('scaleValue').textContent = `${scale.label} scale`;
      drawFretboard(scale);
    } else if (key) {
      $('scaleValue').textContent = 'Đã nhận diện tông';
    }
    if (!key && !bpm) {
      setNotice('Đã nhận file kết quả key/BPM, nhưng định dạng dữ liệu chưa khớp bộ đọc giao diện. Bạn vẫn có thể tải file gốc để xem chi tiết.', 'success');
    }
  }

  function parseKey(keyText) {
    if (!keyText) return null;
    const cleaned = String(keyText).replace(/[_-]/g, ' ').trim();
    let match = cleaned.match(/\b([A-G](?:#|b)?)\s*(major|maj|minor|min|m)?\b/i);
    if (!match) return null;
    const rootText = match[1];
    const modeText = (match[2] || '').toLowerCase();
    const root = normalizePitchClass(rootText);
    if (root < 0) return null;
    return { root, mode: modeText.startsWith('m') && modeText !== 'major' && modeText !== 'maj' ? 'minor' : 'major' };
  }

  function normalizePitchClass(value) {
    const text = String(value).replace('♯', '#').replace('♭', 'b');
    const enharmonics = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', 'E#': 'F', 'B#': 'C', Cb: 'B', Fb: 'E' };
    const canonical = enharmonics[text] || text;
    return noteNames.indexOf(canonical);
  }

  function normalizeKeyLabel(value) {
    return String(value).replace(/\bmaj\b/i, 'major').replace(/\bmin\b/i, 'minor').replace(/([A-G])b\b/g, '$1♭').replace(/#/g, '♯');
  }

  function getScale(root, mode) {
    const intervals = mode === 'minor' ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const names = intervals.map((interval) => noteNames[(root + interval) % 12]);
    return { root, mode, notes: intervals.map((interval) => (root + interval) % 12), names, label: `${noteNames[root]} ${mode}` };
  }

  function drawFretboard(scale) {
    $('fretboardEmpty').classList.add('hidden');
    $('fretboardScroll').classList.remove('hidden');
    $('fretNumbers').innerHTML = '<span>STRING</span>' + Array.from({ length: 13 }, (_, index) => `<span>${index}</span>`).join('');
    const strings = [
      { name: 'E4', midi: 64 }, { name: 'B3', midi: 59 }, { name: 'G3', midi: 55 },
      { name: 'D3', midi: 50 }, { name: 'A2', midi: 45 }, { name: 'E2', midi: 40 }
    ];
    $('fretboard').innerHTML = strings.map((string) => {
      const cells = Array.from({ length: 13 }, (_, fret) => {
        const pitch = (string.midi + fret) % 12;
        const inScale = scale.notes.includes(pitch);
        const isRoot = pitch === scale.root;
        return `<div class="fret-cell">${inScale ? `<span class="fret-note${isRoot ? ' root' : ''}" title="${noteNames[pitch]} · fret ${fret}">${noteNames[pitch]}</span>` : ''}</div>`;
      }).join('');
      return `<div class="fret-row"><div class="string-label">${string.name}</div>${cells}</div>`;
    }).join('');
  }

  function findChordTokens(text) {
    const regex = /(^|[^A-Za-z0-9])([A-G](?:#|b)?(?:maj7|maj9|maj11|mMaj7|m7b5|ø7|dim7|aug|sus2|sus4|add9|maj|m7|m9|m11|m13|7|9|11|13|6|m|dim|°)?(?:\/[A-G](?:#|b)?)?)(?=$|[^A-Za-z0-9])/g;
    const found = [];
    let match;
    while ((match = regex.exec(text)) !== null) {
      const token = match[2];
      if (!found.includes(token)) found.push(token);
      if (found.length >= 48) break;
    }
    return found;
  }

  function renderChords(rawText, data) {
    const text = textFromData(data, rawText);
    const chords = findChordTokens(text);
    $('chordList').classList.remove('empty-state');
    $('chordCount').textContent = `${chords.length} CHORD${chords.length === 1 ? '' : 'S'}`;
    $('chordList').innerHTML = chords.length
      ? chords.map((chord, index) => `<div class="chord-chip"><strong>${escapeHtml(chord)}</strong><small>${String(index + 1).padStart(2, '0')}</small></div>`).join('')
      : `<span class="empty-state">Không tìm được ký hiệu hợp âm theo định dạng phổ biến. Hãy tải kết quả gốc để xem chi tiết.</span>`;
  }

  function findNoteEvents(data) {
    const candidates = [];
    const noteKeys = ['pitch', 'midi', 'note', 'notename', 'pitchname', 'frequency', 'freq'];
    function walk(value, depth = 0, parentKey = '') {
      if (depth > 8 || value == null) return;
      if (Array.isArray(value)) {
        if (value.length && value.length < 20000 && value[0] && typeof value[0] === 'object' && !Array.isArray(value[0])) {
          const looksLikeNotes = value.some((item) => item && typeof item === 'object' && Object.keys(item).some((key) => noteKeys.includes(key.toLowerCase())));
          if (looksLikeNotes) candidates.push(value);
        }
        value.slice(0, 20000).forEach((item) => walk(item, depth + 1, parentKey));
      } else if (typeof value === 'object') {
        Object.entries(value).forEach(([key, child]) => walk(child, depth + 1, key));
      }
    }
    walk(data);
    const source = candidates.sort((a, b) => b.length - a.length)[0] || [];
    return source.map((item) => {
      const entry = {};
      for (const [key, val] of Object.entries(item)) entry[key.toLowerCase()] = val;
      let pitch = entry.pitch ?? entry.midi ?? entry.note ?? entry.notename ?? entry.pitchname ?? entry.frequency ?? entry.freq;
      let midi = null;
      let note = '';
      if (typeof pitch === 'number' && pitch > 0 && pitch < 200) {
        midi = Math.round(pitch);
        note = `${noteNames[(midi % 12 + 12) % 12]}${Math.floor(midi / 12) - 1}`;
      } else if (typeof pitch === 'string') {
        note = pitch;
        const m = pitch.match(/^([A-G](?:#|b)?)(-?\d+)?$/i);
        if (m) {
          const pc = normalizePitchClass(m[1]);
          if (pc >= 0 && m[2] != null) midi = (Number(m[2]) + 1) * 12 + pc;
        }
      } else if (typeof pitch === 'number' && pitch > 200) {
        const hz = pitch;
        midi = Math.round(69 + 12 * Math.log2(hz / 440));
        note = `${noteNames[(midi % 12 + 12) % 12]}${Math.floor(midi / 12) - 1}`;
      }
      const start = entry.start ?? entry.onset ?? entry.time ?? entry.starttime ?? entry.timestamp ?? '';
      const duration = entry.duration ?? entry.length ?? entry.dur ?? '';
      const stringValue = entry.string ?? entry.stringnumber ?? entry.str ?? '';
      const fret = entry.fret ?? entry.fretted ?? '';
      return { note: note || String(pitch ?? ''), midi: midi ?? entry.midinote ?? '', string: stringValue, fret, start, duration };
    }).filter((item) => item.note && item.note !== 'undefined');
  }

  function renderNotes(data, rawText) {
    const notes = findNoteEvents(data);
    $('notesPanel').classList.remove('hidden');
    $('noteCount').textContent = `${notes.length} NOTES`;
    if (notes.length) {
      $('rawJson').classList.add('hidden');
      $('noteRows').innerHTML = notes.slice(0, 1000).map((note, index) => `<tr><td>${index + 1}</td><td>${escapeHtml(note.note)}</td><td>${escapeHtml(note.midi)}</td><td>${escapeHtml(note.string)}</td><td>${escapeHtml(note.fret)}</td><td>${escapeHtml(formatTime(note.start))}</td><td>${escapeHtml(note.duration === '' ? '' : `${note.duration}`)}</td></tr>`).join('');
    } else {
      $('noteRows').innerHTML = '';
      $('rawJson').textContent = textFromData(data, rawText) || 'Không có dữ liệu.';
      $('rawJson').classList.remove('hidden');
    }
  }

  function formatTime(value) {
    if (value === '' || value == null) return '';
    const number = Number(value);
    if (Number.isFinite(number)) return `${number.toFixed(2)}s`;
    return String(value);
  }

  function downloadCurrentResult() {
    if (!currentDownloadUrl) return;
    const anchor = document.createElement('a');
    anchor.href = currentDownloadUrl;
    anchor.download = currentDownloadName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  }

  async function copyCurrentResult() {
    if (!currentResult?.text) {
      setNotice('Kết quả dạng nhị phân. Hãy dùng nút tải file.', 'success');
      return;
    }
    try {
      await navigator.clipboard.writeText(currentResult.text);
      setNotice('Đã sao chép nội dung kết quả.', 'success');
    } catch {
      setNotice('Trình duyệt không cho phép truy cập clipboard. Hãy chọn và sao chép thủ công.', 'error');
    }
  }

  $('analyzeButton').addEventListener('click', startAnalysis);
})();
