import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ImagePlus,
  MessageCircle,
  PackageCheck,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { collection, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import type {
  LocalOrderSession,
  OrderStatus,
  PaymentStatus,
  PublicSettings,
  WhatsAppDeliveryStatus,
} from '../types';
import { auth, db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { compressImageForUpload, safeFetchJson } from '../lib/http';
import {
  formatDateTime,
  formatIDR,
  getOrderStatusLabel,
  getOrderStatusTone,
  getPaymentStatusLabel,
} from '../lib/format';

const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png']);

export function PaymentPage({
  session,
  settings,
  onRequestConfirm,
  onOrderUpdated,
  onNotify,
  onGoToTracking,
}: {
  session: LocalOrderSession | null;
  settings: PublicSettings;
  onRequestConfirm: (opts: {
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  }) => void;
  onOrderUpdated: (updated: LocalOrderSession) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
  onGoToTracking: (orderId: string, last4: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [fileError, setFileError] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string>('');
  const [whatsappResult, setWhatsappResult] = useState<{
    status: WhatsAppDeliveryStatus;
    message: string;
    manualText?: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!session) {
    return (
      <div className="razent-card rounded-3xl p-10 text-center max-w-xl mx-auto space-y-4">
        <QrCode className="w-10 h-10 text-[#A1A1AA] mx-auto" />
        <h1 className="text-xl font-semibold text-white">Tidak Ada Pesanan Aktif</h1>
        <p className="text-sm text-[#A1A1AA]">
          Silakan buat pesanan melalui halaman Checkout atau pilih pesanan dari Riwayat Transaksi.
        </p>
      </div>
    );
  }

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      onNotify('error', 'Gagal menyalin teks');
    }
  };

  const handleFilePick = (file: File | null) => {
    setFileError('');
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFileError('Format file tidak didukung. Hanya gambar JPG, JPEG, atau PNG yang diterima.');
      return;
    }
    if (file.size <= 0 || file.size > MAX_PROOF_BYTES) {
      setFileError('Ukuran gambar maksimal 5 MB.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    setFileError('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const executeUploadProof = async () => {
    if (!selectedFile) return;
    setUploading(true);
    try {
      const uploadFile = await compressImageForUpload(selectedFile, {
        maxDimension: 1600,
        targetMaxBytes: 550 * 1024,
        allowWebp: false,
      });
      if (uploadFile.size > 4 * 1024 * 1024) {
        throw new Error('Ukuran bukti transfer setelah kompresi melebihi batas 4 MB.');
      }

      let proofUrl = '';
      let proofPath = '';
      let storageProvider: 'firebase_storage' | 'server_vault' = 'firebase_storage';
      const safeExt = uploadFile.type === 'image/png' ? 'png' : 'jpg';
      const cleanName = `proof-${Date.now()}.${safeExt}`;

      try {
        const storageRef = ref(storage, `payment_proofs/${session.orderId}/${cleanName}`);
        await Promise.race([
          uploadBytes(storageRef, uploadFile, { contentType: uploadFile.type }),
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('Firebase Storage timeout')), 6000)
          ),
        ]);
        proofUrl = await getDownloadURL(storageRef);
        proofPath = `payment_proofs/${session.orderId}/${cleanName}`;
        storageProvider = 'firebase_storage';
      } catch {
        const formData = new FormData();
        formData.append('orderId', session.orderId);
        formData.append('file', uploadFile);
        const headers: Record<string, string> = {};
        if (auth.currentUser) {
          try {
            const idToken = await auth.currentUser.getIdToken();
            headers.Authorization = `Bearer ${idToken}`;
          } catch {
            // Optional for guest checkout
          }
        }
        const uploadRes = await safeFetchJson<{
          url?: string;
          storagePath?: string;
          error?: string;
        }>('/api/proofs/upload', {
          method: 'POST',
          headers,
          body: formData,
        });
        if (!uploadRes.ok || !uploadRes.data?.url) {
          throw new Error(
            uploadRes.error || uploadRes.data?.error || 'Gagal mengunggah bukti pembayaran.'
          );
        }
        proofUrl = uploadRes.data.url;
        proofPath = uploadRes.data.storagePath || '';
        storageProvider = 'server_vault';
      }

      const productSummary = session.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ');

      let waStatus: WhatsAppDeliveryStatus = 'NOT_CONFIGURED';
      let waError = '';
      let manualText = '';

      try {
        const waRes = await safeFetchJson<{
          status?: WhatsAppDeliveryStatus;
          error?: string;
          manualWhatsappText?: string;
        }>('/api/notifications/whatsapp-proof', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId: session.orderId,
            buyerName: session.buyerName,
            buyerPhone: `••••${session.buyerPhoneLast4}`,
            productSummary,
            totalAmount: session.totalAmount,
            orderTime: new Date().toLocaleString('id-ID'),
            proofUrl,
            proofPath,
          }),
        });
        if (waRes.data) {
          waStatus = waRes.data.status || (waRes.ok ? 'NOT_CONFIGURED' : 'FAILED');
          waError = waRes.data.error || waRes.error || '';
          manualText = waRes.data.manualWhatsappText || '';
        } else {
          waStatus = 'FAILED';
          waError = waRes.error || 'Gagal menghubungi endpoint notifikasi WhatsApp server.';
        }
      } catch {
        waStatus = 'FAILED';
        waError = 'Gagal menghubungi endpoint notifikasi WhatsApp server.';
      }

      const batch = writeBatch(db);
      const orderRef = doc(db, 'orders', session.orderId);
      const trackingRef = doc(db, 'order_tracking', session.orderId);
      const proofRef = doc(collection(db, 'payment_proofs'));
      const notifRef = doc(collection(db, 'notifications'));

      batch.update(orderRef, {
        status: 'WAITING_VERIFICATION',
        paymentStatus: 'PENDING_VERIFICATION',
        proofUrl,
        proofPath,
        proofUploadedAt: serverTimestamp(),
        whatsappStatus: waStatus,
        whatsappError: waError.slice(0, 500),
        updatedAt: serverTimestamp(),
      });

      batch.update(trackingRef, {
        status: 'WAITING_VERIFICATION',
        paymentStatus: 'PENDING_VERIFICATION',
        updatedAt: serverTimestamp(),
      });

      batch.set(proofRef, {
        orderId: session.orderId,
        fileName: selectedFile.name.slice(0, 200),
        mimeType: selectedFile.type,
        fileSize: selectedFile.size,
        storageProvider,
        imageUrl: proofUrl,
        storagePath: proofPath.slice(0, 300),
        reviewStatus: 'PENDING_REVIEW',
        reviewedBy: '',
        uploadedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(notifRef, {
        orderId: session.orderId,
        type: 'NEW_PAYMENT_PROOF',
        title: `Bukti Pembayaran Baru · ${session.orderId}`,
        message: `${session.buyerName} mengunggah bukti QRIS sebesar ${formatIDR(session.totalAmount)}.`,
        isRead: false,
        whatsappDeliveryStatus: waStatus,
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orders/${session.orderId}`);
      }

      const updatedSession: LocalOrderSession = {
        ...session,
        status: 'WAITING_VERIFICATION',
        paymentStatus: 'PENDING_VERIFICATION',
        proofUrl,
      };
      onOrderUpdated(updatedSession);
      clearSelectedFile();

      setWhatsappResult({
        status: waStatus,
        message:
          waStatus === 'SENT'
            ? 'Notifikasi otomatis beserta foto bukti transfer telah terkirim ke WhatsApp Admin.'
            : waError ||
              'WhatsApp Business Cloud API belum dikonfigurasi. Pesanan dan bukti pembayaran tetap tersimpan aman di Dashboard Admin.',
        manualText,
      });

      onNotify(
        'success',
        'Bukti Pembayaran Terkirim',
        'Status pesanan diperbarui menjadi Menunggu Verifikasi Admin.'
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Gagal mengirim bukti pembayaran.';
      onNotify('error', 'Upload Gagal', msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmitProof = () => {
    if (!selectedFile) {
      setFileError('Pilih gambar bukti transfer (JPG/PNG) terlebih dahulu.');
      return;
    }
    onRequestConfirm({
      title: 'Kirim Bukti Pembayaran?',
      description:
        'Pastikan foto bukti transfer terlihat jelas dengan nominal dan waktu transaksi. Bukti akan diverifikasi manual oleh Admin sebelum pesanan diproses.',
      confirmLabel: 'Ya, Kirim Bukti',
      onConfirm: executeUploadProof,
    });
  };

  const cleanSupportWa = settings.supportWhatsapp.replace(/\D/g, '');
  const manualWaUrl = cleanSupportWa
    ? `https://wa.me/${cleanSupportWa}?text=${encodeURIComponent(
        `Halo Admin RAZENT.ID, saya sudah transfer QRIS dan mengunggah bukti pembayaran.\nID Transaksi: ${session.orderId}\nTotal: ${formatIDR(
          session.totalAmount
        )}`
      )}`
    : '';

  const isWaitingPayment =
    session.status === 'WAITING_PAYMENT' || session.status === 'REJECTED';

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-mono-tabular text-[#FF3030] font-semibold">{session.orderId}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Pembayaran QRIS Manual
          </h1>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium">
            <span className="px-2.5 py-1 rounded-lg bg-[#151515] border border-[#292929] text-[#A1A1AA]">
              1. Data Pesanan
            </span>
            <span className="text-[#A1A1AA]">→</span>
            <span className="px-2.5 py-1 rounded-lg bg-[#FF3030] text-white font-semibold">
              2. Bayar QRIS & Bukti
            </span>
          </div>
          <span
            className={`inline-flex items-center px-3.5 py-1.5 rounded-xl border text-xs font-semibold w-fit ${getOrderStatusTone(
              session.status
            )}`}
          >
            {getOrderStatusLabel(session.status)}
          </span>
        </div>
      </div>

      {/* Itemized Order Summary */}
      <div className="razent-card rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-[#A1A1AA]">
            Ringkasan Pesanan · {session.buyerName}
            {session.buyerEmail ? ` (${session.buyerEmail})` : ''}
          </p>
          <p className="text-sm font-medium text-white">
            {session.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}
          </p>
        </div>
        <div className="text-left sm:text-right shrink-0">
          <p className="text-xs text-[#A1A1AA]">Total Tagihan</p>
          <p className="font-mono-tabular text-lg font-bold text-[#FF3030]">
            {formatIDR(session.totalAmount)}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Real Store QRIS & Payment Details */}
        <div className="lg:col-span-6 razent-card rounded-2xl p-5 sm:p-7 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">Kode QRIS Resmi Toko</h2>
              <p className="text-xs text-[#A1A1AA] mt-0.5">{settings.qrisMerchantName}</p>
            </div>
            <QrCode className="w-5 h-5 text-[#FF3030]" />
          </div>

          {!settings.qrisEnabled ? (
            <div className="rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/30 p-6 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-[#FF3030] mx-auto" />
              <p className="text-sm font-semibold text-white">Metode QRIS Sedang Dinonaktifkan</p>
              <p className="text-xs text-[#A1A1AA]">
                Admin menonaktifkan pembayaran QRIS sementara waktu. Hubungi bantuan untuk informasi lanjutan.
              </p>
            </div>
          ) : !settings.qrisImageUrl ? (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-8 text-center space-y-2">
              <QrCode className="w-10 h-10 text-amber-300 mx-auto" />
              <p className="text-sm font-semibold text-white">Gambar QRIS Toko Belum Diunggah</p>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Admin toko belum mengunggah gambar QRIS resmi pada Pengaturan QRIS di Dashboard Admin.
                Sistem tidak membuat kode QR palsu demi keamanan transaksi Anda.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-4 max-w-xs mx-auto">
              <img
                src={settings.qrisImageUrl}
                alt={`QRIS ${settings.qrisMerchantName}`}
                referrerPolicy="no-referrer"
                className="w-full h-auto rounded-lg object-contain"
              />
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-[#292929]">
            <div className="flex items-center justify-between gap-3 bg-[#090909] border border-[#292929] rounded-xl p-3.5">
              <div>
                <p className="text-xs text-[#A1A1AA]">Total Pembayaran</p>
                <p className="font-mono-tabular text-xl font-bold text-[#FF3030]">
                  {formatIDR(session.totalAmount)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void copyText('amount', String(session.totalAmount))}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs text-white transition-colors min-h-[38px]"
              >
                {copiedKey === 'amount' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'amount' ? 'Tersalin' : 'Salin'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 bg-[#090909] border border-[#292929] rounded-xl p-3.5">
              <div>
                <p className="text-xs text-[#A1A1AA]">ID Transaksi</p>
                <p className="font-mono-tabular text-sm font-semibold text-white">{session.orderId}</p>
              </div>
              <button
                type="button"
                onClick={() => void copyText('orderId', session.orderId)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs text-white transition-colors min-h-[38px]"
              >
                {copiedKey === 'orderId' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedKey === 'orderId' ? 'Tersalin' : 'Salin'}</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-[#A1A1AA] leading-relaxed bg-[#090909] border border-[#292929] rounded-xl p-4">
            <p className="font-semibold text-white">Petunjuk Pembayaran:</p>
            <p>{settings.qrisInstructions}</p>
          </div>
        </div>

        {/* Right: Proof of Payment Upload & Status */}
        <div className="lg:col-span-6 space-y-6">
          <div className="razent-card rounded-2xl p-5 sm:p-7 space-y-5">
            <h2 className="text-lg font-semibold text-white">Upload Bukti Transfer</h2>

            {isWaitingPayment ? (
              <>
                <p className="text-sm text-[#A1A1AA] leading-relaxed">
                  Unggah foto atau screenshot bukti transfer QRIS Anda (format JPG, JPEG, atau PNG, maks 5 MB).
                  Status akan berubah menjadi <strong className="text-white">Menunggu Verifikasi</strong>.
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,.jpg,.jpeg,.png"
                  onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
                  className="hidden"
                />

                {!previewUrl ? (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full border-2 border-dashed border-[#292929] hover:border-[#FF3030] rounded-2xl p-8 text-center space-y-3 transition-colors bg-[#090909]"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-[#FF3030]/10 text-[#FF3030] flex items-center justify-center mx-auto">
                      <ImagePlus className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">Pilih Gambar dari Galeri</p>
                      <p className="text-xs text-[#A1A1AA] mt-1">JPG, JPEG, atau PNG · Maksimal 5 MB</p>
                    </div>
                  </button>
                ) : (
                  <div className="space-y-4">
                    <div className="relative rounded-2xl overflow-hidden bg-[#090909] border border-[#292929] max-h-80 flex items-center justify-center">
                      <img
                        src={previewUrl}
                        alt="Pratinjau bukti transfer"
                        className="max-h-80 w-auto object-contain"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs text-[#A1A1AA]">
                      <span className="truncate">{selectedFile?.name}</span>
                      <span className="font-mono-tabular shrink-0">
                        {selectedFile ? `${(selectedFile.size / 1024).toFixed(0)} KB` : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={() => fileInputRef.current?.click()}
                        className="py-2.5 px-4 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Ganti Gambar</span>
                      </button>
                      <button
                        type="button"
                        disabled={uploading}
                        onClick={clearSelectedFile}
                        className="py-2.5 px-4 rounded-xl bg-[#FF3030]/10 hover:bg-[#FF3030]/20 border border-[#FF3030]/30 text-xs font-medium text-[#FF3030] inline-flex items-center justify-center gap-1.5 min-h-[44px]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus Gambar</span>
                      </button>
                    </div>
                  </div>
                )}

                {fileError ? (
                  <p className="text-xs text-[#FF3030] bg-[#FF3030]/10 border border-[#FF3030]/30 rounded-xl px-3.5 py-2.5">
                    {fileError}
                  </p>
                ) : null}

                <button
                  type="button"
                  disabled={!selectedFile || uploading}
                  onClick={handleSubmitProof}
                  className="w-full py-3.5 px-5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] disabled:opacity-45 text-white text-sm font-semibold transition-colors min-h-[48px] inline-flex items-center justify-center gap-2 razent-glow-subtle"
                >
                  <Upload className="w-4 h-4" />
                  <span>{uploading ? 'Mengunggah Bukti...' : 'Konfirmasi & Kirim Bukti'}</span>
                </button>
              </>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#090909] border border-[#292929] p-4 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-[#FF3030] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold text-white">Bukti Pembayaran Sudah Diterima</p>
                    <p className="text-xs text-[#A1A1AA] leading-relaxed">
                      Bukti transfer tidak dianggap lunas secara otomatis. Admin sedang melakukan
                      pemeriksaan mutasi QRIS untuk pesanan Anda.
                    </p>
                  </div>
                </div>

                {session.adminNotes ? (
                  <div className="rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/30 p-3.5 text-xs text-white">
                    Catatan Admin: {session.adminNotes}
                  </div>
                ) : null}

                {session.proofUrl ? (
                  <div className="rounded-2xl overflow-hidden border border-[#292929] bg-[#090909] max-h-64 flex items-center justify-center">
                    <img
                      src={session.proofUrl}
                      alt="Bukti pembayaran terkirim"
                      referrerPolicy="no-referrer"
                      className="max-h-64 w-auto object-contain"
                    />
                  </div>
                ) : null}
              </div>
            )}

            {whatsappResult ? (
              <div className="rounded-xl bg-[#090909] border border-[#292929] p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">Status Notifikasi WhatsApp Admin</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      whatsappResult.status === 'SENT'
                        ? 'text-emerald-400'
                        : whatsappResult.status === 'NOT_CONFIGURED'
                        ? 'text-amber-300'
                        : 'text-[#FF3030]'
                    }`}
                  >
                    {whatsappResult.status}
                  </span>
                </div>
                <p className="text-[#A1A1AA] leading-relaxed">{whatsappResult.message}</p>
              </div>
            ) : null}

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              {manualWaUrl ? (
                <a
                  href={manualWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-3 px-4 rounded-xl bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-2 min-h-[44px] transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Konfirmasi via WhatsApp</span>
                </a>
              ) : null}
              <button
                type="button"
                onClick={() => onGoToTracking(session.orderId, session.buyerPhoneLast4)}
                className="flex-1 py-3 px-4 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 min-h-[44px] transition-colors"
              >
                <PackageCheck className="w-4 h-4" />
                <span>Lacak Status Pesanan</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function TrackingPage({
  initialOrderId,
  initialPhoneLast4,
}: {
  initialOrderId?: string;
  initialPhoneLast4?: string;
}) {
  const [orderId, setOrderId] = useState(initialOrderId || '');
  const [phoneLast4, setPhoneLast4] = useState(initialPhoneLast4 || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    orderId: string;
    itemsSummary: string;
    totalAmount: number;
    status: OrderStatus;
    paymentStatus: PaymentStatus;
    createdAt: string;
    updatedAt: string;
  } | null>(null);

  const performLookup = async (idToTrack: string, last4ToTrack: string) => {
    setError('');
    setLoading(true);
    try {
      const res = await safeFetchJson<{
        orderId: string;
        itemsSummary: string;
        totalAmount: number;
        status: OrderStatus;
        paymentStatus: PaymentStatus;
        createdAt: string;
        updatedAt: string;
        error?: string;
      }>('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: idToTrack.trim().toUpperCase(),
          phoneLast4: last4ToTrack.replace(/\D/g, ''),
        }),
      });
      if (!res.ok || !res.data) {
        setResult(null);
        setError(res.error || 'Pesanan tidak ditemukan.');
        return;
      }
      setResult(res.data);
    } catch {
      setError('Gagal terhubung ke server pelacakan.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderId && initialPhoneLast4) {
      void performLookup(initialOrderId, initialPhoneLast4);
    }
  }, [initialOrderId, initialPhoneLast4]);

  const steps: Array<{ key: OrderStatus; label: string }> = [
    { key: 'WAITING_PAYMENT', label: 'Menunggu Pembayaran' },
    { key: 'WAITING_VERIFICATION', label: 'Menunggu Verifikasi' },
    { key: 'PAID', label: 'Pembayaran Berhasil' },
    { key: 'PROCESSING', label: 'Sedang Diproses' },
    { key: 'COMPLETED', label: 'Selesai' },
  ];

  const activeIdx = result ? steps.findIndex((s) => s.key === result.status) : -1;

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Lacak Status Pesanan</h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
          Masukkan ID Transaksi beserta 4 digit terakhir nomor WhatsApp pembeli untuk menjaga privasi data Anda.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void performLookup(orderId, phoneLast4);
        }}
        className="razent-card rounded-2xl p-5 sm:p-7 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-7 space-y-1.5">
            <label htmlFor="trackOrderId" className="block text-xs font-medium text-[#A1A1AA]">
              ID Transaksi
            </label>
            <input
              id="trackOrderId"
              type="text"
              required
              value={orderId}
              onChange={(e) => setOrderId(e.target.value.toUpperCase())}
              placeholder="Contoh: RZN-20261207-A1B2C3"
              className="w-full px-4 py-3 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF3030] min-h-[46px]"
            />
          </div>
          <div className="sm:col-span-5 space-y-1.5">
            <label htmlFor="trackLast4" className="block text-xs font-medium text-[#A1A1AA]">
              4 Digit Akhir WhatsApp
            </label>
            <input
              id="trackLast4"
              type="text"
              inputMode="numeric"
              maxLength={4}
              required
              value={phoneLast4}
              onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="Contoh: 7890"
              className="w-full px-4 py-3 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF3030] min-h-[46px]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#FF3030] hover:bg-[#B51220] disabled:opacity-50 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[46px] transition-colors razent-glow-subtle"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? 'Mencari Pesanan...' : 'Cek Status Pesanan'}</span>
        </button>

        {error ? (
          <div className="rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/30 px-4 py-3 text-sm text-[#FF3030]">
            {error}
          </div>
        ) : null}
      </form>

      {result ? (
        <div className="razent-card rounded-2xl p-5 sm:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[#292929]">
            <div>
              <p className="text-xs text-[#A1A1AA]">ID Transaksi</p>
              <p className="font-mono-tabular text-lg font-bold text-white mt-0.5">{result.orderId}</p>
            </div>
            <span
              className={`inline-flex items-center px-3 py-1.5 rounded-xl border text-xs font-semibold w-fit ${getOrderStatusTone(
                result.status
              )}`}
            >
              {getOrderStatusLabel(result.status)}
            </span>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div className="bg-[#090909] border border-[#292929] rounded-xl p-4">
              <dt className="text-xs text-[#A1A1AA]">Produk</dt>
              <dd className="font-medium text-white mt-1">{result.itemsSummary}</dd>
            </div>
            <div className="bg-[#090909] border border-[#292929] rounded-xl p-4">
              <dt className="text-xs text-[#A1A1AA]">Total Pembayaran</dt>
              <dd className="font-mono-tabular font-bold text-[#FF3030] text-base mt-1">
                {formatIDR(result.totalAmount)}
              </dd>
            </div>
            <div className="bg-[#090909] border border-[#292929] rounded-xl p-4">
              <dt className="text-xs text-[#A1A1AA]">Status Pembayaran</dt>
              <dd className="font-medium text-white mt-1">
                {getPaymentStatusLabel(result.paymentStatus)}
              </dd>
            </div>
            <div className="bg-[#090909] border border-[#292929] rounded-xl p-4">
              <dt className="text-xs text-[#A1A1AA]">Waktu Transaksi</dt>
              <dd className="font-medium text-white mt-1">{formatDateTime(result.createdAt)}</dd>
            </div>
          </dl>

          {result.status === 'REJECTED' || result.status === 'CANCELLED' ? (
            <div className="rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/30 p-4 text-sm text-white">
              Pesanan berstatus <strong>{getOrderStatusLabel(result.status)}</strong>. Silakan hubungi Admin melalui halaman Bantuan jika membutuhkan klarifikasi.
            </div>
          ) : (
            <div className="space-y-3 pt-2">
              <p className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Progres Pesanan
              </p>
              <div className="space-y-2.5">
                {steps.map((s, idx) => {
                  const done = activeIdx >= idx;
                  return (
                    <div key={s.key} className="flex items-center gap-3 text-sm">
                      <div
                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                          done
                            ? 'bg-[#FF3030] border-[#FF3030] text-white'
                            : 'bg-[#090909] border-[#292929] text-[#A1A1AA]'
                        }`}
                      >
                        {done ? <Check className="w-3.5 h-3.5" /> : <Clock className="w-3 h-3" />}
                      </div>
                      <span className={done ? 'text-white font-medium' : 'text-[#A1A1AA]'}>
                        {s.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center gap-2 text-xs text-[#A1A1AA] pt-2">
            <ShieldCheck className="w-4 h-4 text-[#FF3030] shrink-0" />
            <span>Data pribadi pembeli disembunyikan pada halaman pelacakan publik.</span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
