import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { cert, getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import multer from 'multer';

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
  apiKey: string;
  storageBucket?: string;
}

const moduleDir = (() => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.url) {
      return path.dirname(fileURLToPath(import.meta.url));
    }
  } catch {
    // Fallback to process.cwd() when compiled to CommonJS
  }
  return process.cwd();
})();

function loadFirebaseConfig(): FirebaseAppletConfig {
  let fileCfg: Partial<FirebaseAppletConfig> = {};
  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(moduleDir, '../firebase-applet-config.json'),
    path.resolve(moduleDir, 'firebase-applet-config.json'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      try {
        fileCfg = JSON.parse(fs.readFileSync(candidate, 'utf-8')) as Partial<FirebaseAppletConfig>;
        break;
      } catch {
        // continue checking next path
      }
    }
  }

  if (!fileCfg.projectId && typeof import.meta !== 'undefined' && import.meta.url) {
    try {
      const req = createRequire(import.meta.url);
      fileCfg = req('../firebase-applet-config.json') as Partial<FirebaseAppletConfig>;
    } catch {
      // Optional fallback when env vars provide Firebase config
    }
  }

  return {
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || fileCfg.projectId || '',
    firestoreDatabaseId:
      process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
      fileCfg.firestoreDatabaseId ||
      '(default)',
    apiKey: process.env.FIREBASE_API_KEY?.trim() || fileCfg.apiKey || '',
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET?.trim() || fileCfg.storageBucket || '',
  };
}

const firebaseConfig = loadFirebaseConfig();

const ORDER_SIGNING_SECRET =
  process.env.ORDER_SIGNING_SECRET && process.env.ORDER_SIGNING_SECRET.trim().length >= 16
    ? process.env.ORDER_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const IS_VERCEL = Boolean(process.env.VERCEL);
const UPLOADS_ROOT = IS_VERCEL
  ? path.resolve(os.tmpdir(), 'razent-uploads')
  : path.resolve(moduleDir, '../uploads');
const PROOFS_DIR = path.resolve(UPLOADS_ROOT, 'proofs');
const ASSETS_DIR = path.resolve(UPLOADS_ROOT, 'assets');

function ensureDirSafe(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true });
    return true;
  } catch {
    return false;
  }
}

function getFirebaseAdminApp() {
  if (getApps().length > 0) {
    return getApp();
  }
  const saRaw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (saRaw) {
    try {
      const parsed = JSON.parse(saRaw) as Record<string, string>;
      return initializeApp({
        credential: cert(parsed),
        projectId: firebaseConfig.projectId || parsed.project_id,
      });
    } catch (err) {
      console.error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err);
    }
  }
  if (firebaseConfig.projectId && !firebaseConfig.projectId.includes('remixed-project-id')) {
    return initializeApp({ projectId: firebaseConfig.projectId });
  }
  return initializeApp();
}

const ADMIN_EMAILS = new Set(['baikraissa@gmail.com']);
const ORDER_ID_REGEX = /^RZN-[0-9]{8}-[A-Z0-9]{4,8}$/;
const PRODUCT_ID_REGEX = /^[a-zA-Z0-9_-]{2,64}$/;
const FIRESTORE_DOC_ID_REGEX = /^[a-zA-Z0-9_-]{2,128}$/;
const BASE64_CHUNK_CHARS = 600_000;
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024; // 4 MB (fits within Vercel serverless 4.5 MB limit)

function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    return '62' + digits.slice(1);
  }
  if (digits.startsWith('8')) {
    return '62' + digits;
  }
  return digits;
}

function detectImageSignature(buffer: Buffer): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function decodeFirestoreValue(val: Record<string, unknown> | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val && val.arrayValue && typeof val.arrayValue === 'object') {
    const arrVal = val.arrayValue as { values?: Record<string, unknown>[] };
    return (arrVal.values || []).map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val && val.mapValue && typeof val.mapValue === 'object') {
    const mapVal = val.mapValue as { fields?: Record<string, Record<string, unknown>> };
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(mapVal.fields || {})) {
      result[k] = decodeFirestoreValue(v);
    }
    return result;
  }
  return undefined;
}

function encodeFirestoreValue(value: unknown): Record<string, unknown> {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { integerValue: String(value) }
      : { doubleValue: value };
  }
  if (Array.isArray(value)) {
    return { arrayValue: { values: value.map((v) => encodeFirestoreValue(v)) } };
  }
  if (typeof value === 'object') {
    const fields: Record<string, Record<string, unknown>> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(value) };
}

