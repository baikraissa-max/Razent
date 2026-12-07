export interface SafeJsonResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string;
}

export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch (err) {
    const msg =
      err instanceof Error && err.message
        ? `Gagal terhubung ke server API (${err.message}).`
        : 'Gagal terhubung ke server API. Periksa koneksi internet Anda.';
    return { ok: false, status: 0, data: null, error: msg };
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Gagal membaca respons server (HTTP ${res.status}).`,
    };
  }

  const trimmed = rawText.trim();
  const looksLikeJson =
    contentType.includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  let parsed: T | null = null;
  if (trimmed.length > 0 && looksLikeJson) {
    try {
      parsed = JSON.parse(trimmed) as T;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const jsonErr =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? String((parsed as { error?: string }).error)
        : '';

    let fallbackErr = jsonErr;
    if (!fallbackErr) {
      if (res.status === 404) {
        fallbackErr =
          'Endpoint API tidak ditemukan (404). Pastikan backend atau Vercel API route sudah aktif.';
      } else if (res.status === 413) {
        fallbackErr = 'Ukuran file terlalu besar untuk dikirim ke server (maksimal 4 MB).';
      } else if (res.status >= 500) {
        fallbackErr = `Terjadi gangguan pada server API (HTTP ${res.status}).`;
      } else {
        fallbackErr = `Server mengembalikan respons tidak valid (HTTP ${res.status}).`;
      }
    }

    return {
      ok: false,
      status: res.status,
      data: parsed,
      error: fallbackErr,
    };
  }

  if (res.status === 204) {
    return { ok: true, status: 204, data: null, error: '' };
  }

  if (!parsed) {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: 'Server tidak mengembalikan format JSON yang valid.',
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed,
    error: '',
  };
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mime, quality);
  });
}

export async function compressImageForUpload(
  file: File,
  options?: {
    maxDimension?: number;
    targetMaxBytes?: number;
    allowWebp?: boolean;
  }
): Promise<File> {
  const maxDimension = options?.maxDimension ?? 1400;
  const targetMaxBytes = options?.targetMaxBytes ?? 550 * 1024;
  const allowWebp = options?.allowWebp ?? false;

  const allowedOriginal = allowWebp
    ? ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)
    : ['image/jpeg', 'image/png'].includes(file.type);

  if (allowedOriginal && file.size <= targetMaxBytes) {
    return file;
  }

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('File gambar tidak dapat dibaca.'));
      image.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // Preserve crisp lossless PNG first if original was PNG (ideal for QRIS codes)
    if (file.type === 'image/png') {
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const pngBlob = await canvasToBlob(canvas, 'image/png');
      if (pngBlob && pngBlob.size <= targetMaxBytes) {
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
        return new File([pngBlob], `${baseName}.png`, { type: 'image/png' });
      }
    }

    // Fill white background before JPEG/WEBP export so transparent PNGs stay clean
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const outMime = allowWebp && file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const outExt = outMime === 'image/webp' ? 'webp' : 'jpg';
    const qualities = [0.9, 0.82, 0.74, 0.64];
    let bestBlob: Blob | null = null;

    for (const q of qualities) {
      const candidate = await canvasToBlob(canvas, outMime, q);
      if (!candidate) continue;
      bestBlob = candidate;
      if (candidate.size <= targetMaxBytes) {
        break;
      }
    }

    if (!bestBlob) return file;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([bestBlob], `${baseName}.${outExt}`, { type: outMime });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
