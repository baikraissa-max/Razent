import type { OrderStatus, PaymentStatus, WhatsAppDeliveryStatus } from '../types';

export function formatIDR(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTime(value: unknown): string {
  if (!value) return '-';
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime())
      ? value
      : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    const sec = Number((value as { seconds: number }).seconds);
    return new Date(sec * 1000).toLocaleString('id-ID', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  }
  return '-';
}

export function toDateObj(value: unknown): Date | null {
  if (!value) return null;
  if (typeof value === 'string') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === 'object' && value !== null && 'seconds' in value) {
    return new Date(Number((value as { seconds: number }).seconds) * 1000);
  }
  return null;
}

export function getOrderStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'WAITING_PAYMENT':
      return 'Menunggu Pembayaran';
    case 'WAITING_VERIFICATION':
      return 'Menunggu Verifikasi';
    case 'PAID':
    case 'PROCESSING':
      return 'Diproses';
    case 'DELIVERED':
      return 'Terkirim';
    case 'COMPLETED':
      return 'Selesai';
    case 'REJECTED':
      return 'Ditolak';
    case 'CANCELLED':
      return 'Dibatalkan';
  }
}

export function getOrderStatusTone(status: OrderStatus): string {
  switch (status) {
    case 'WAITING_PAYMENT':
      return 'text-amber-300 border-amber-400/30 bg-amber-500/10';
    case 'WAITING_VERIFICATION':
      return 'text-orange-300 border-orange-400/30 bg-orange-500/10';
    case 'PAID':
    case 'PROCESSING':
      return 'text-sky-300 border-sky-400/30 bg-sky-500/10';
    case 'DELIVERED':
    case 'COMPLETED':
      return 'text-emerald-300 border-emerald-400/30 bg-emerald-500/10';
    case 'REJECTED':
    case 'CANCELLED':
      return 'text-[#FF3030] border-[#FF3030]/35 bg-[#FF3030]/10';
  }
}

export function getPaymentStatusLabel(status: PaymentStatus): string {
  switch (status) {
    case 'UNPAID':
      return 'Belum Dibayar';
    case 'PENDING_VERIFICATION':
      return 'Menunggu Verifikasi';
    case 'VERIFIED':
      return 'Pembayaran Berhasil';
    case 'REJECTED':
      return 'Pembayaran Ditolak';
  }
}

export function getPaymentStatusTone(status: PaymentStatus): string {
  switch (status) {
    case 'UNPAID':
      return 'text-amber-300';
    case 'PENDING_VERIFICATION':
      return 'text-orange-300';
    case 'VERIFIED':
      return 'text-emerald-300';
    case 'REJECTED':
      return 'text-[#FF3030]';
  }
}

export function getWhatsappStatusLabel(status: WhatsAppDeliveryStatus): string {
  switch (status) {
    case 'SENT':
      return 'Terkirim via WhatsApp API';
    case 'NOT_CONFIGURED':
      return 'API Belum Dikonfigurasi';
    case 'FAILED':
      return 'Gagal Mengirim';
    case 'NOT_SENT':
      return 'Belum Dikirim';
  }
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 64);
}