function buildFirestoreDocPath(collectionName: string, docId: string): string {
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  return `projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${dbId}/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
}

async function fetchFirestoreDocument(
  collectionName: string,
  docId: string,
  bearerToken?: string
): Promise<Record<string, unknown> | null> {
  if (!firebaseConfig.projectId || firebaseConfig.projectId.includes('remixed-project-id')) {
    return null;
  }
  const url = `https://firestore.googleapis.com/v1/${buildFirestoreDocPath(collectionName, docId)}`;
  const headers: Record<string, string> = {};
  if (firebaseConfig.apiKey) headers['x-goog-api-key'] = String(firebaseConfig.apiKey);
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

  const res = await fetch(url, { headers });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore REST fetch failed (${res.status})`);
  }
  const json = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  if (!json.fields) return null;
  const parsed: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(json.fields)) {
    parsed[key] = decodeFirestoreValue(value);
  }
  return parsed;
}

async function createFirestoreDocument(
  collectionName: string,
  docId: string,
  fieldsObj: Record<string, unknown>,
  bearerToken?: string
): Promise<void> {
  if (!firebaseConfig.projectId || firebaseConfig.projectId.includes('remixed-project-id')) {
    throw new Error('Firebase Project ID belum dikonfigurasi.');
  }
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${dbId}/documents/${encodeURIComponent(collectionName)}?documentId=${encodeURIComponent(
    docId
  )}`;

  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(fieldsObj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (firebaseConfig.apiKey) headers['x-goog-api-key'] = String(firebaseConfig.apiKey);
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST create failed (${res.status}): ${errText.slice(0, 240)}`);
  }
}

async function upsertFirestoreDocWithServerTime(
  collectionName: string,
  docId: string,
  fieldsObj: Record<string, unknown>,
  serverTimeFields: string[],
  bearerToken: string
): Promise<void> {
  if (!firebaseConfig.projectId || firebaseConfig.projectId.includes('remixed-project-id')) {
    throw new Error('Firebase Project ID belum dikonfigurasi.');
  }
  const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    firebaseConfig.projectId
  )}/databases/${dbId}/documents:commit`;

  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(fieldsObj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }

  const fieldTransforms = serverTimeFields.map((fieldPath) => ({
    fieldPath,
    setToServerValue: 'REQUEST_TIME',
  }));

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${bearerToken}`,
  };
  if (firebaseConfig.apiKey) headers['x-goog-api-key'] = String(firebaseConfig.apiKey);

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: buildFirestoreDocPath(collectionName, docId),
            fields,
          },
          updateTransforms: fieldTransforms,
        },
      ],
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST commit failed (${res.status}): ${errText.slice(0, 240)}`);
  }
}

function splitBase64Chunks(buffer: Buffer): string[] {
  const b64 = buffer.toString('base64');
  const chunks: string[] = [];
  for (let i = 0; i < b64.length; i += BASE64_CHUNK_CHARS) {
    chunks.push(b64.slice(i, i + BASE64_CHUNK_CHARS));
  }
  return chunks.length > 0 ? chunks : [''];
}

async function readChunkedImageFromFirestore(
  collectionName: string,
  baseDocId: string,
  expectedOrderId?: string
): Promise<{ buffer: Buffer; mimeType: string; fileName: string } | null> {
  if (!FIRESTORE_DOC_ID_REGEX.test(baseDocId)) return null;
  const mainDoc = await fetchFirestoreDocument(collectionName, baseDocId).catch(() => null);
  if (!mainDoc) return null;
  if (expectedOrderId && String(mainDoc.orderId || '') !== expectedOrderId) {
    return null;
  }

  const chunkCount = Math.max(1, Number(mainDoc.chunkCount || 1));
  const parts: string[] = [String(mainDoc.dataBase64 || '')];
  if (chunkCount > 1) {
    const extraPromises: Array<Promise<Record<string, unknown> | null>> = [];
    for (let idx = 1; idx < chunkCount; idx++) {
      extraPromises.push(fetchFirestoreDocument(collectionName, `${baseDocId}_c${idx}`).catch(() => null));
    }
    const extraDocs = await Promise.all(extraPromises);
    for (const extra of extraDocs) {
      if (!extra) return null;
      parts.push(String(extra.dataBase64 || ''));
    }
  }

  const buffer = Buffer.from(parts.join(''), 'base64');
  if (buffer.length === 0) return null;
  return {
    buffer,
    mimeType: String(mainDoc.mimeType || 'image/jpeg'),
    fileName: String(mainDoc.fileName || 'image.jpg'),
  };
}

interface AuthedAdminRequest extends Request {
  adminUser?: { uid: string; email: string; idToken: string };
}

async function requireAdminAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token otentikasi admin diperlukan.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Token otentikasi tidak valid.' });
    return;
  }
  try {
    const app = getFirebaseAdminApp();
    const decoded = await getAuth(app).verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Email akun harus terverifikasi.' });
      return;
    }
    const email = (decoded.email || '').toLowerCase();
    if (!ADMIN_EMAILS.has(email)) {
      const adminDoc = await fetchFirestoreDocument('admins', decoded.uid, token).catch(() => null);
      if (!adminDoc || adminDoc.role !== 'admin') {
        res.status(403).json({ error: 'Akun ini tidak memiliki akses administrator.' });
        return;
      }
    }
    (req as AuthedAdminRequest).adminUser = {
      uid: decoded.uid,
      email,
      idToken: token,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Sesi admin tidak valid atau kedaluwarsa.' });
  }
}

function isAllowedProofUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'firebasestorage.googleapis.com' ||
      parsed.hostname === 'storage.googleapis.com' ||
      parsed.hostname.endsWith('.firebasestorage.app')
    );
  } catch {
    return false;
  }
}

async function loadProofBuffer(
  proofUrl: string,
  proofPath: string
): Promise<{ buffer: Buffer; mimeType: 'image/jpeg' | 'image/png'; fileName: string } | null> {
  if (proofPath && proofPath.startsWith('firestore_proofs/')) {
    const [, orderId, docId] = proofPath.split('/');
    if (orderId && docId) {
      const stored = await readChunkedImageFromFirestore('uploaded_proofs', docId, orderId);
      if (stored) {
        const sig = detectImageSignature(stored.buffer);
        if (sig === 'image/jpeg' || sig === 'image/png') {
          return { buffer: stored.buffer, mimeType: sig, fileName: stored.fileName };
        }
      }
    }
  }
  if (proofUrl && proofUrl.startsWith('/api/proofs/file/')) {
    const parts = proofUrl.replace('/api/proofs/file/', '').split('/');
    const orderId = decodeURIComponent(parts[0] || '');
    const fileName = decodeURIComponent(parts[1] || '');
    const baseId = fileName.replace(/\.[^.]+$/, '');
    if (ORDER_ID_REGEX.test(orderId) && FIRESTORE_DOC_ID_REGEX.test(baseId)) {
      const stored = await readChunkedImageFromFirestore('uploaded_proofs', baseId, orderId);
      if (stored) {
        const sig = detectImageSignature(stored.buffer);
        if (sig === 'image/jpeg' || sig === 'image/png') {
          return { buffer: stored.buffer, mimeType: sig, fileName: stored.fileName };
        }
      }
    }
  }
  if (proofPath && proofPath.startsWith('server_vault/')) {
    const rel = proofPath.replace(/^server_vault\//, '');
    const resolved = path.resolve(PROOFS_DIR, rel);
    if (resolved.startsWith(PROOFS_DIR + path.sep) && fs.existsSync(resolved)) {
      const buf = fs.readFileSync(resolved);
      const sig = detectImageSignature(buf);
      if (sig === 'image/jpeg' || sig === 'image/png') {
        return { buffer: buf, mimeType: sig, fileName: path.basename(resolved) };
      }
    }
  }
  if (proofUrl && isAllowedProofUrl(proofUrl)) {
    const resp = await fetch(proofUrl);
    if (resp.ok) {
      const arr = await resp.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length > 0 && buf.length <= 5 * 1024 * 1024) {
        const sig = detectImageSignature(buf);
        if (sig === 'image/jpeg' || sig === 'image/png') {
          const ext = sig === 'image/png' ? 'png' : 'jpg';
          return { buffer: buf, mimeType: sig, fileName: `proof.${ext}` };
        }
      }
    }
  }
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

export function createApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const jsonParser = express.json({ limit: '1mb' });
  app.use((req, res, next) => {
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (ct.includes('multipart/form-data')) {
      next();
      return;
    }
    if (req.body !== undefined && req.readableEnded) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'RAZENT.ID API',
      runtime: IS_VERCEL ? 'vercel-serverless' : 'node-express',
      persistence: 'firestore',
      projectConfigured: Boolean(
        firebaseConfig.projectId && !firebaseConfig.projectId.includes('remixed-project-id')
      ),
    });
  });

  // 1. Server-side Price Calculation & Order Preparation
  app.post('/api/orders/prepare', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        items?: Array<{ productId?: unknown; quantity?: unknown }>;
        buyerName?: unknown;
        buyerEmail?: unknown;
        buyerPhone?: unknown;
        accountDetails?: unknown;
      };

      const buyerName = typeof body.buyerName === 'string' ? body.buyerName.trim() : '';
      const buyerEmail =
        typeof body.buyerEmail === 'string' ? body.buyerEmail.trim().toLowerCase() : '';
      const rawPhone = typeof body.buyerPhone === 'string' ? body.buyerPhone.trim() : '';
      const accountDetails =
        typeof body.accountDetails === 'string' ? body.accountDetails.trim() : '';
      const normalizedPhone = normalizePhone(rawPhone);

      if (buyerName.length < 2 || buyerName.length > 100) {
        res.status(400).json({ error: 'Nama pembeli harus antara 2 hingga 100 karakter.' });
        return;
      }
      if (buyerEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyerEmail) || buyerEmail.length > 160)) {
        res.status(400).json({ error: 'Format alamat email/Gmail tidak valid.' });
        return;
      }
      if (normalizedPhone.length < 9 || normalizedPhone.length > 16) {
        res.status(400).json({ error: 'Nomor WhatsApp tidak valid.' });
        return;
      }
      if (accountDetails.length < 1 || accountDetails.length > 500) {
        res.status(400).json({
          error: 'Detail akun / informasi pesanan wajib diisi (maks 500 karakter).',
        });
        return;
      }
      if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) {
        res.status(400).json({ error: 'Keranjang belanja minimal berisi 1 produk.' });
        return;
      }

      const validatedItems: Array<{
        productId: string;
        productName: string;
        categoryName: string;
        imageUrl: string;
        unitPrice: number;
        quantity: number;
        subtotal: number;
      }> = [];
      let totalAmount = 0;

      for (const rawItem of body.items) {
        const productId = typeof rawItem.productId === 'string' ? rawItem.productId.trim() : '';
        const quantity = Number(rawItem.quantity);
        if (!PRODUCT_ID_REGEX.test(productId)) {
          res.status(400).json({ error: 'ID produk tidak valid.' });
          return;
        }
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
          res.status(400).json({ error: 'Jumlah pembelian tidak valid.' });
          return;
        }

        const productDoc = await fetchFirestoreDocument('products', productId);
        if (!productDoc) {
          res.status(404).json({ error: 'Produk tidak ditemukan di database.' });
          return;
        }
        const isAvailable = Boolean(productDoc.isAvailable);
        const stock = Number(productDoc.stock ?? 0);
        const unitPrice = Number(productDoc.price ?? 0);
        const productName = String(productDoc.name ?? '');
        const categoryName = String(productDoc.categoryName ?? '');
        const imageUrl = String(productDoc.imageUrl ?? '');

        if (!isAvailable || stock < quantity) {
          res.status(409).json({
            error: `Stok "${productName}" tidak mencukupi (tersisa ${stock}).`,
          });
          return;
        }
        if (!Number.isFinite(unitPrice) || unitPrice < 1000) {
          res.status(400).json({ error: `Harga produk "${productName}" tidak valid.` });
          return;
        }

        const subtotal = Math.round(unitPrice * quantity);
        totalAmount += subtotal;
        validatedItems.push({
          productId,
          productName,
          categoryName,
          imageUrl,
          unitPrice,
          quantity,
          subtotal,
        });
      }

      const now = new Date();
      const yyyymmdd = now.toISOString().slice(0, 10).replace(/-/g, '');
      const randCode = crypto.randomBytes(3).toString('hex').toUpperCase();
      const orderId = `RZN-${yyyymmdd}-${randCode}`;
      const buyerPhoneLast4 = normalizedPhone.slice(-4);
      const trackingToken = crypto.randomBytes(16).toString('hex');
      const verifyHash = crypto
        .createHash('sha256')
        .update(`${orderId}:${buyerPhoneLast4}`)
        .digest('hex');

      const signaturePayload = JSON.stringify({
        orderId,
        totalAmount,
        items: validatedItems.map((i) => `${i.productId}:${i.quantity}:${i.unitPrice}`),
      });
      const serverSignature = crypto
        .createHmac('sha256', ORDER_SIGNING_SECRET)
        .update(signaturePayload)
        .digest('hex');

      res.json({
        orderId,
        buyerName,
        buyerEmail,
        buyerPhone: normalizedPhone,
        buyerPhoneLast4,
        accountDetails,
        items: validatedItems,
        totalAmount,
        trackingToken,
        verifyHash,
        serverSignature,
      });
    } catch (error) {
      console.error('Order prepare error:', error);
      res.status(500).json({ error: 'Gagal memvalidasi pesanan di server.' });
    }
  });

  // 2. Persistent Payment Proof Upload (Firestore + local mirror in non-Vercel)
  app.post('/api/proofs/upload', upload.single('file'), async (req, res) => {
    try {
      const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : '';
      if (!ORDER_ID_REGEX.test(orderId)) {
        res.status(400).json({ error: 'Format ID Transaksi tidak valid.' });
        return;
      }
      if (!req.file || !req.file.buffer) {
        res.status(400).json({ error: 'File bukti pembayaran tidak ditemukan.' });
        return;
      }
      const detectedMime = detectImageSignature(req.file.buffer);
      if (detectedMime !== 'image/jpeg' && detectedMime !== 'image/png') {
        res.status(400).json({ error: 'Format file harus JPG, JPEG, atau PNG yang valid.' });
        return;
      }

      // Ensure order exists in Firestore before accepting proof upload
      const trackingDoc = await fetchFirestoreDocument('order_tracking', orderId).catch(() => null);
      if (!trackingDoc) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan di database.' });
        return;
      }

      const ext = detectedMime === 'image/png' ? 'png' : 'jpg';
      const proofDocId = `proof_${Date.now()}_${crypto.randomBytes(8).toString('hex')}`;
      const fileName = `${proofDocId}.${ext}`;
      const chunks = splitBase64Chunks(req.file.buffer);
      const createdAtMs = Date.now();

      const authHeader = req.headers.authorization || '';
      const callerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

      await createFirestoreDocument(
        'uploaded_proofs',
        proofDocId,
        {
          proofDocId,
          orderId,
          fileName,
          mimeType: detectedMime,
          fileSize: req.file.buffer.length,
          dataBase64: chunks[0],
          chunkCount: chunks.length,
          createdAtMs,
        },
        callerToken
      );

      for (let i = 1; i < chunks.length; i++) {
        await createFirestoreDocument(
          'uploaded_proofs',
          `${proofDocId}_c${i}`,
          {
            proofDocId: `${proofDocId}_c${i}`,
            orderId,
            fileName,
            mimeType: detectedMime,
            fileSize: req.file.buffer.length,
            dataBase64: chunks[i],
            chunkCount: chunks.length,
            createdAtMs,
          },
          callerToken
        );
      }

      if (!IS_VERCEL && ensureDirSafe(path.resolve(PROOFS_DIR, orderId))) {
        try {
          const targetPath = path.resolve(PROOFS_DIR, orderId, fileName);
          if (targetPath.startsWith(PROOFS_DIR + path.sep)) {
            fs.writeFileSync(targetPath, req.file.buffer);
          }
        } catch {
          // Non-fatal; Firestore copy is authoritative
        }
      }

      const url = `/api/proofs/file/${encodeURIComponent(orderId)}/${encodeURIComponent(fileName)}`;
      res.json({
        url,
        storagePath: `firestore_proofs/${orderId}/${proofDocId}`,
        mimeType: detectedMime,
        fileSize: req.file.buffer.length,
        fileName,
        storageProvider: 'server_vault',
      });
    } catch (error) {
      console.error('Proof upload error:', error);
      res.status(500).json({ error: 'Gagal menyimpan file bukti pembayaran secara persisten.' });
    }
  });

  app.get('/api/proofs/file/:orderId/:fileName', async (req, res) => {
    try {
      const orderId = path.basename(req.params.orderId || '');
      const fileName = path.basename(req.params.fileName || '');
      if (!ORDER_ID_REGEX.test(orderId) || !/^[a-zA-Z0-9._-]+\.(jpg|png)$/.test(fileName)) {
        res.status(400).json({ error: 'Permintaan file bukti pembayaran tidak valid.' });
        return;
      }

      const baseDocId = fileName.replace(/\.[^.]+$/, '');
      const stored = await readChunkedImageFromFirestore('uploaded_proofs', baseDocId, orderId);
      if (stored) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Type', stored.mimeType);
        res.send(stored.buffer);
        return;
      }

      const targetPath = path.resolve(PROOFS_DIR, orderId, fileName);
      if (targetPath.startsWith(PROOFS_DIR + path.sep) && fs.existsSync(targetPath)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Type', fileName.endsWith('.png') ? 'image/png' : 'image/jpeg');
        res.sendFile(targetPath);
        return;
      }

      res.status(404).json({ error: 'File bukti pembayaran tidak ditemukan.' });
    } catch (error) {
      console.error('Proof fetch error:', error);
      res.status(500).json({ error: 'Gagal memuat file bukti pembayaran.' });
    }
  });

  // 3. Persistent Admin Asset Upload (QRIS & Product Images stored in Firestore)
  app.post('/api/admin/upload-asset', requireAdminAuth, upload.single('file'), async (req, res) => {
    try {
      const adminUser = (req as AuthedAdminRequest).adminUser;
      if (!adminUser) {
        res.status(401).json({ error: 'Sesi admin tidak valid.' });
        return;
      }
      if (!req.file || !req.file.buffer) {
        res.status(400).json({ error: 'File gambar tidak ditemukan.' });
        return;
      }
      const detectedMime = detectImageSignature(req.file.buffer);
      if (!detectedMime) {
        res.status(400).json({ error: 'Format gambar harus JPG, PNG, atau WEBP yang valid.' });
        return;
      }
      const ext =
        detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
      const assetId = `asset_${Date.now()}_${crypto.randomBytes(6).toString('hex')}`;
      const fileName = `${assetId}.${ext}`;
      const chunks = splitBase64Chunks(req.file.buffer);
      const createdAtMs = Date.now();

      await createFirestoreDocument(
        'uploaded_assets',
        assetId,
        {
          assetId,
          fileName,
          mimeType: detectedMime,
          fileSize: req.file.buffer.length,
          dataBase64: chunks[0],
          chunkCount: chunks.length,
          uploadedBy: adminUser.email,
          createdAtMs,
        },
        adminUser.idToken
      );

      for (let i = 1; i < chunks.length; i++) {
        await createFirestoreDocument(
          'uploaded_assets',
          `${assetId}_c${i}`,
          {
            assetId: `${assetId}_c${i}`,
            fileName,
            mimeType: detectedMime,
            fileSize: req.file.buffer.length,
            dataBase64: chunks[i],
            chunkCount: chunks.length,
            uploadedBy: adminUser.email,
            createdAtMs,
          },
          adminUser.idToken
        );
      }

      if (!IS_VERCEL && ensureDirSafe(ASSETS_DIR)) {
        try {
          const targetPath = path.resolve(ASSETS_DIR, fileName);
          if (targetPath.startsWith(ASSETS_DIR + path.sep)) {
            fs.writeFileSync(targetPath, req.file.buffer);
          }
        } catch {
          // Non-fatal; Firestore is authoritative
        }
      }

      res.json({
        url: `/api/assets/file/${encodeURIComponent(fileName)}`,
        assetId,
        fileName,
        mimeType: detectedMime,
        fileSize: req.file.buffer.length,
        persistence: 'firestore',
      });
    } catch (error) {
      console.error('Admin upload-asset error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? `Gagal menyimpan aset gambar ke database: ${error.message}`
            : 'Gagal menyimpan aset gambar secara persisten.',
      });
    }
  });

  app.get('/api/assets/file/:fileName', async (req, res) => {
    try {
      const fileName = path.basename(req.params.fileName || '');
      if (!/^[a-zA-Z0-9._-]+\.(jpg|png|webp)$/.test(fileName)) {
        res.status(400).json({ error: 'Nama file aset tidak valid.' });
        return;
      }

      const assetId = fileName.replace(/\.[^.]+$/, '');
      const stored = await readChunkedImageFromFirestore('uploaded_assets', assetId);
      if (stored) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.setHeader('Content-Type', stored.mimeType);
        res.send(stored.buffer);
        return;
      }

      const targetPath = path.resolve(ASSETS_DIR, fileName);
      if (targetPath.startsWith(ASSETS_DIR + path.sep) && fs.existsSync(targetPath)) {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        const contentType = fileName.endsWith('.png')
          ? 'image/png'
          : fileName.endsWith('.webp')
          ? 'image/webp'
          : 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.sendFile(targetPath);
        return;
      }

      res.status(404).json({ error: 'File aset gambar tidak ditemukan.' });
    } catch (error) {
      console.error('Asset fetch error:', error);
      res.status(500).json({ error: 'Gagal memuat file aset gambar.' });
    }
  });

  // 3b. Public & Admin QRIS / Storefront Settings Endpoints
  app.get('/api/settings/qris', async (_req, res) => {
    try {
      const docData = await fetchFirestoreDocument('admin_settings', 'public');
      if (!docData) {
        res.json({
          configured: false,
          qrisEnabled: true,
          qrisImageUrl: '',
          qrisMerchantName: 'RAZENT.ID Official',
          qrisInstructions: '',
          storeName: 'RAZENT.ID',
        });
        return;
      }
      res.json({
        configured: true,
        qrisEnabled: Boolean(docData.qrisEnabled ?? true),
        qrisImageUrl: String(docData.qrisImageUrl || ''),
        qrisMerchantName: String(docData.qrisMerchantName || 'RAZENT.ID Official'),
        qrisInstructions: String(docData.qrisInstructions || ''),
        storeName: String(docData.storeName || 'RAZENT.ID'),
        supportWhatsapp: String(docData.supportWhatsapp || ''),
        supportEmail: String(docData.supportEmail || ''),
        supportHours: String(docData.supportHours || ''),
      });
    } catch (error) {
      console.error('GET /api/settings/qris error:', error);
      res.status(500).json({ error: 'Gagal memuat pengaturan QRIS dari database.' });
    }
  });

  const handleSaveQrisSettings = async (req: Request, res: Response) => {
    try {
      const adminUser = (req as AuthedAdminRequest).adminUser;
      if (!adminUser) {
        res.status(401).json({ error: 'Sesi admin tidak valid.' });
        return;
      }

      const body = (req.body || {}) as {
        publicSettings?: Record<string, unknown>;
        privateSettings?: Record<string, unknown>;
      };
      const pub = body.publicSettings || (req.body as Record<string, unknown>) || {};

      const storeName = String(pub.storeName || 'RAZENT.ID').trim().slice(0, 64) || 'RAZENT.ID';
      const tagline = String(pub.tagline || '').trim().slice(0, 160);
      const logoUrl = String(pub.logoUrl || '').trim().slice(0, 1000);
      const rawLogoSize = String(pub.logoSize || 'md').trim();
      const logoSize = rawLogoSize === 'sm' || rawLogoSize === 'lg' ? rawLogoSize : 'md';
      const showLogo = pub.showLogo !== false;
      const heroTitle = String(pub.heroTitle || '').trim().slice(0, 140);
      const heroSubtitle = String(pub.heroSubtitle || '').trim().slice(0, 300);
      const heroImageUrl = String(pub.heroImageUrl || '').trim().slice(0, 1000);
      const rawSlides = Array.isArray(pub.heroSlides) ? pub.heroSlides : [];
      const heroSlides = rawSlides
        .slice(0, 6)
        .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
        .map((s, idx) => ({
          id: String(s.id || `slide-${idx + 1}`).trim().slice(0, 40),
          imageUrl: String(s.imageUrl || '').trim().slice(0, 1000),
          topRibbon: String(s.topRibbon || '').trim().slice(0, 80),
          title: String(s.title || '').trim().slice(0, 60),
          subtitle: String(s.subtitle || '').trim().slice(0, 140),
          bottomRibbon: String(s.bottomRibbon || '').trim().slice(0, 80),
        }));
      const announcementText = String(pub.announcementText || '').trim().slice(0, 200);
      const supportWhatsapp = String(pub.supportWhatsapp || '').trim().slice(0, 30);
      const supportEmail = String(pub.supportEmail || '').trim().slice(0, 120);
      const supportHours = String(pub.supportHours || '').trim().slice(0, 80);
      const qrisEnabled = Boolean(pub.qrisEnabled ?? true);
      const qrisImageUrl = String(pub.qrisImageUrl || '').trim().slice(0, 1000);
      const qrisMerchantName = String(pub.qrisMerchantName || 'RAZENT.ID Official')
        .trim()
        .slice(0, 120);
      const qrisInstructions = String(pub.qrisInstructions || '').trim().slice(0, 1000);

      if (storeName.length < 2) {
        res.status(400).json({ error: 'Nama toko minimal 2 karakter.' });
        return;
      }

      await upsertFirestoreDocWithServerTime(
        'admin_settings',
        'public',
        {
          storeName,
          tagline,
          logoUrl,
          logoSize,
          showLogo,
          heroTitle,
          heroSubtitle,
          heroImageUrl,
          heroSlides,
          announcementText,
          supportWhatsapp,
          supportEmail,
          supportHours,
          qrisEnabled,
          qrisImageUrl,
          qrisMerchantName,
          qrisInstructions,
        },
        ['updatedAt'],
        adminUser.idToken
      );

      if (body.privateSettings && typeof body.privateSettings === 'object') {
        const priv = body.privateSettings;
        await upsertFirestoreDocWithServerTime(
          'admin_settings',
          'private',
          {
            adminNotifyWhatsapp: String(priv.adminNotifyWhatsapp || '').trim().slice(0, 30),
            autoNotifyOnProof: Boolean(priv.autoNotifyOnProof ?? true),
            whatsappTemplate: String(priv.whatsappTemplate || '').trim().slice(0, 1000),
          },
          ['updatedAt'],
          adminUser.idToken
        );
      }

      res.json({ ok: true, qrisImageUrl, qrisEnabled });
    } catch (error) {
      console.error('Save QRIS settings error:', error);
      res.status(500).json({
        error:
          error instanceof Error
            ? `Gagal menyimpan pengaturan QRIS: ${error.message}`
            : 'Gagal menyimpan pengaturan QRIS.',
      });
    }
  };

  app.post('/api/admin/qris-settings', requireAdminAuth, handleSaveQrisSettings);
  app.put('/api/admin/qris-settings', requireAdminAuth, handleSaveQrisSettings);

  // 4. WhatsApp Business Cloud API Notification (on Buyer Proof Upload)
  app.post('/api/notifications/whatsapp-proof', async (req, res) => {
    try {
      const body = (req.body || {}) as {
        orderId?: string;
        buyerName?: string;
        buyerPhone?: string;
        productSummary?: string;
        totalAmount?: number;
        orderTime?: string;
        proofUrl?: string;
        proofPath?: string;
        adminPhoneOverride?: string;
        messageTemplate?: string;
      };

      const orderId = String(body.orderId || '').trim();
      if (!ORDER_ID_REGEX.test(orderId)) {
        res.status(400).json({ status: 'FAILED', error: 'ID Transaksi tidak valid.' });
        return;
      }

      const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
      const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
      const envAdminPhone = process.env.WHATSAPP_ADMIN_PHONE?.trim() || '';
      const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';
      const targetPhone = normalizePhone(body.adminPhoneOverride || envAdminPhone);

      const defaultMsg = [
        'RAZENT.ID — PESANAN BARU',
        '',
        `ID Transaksi: ${orderId}`,
        `Nama Buyer: ${String(body.buyerName || '-')}`,
        `Nomor WhatsApp: ${String(body.buyerPhone || '-')}`,
        `Produk: ${String(body.productSummary || '-')}`,
        `Total: ${formatRupiah(Number(body.totalAmount || 0))}`,
        'Metode: QRIS Manual',
        'Status: MENUNGGU VERIFIKASI',
        `Waktu: ${String(body.orderTime || new Date().toLocaleString('id-ID'))}`,
      ].join('\n');

      const rawTemplate = typeof body.messageTemplate === 'string' ? body.messageTemplate.trim() : '';
      const messageText = rawTemplate
        ? rawTemplate
            .replace(/\{orderId\}/g, orderId)
            .replace(/\{buyerName\}/g, String(body.buyerName || '-'))
            .replace(/\{buyerPhone\}/g, String(body.buyerPhone || '-'))
            .replace(/\{productSummary\}/g, String(body.productSummary || '-'))
            .replace(/\{totalAmount\}/g, formatRupiah(Number(body.totalAmount || 0)))
            .replace(/\{orderTime\}/g, String(body.orderTime || new Date().toLocaleString('id-ID')))
            .slice(0, 1200)
        : defaultMsg;

      if (!accessToken || !phoneNumberId || !targetPhone) {
        res.json({
          configured: false,
          status: 'NOT_CONFIGURED',
          error:
            'WhatsApp Business Cloud API belum dikonfigurasi pada environment variables server (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ADMIN_PHONE). Transaksi tetap tersimpan di Dashboard Admin.',
          manualWhatsappText: messageText,
        });
        return;
      }

      let mediaId: string | null = null;
      const proofData = await loadProofBuffer(String(body.proofUrl || ''), String(body.proofPath || ''));
      if (proofData) {
        const form = new FormData();
        form.append('messaging_product', 'whatsapp');
        form.append(
          'file',
          new Blob([new Uint8Array(proofData.buffer)], { type: proofData.mimeType }),
          proofData.fileName
        );
        form.append('type', proofData.mimeType);

        const mediaRes = await fetch(
          `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/media`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
            },
            body: form,
          }
        );
        if (mediaRes.ok) {
          const mediaJson = (await mediaRes.json()) as { id?: string };
          if (mediaJson.id) {
            mediaId = mediaJson.id;
          }
        }
      }

      const payload = mediaId
        ? {
            messaging_product: 'whatsapp',
            to: targetPhone,
            type: 'image',
            image: {
              id: mediaId,
              caption: messageText,
            },
          }
        : {
            messaging_product: 'whatsapp',
            to: targetPhone,
            type: 'text',
            text: {
              preview_url: false,
              body: messageText,
            },
          };

      const msgRes = await fetch(
        `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      if (!msgRes.ok) {
        const errBody = await msgRes.text();
        res.status(502).json({
          configured: true,
          status: 'FAILED',
          error: `Meta WhatsApp API error (${msgRes.status}): ${errBody.slice(0, 240)}`,
          manualWhatsappText: messageText,
        });
        return;
      }

      const msgData = (await msgRes.json()) as { messages?: Array<{ id?: string }> };
      res.json({
        configured: true,
        status: 'SENT',
        messageId: msgData.messages?.[0]?.id || '',
        mediaAttached: Boolean(mediaId),
      });
    } catch (error) {
      console.error('WhatsApp notification error:', error);
      res.status(500).json({
        configured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
        status: 'FAILED',
        error: 'Terjadi kesalahan saat mengirim notifikasi WhatsApp.',
      });
    }
  });

  // 5. Server-Side Admin Verification & WhatsApp Config Status
  app.get('/api/admin/verify', requireAdminAuth, (req, res) => {
    const adminUser = (req as AuthedAdminRequest).adminUser;
    res.json({
      isAdmin: true,
      uid: adminUser?.uid || '',
      email: adminUser?.email || '',
    });
  });

  app.get('/api/admin/whatsapp-status', requireAdminAuth, (_req, res) => {
    const tokenSet = Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim());
    const phoneIdSet = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
    const adminPhone = process.env.WHATSAPP_ADMIN_PHONE?.trim() || '';
    const maskedPhone =
      adminPhone.length >= 6
        ? adminPhone.slice(0, 4) + '••••' + adminPhone.slice(-3)
        : adminPhone
        ? '••••'
        : '';
    res.json({
      configured: tokenSet && phoneIdSet && Boolean(adminPhone),
      tokenSet,
      phoneIdSet,
      adminPhoneSet: Boolean(adminPhone),
      adminPhoneMasked: maskedPhone,
      apiVersion: process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0',
    });
  });

  // 6. Admin Send Status Update via WhatsApp Cloud API
  app.post('/api/admin/notify-buyer-status', requireAdminAuth, async (req, res) => {
    try {
      const { orderId, buyerPhone, status, productSummary, totalAmount } = (req.body || {}) as {
        orderId?: string;
        buyerPhone?: string;
        status?: string;
        productSummary?: string;
        totalAmount?: number;
      };
      const targetPhone = normalizePhone(String(buyerPhone || ''));
      const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
      const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
      const apiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';

      const textBody = [
        'RAZENT.ID — UPDATE PESANAN',
        '',
        `ID Transaksi: ${orderId || '-'}`,
        `Produk: ${productSummary || '-'}`,
        `Total: ${formatRupiah(Number(totalAmount || 0))}`,
        `Status Terbaru: ${status || '-'}`,
        '',
        'Cek detail pesanan Anda di halaman Lacak Pesanan RAZENT.ID.',
      ].join('\n');

      if (!accessToken || !phoneNumberId) {
        res.json({
          configured: false,
          status: 'NOT_CONFIGURED',
          manualWhatsappUrl: `https://wa.me/${targetPhone}?text=${encodeURIComponent(textBody)}`,
          error: 'WhatsApp Business Cloud API belum dikonfigurasi di server.',
        });
        return;
      }

      const msgRes = await fetch(
        `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            messaging_product: 'whatsapp',
            to: targetPhone,
            type: 'text',
            text: { body: textBody },
          }),
        }
      );

      if (!msgRes.ok) {
        const errText = await msgRes.text();
        res.status(502).json({
          configured: true,
          status: 'FAILED',
          manualWhatsappUrl: `https://wa.me/${targetPhone}?text=${encodeURIComponent(textBody)}`,
          error: `Meta WhatsApp API error (${msgRes.status}): ${errText.slice(0, 200)}`,
        });
        return;
      }

      res.json({
        configured: true,
        status: 'SENT',
      });
    } catch {
      res.status(500).json({ status: 'FAILED', error: 'Gagal mengirim notifikasi status.' });
    }
  });

  // 7. Verified PII-free Order Tracking Lookup
  app.post('/api/orders/track', async (req, res) => {
    try {
      const orderId =
        typeof req.body?.orderId === 'string' ? req.body.orderId.trim().toUpperCase() : '';
      const phoneLast4 =
        typeof req.body?.phoneLast4 === 'string' ? req.body.phoneLast4.replace(/\D/g, '') : '';

      if (!ORDER_ID_REGEX.test(orderId)) {
        res.status(400).json({
          error: 'Format ID Transaksi tidak valid (contoh: RZN-20261207-A1B2C3).',
        });
        return;
      }
      if (phoneLast4.length !== 4) {
        res.status(400).json({
          error: 'Masukkan 4 digit terakhir nomor WhatsApp pembeli untuk verifikasi.',
        });
        return;
      }

      const trackingDoc = await fetchFirestoreDocument('order_tracking', orderId);
      if (!trackingDoc) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }

      const expectedHash = String(trackingDoc.verifyHash || '');
      const candidateHash = crypto
        .createHash('sha256')
        .update(`${orderId}:${phoneLast4}`)
        .digest('hex');

      const a = Buffer.from(expectedHash, 'utf8');
      const b = Buffer.from(candidateHash, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({
          error: 'Verifikasi gagal. Pastikan ID Transaksi dan 4 digit akhir WhatsApp sesuai.',
        });
        return;
      }

      res.json({
        orderId: trackingDoc.orderId,
        itemsSummary: trackingDoc.itemsSummary,
        totalAmount: trackingDoc.totalAmount,
        status: trackingDoc.status,
        paymentStatus: trackingDoc.paymentStatus,
        createdAt: trackingDoc.createdAt,
        updatedAt: trackingDoc.updatedAt,
      });
    } catch (error) {
      console.error('Order track error:', error);
      res.status(500).json({ error: 'Gagal melacak pesanan.' });
    }
  });

  // 8. Verify Completed Order Ownership for Authentic Buyer Review
  app.post('/api/reviews/verify', async (req, res) => {
    try {
      const orderId =
        typeof req.body?.orderId === 'string' ? req.body.orderId.trim().toUpperCase() : '';
      const phoneLast4 =
        typeof req.body?.phoneLast4 === 'string' ? req.body.phoneLast4.replace(/\D/g, '') : '';

      if (!ORDER_ID_REGEX.test(orderId)) {
        res.status(400).json({ error: 'Format ID Transaksi tidak valid.' });
        return;
      }
      if (phoneLast4.length !== 4) {
        res.status(400).json({ error: 'Masukkan 4 digit terakhir nomor WhatsApp pembeli.' });
        return;
      }

      const trackingDoc = await fetchFirestoreDocument('order_tracking', orderId);
      if (!trackingDoc) {
        res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
        return;
      }

      const expectedHash = String(trackingDoc.verifyHash || '');
      const candidateHash = crypto
        .createHash('sha256')
        .update(`${orderId}:${phoneLast4}`)
        .digest('hex');

      const a = Buffer.from(expectedHash, 'utf8');
      const b = Buffer.from(candidateHash, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({
          error: 'Verifikasi gagal. Pastikan ID Transaksi dan 4 digit WhatsApp sesuai.',
        });
        return;
      }

      if (trackingDoc.status !== 'COMPLETED' && trackingDoc.status !== 'DELIVERED') {
        res.status(409).json({
          error: 'Ulasan hanya dapat dikirim untuk pesanan yang sudah Terkirim atau Selesai.',
        });
        return;
      }

      const existingReview = await fetchFirestoreDocument('reviews', orderId).catch(() => null);
      if (existingReview) {
        res.status(409).json({ error: 'Pesanan ini sudah pernah memberikan ulasan.' });
        return;
      }

      res.json({
        verified: true,
        orderId: String(trackingDoc.orderId),
        itemsSummary: String(trackingDoc.itemsSummary || ''),
      });
    } catch (error) {
      console.error('Review verify error:', error);
      res.status(500).json({ error: 'Gagal memverifikasi pesanan untuk ulasan.' });
    }
  });

  // 9. Guaranteed JSON 404 for unknown /api/* routes (never return HTML!)
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });
  app.all('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API tidak ditemukan.' });
  });

  // 10. Guaranteed JSON error handler for Multer / malformed JSON / unexpected API errors
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Ukuran file maksimal 4 MB.' });
        return;
      }
      res.status(400).json({ error: `Kesalahan upload file: ${err.message}` });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Payload JSON tidak valid.' });
      return;
    }
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Terjadi kesalahan internal pada server API.' });
  });

  return app;
}
