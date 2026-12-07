import { useEffect, useMemo, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gamepad2,
  HelpCircle,
  Lock,
  LogIn,
  LogOut,
  Mail,
  MessageCircle,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Trash2,
  User,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import type {
  AppPage,
  CartItem,
  Category,
  LocalOrderSession,
  Product,
  ProductType,
  PublicSettings,
  UserProfile,
  VerifiedReview,
} from '../types';
import { HERO_SHOWCASE_IMAGE } from '../lib/demoData';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { safeFetchJson } from '../lib/http';
import {
  formatDateTime,
  formatIDR,
  getOrderStatusLabel,
  getOrderStatusTone,
  getPaymentStatusLabel,
  getPaymentStatusTone,
} from '../lib/format';
import { ProductCard } from './ProductCard';

function SafeThumb({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackClassName = 'w-full h-full flex items-center justify-center bg-[#090909]',
  iconClassName = 'w-5 h-5 text-[#FF3030]',
}: {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className={fallbackClassName}>
        <Gamepad2 className={iconClassName} />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function HomePage({
  categories,
  products,
  reviews,
  loading,
  settings,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onNavigate,
  onSelectCategory,
  onSelectProduct,
  onBuyNow,
  onNotify,
}: {
  categories: Category[];
  products: Product[];
  reviews: VerifiedReview[];
  loading: boolean;
  settings: PublicSettings;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: (q: string) => void;
  onNavigate: (page: AppPage) => void;
  onSelectCategory: (categoryId: string) => void;
  onSelectProduct: (product: Product) => void;
  onBuyNow: (product: Product) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const [showReviewModal, setShowReviewModal] = useState(false);

  const popularProducts = products.slice(0, 8);
  const newestProducts = [...products].slice(0, 4);
  const bestSellers = [...products]
    .sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0))
    .slice(0, 4);

  const cleanWa = settings.supportWhatsapp.replace(/\D/g, '');

  return (
    <div className="space-y-10 sm:space-y-14">
      {settings.announcementText ? (
        <div className="razent-card rounded-xl px-4 py-2.5 text-xs sm:text-sm text-white flex items-center justify-between gap-3 border-[#FF3030]/30">
          <span>{settings.announcementText}</span>
        </div>
      ) : null}

      {/* 2. Hero Banner */}
      <section>
        <div className="razent-card-elevated rounded-2xl sm:rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-center gap-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-wider uppercase text-[#FF3030]">
                {settings.storeName || 'RAZENT.ID'}
              </p>
              <h1 className="font-display text-2xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-white leading-[1.15]">
                {settings.heroTitle || 'Marketplace Akun Game & Produk Digital'}
              </h1>
              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-xl">
                {settings.heroSubtitle ||
                  'Akun game terkurasi, layanan top up cepat, dan nomor virtual OTP dengan pembayaran QRIS terverifikasi manual.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onSelectCategory('all');
                  onNavigate('catalog');
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold transition-colors min-h-[46px] razent-glow"
              >
                <span>Lihat Produk</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('tracking')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-sm font-medium transition-colors min-h-[46px]"
              >
                Lacak Pesanan
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative h-52 sm:h-64 lg:h-auto lg:min-h-full bg-[#090909]">
            <SafeThumb
              src={settings.heroImageUrl?.trim() || HERO_SHOWCASE_IMAGE}
              alt="RAZENT.ID Digital Gaming Showcase"
              className="w-full h-full object-cover lg:absolute lg:inset-0"
              iconClassName="w-10 h-10 text-[#FF3030]"
            />
            <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-l from-transparent via-black/30 to-[#151515]/95 pointer-events-none" />
          </div>
        </div>
      </section>

      {/* 3. Search Bar */}
      <section aria-label="Pencarian Produk">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSearchSubmit(searchQuery);
          }}
          className="flex items-center gap-2 p-2 rounded-2xl bg-[#151515] border border-[#292929] focus-within:border-[#FF3030] transition-colors"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari akun MLBB, Free Fire, Robux, PUBG, Top Up, atau Nokos..."
              aria-label="Cari produk"
              className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-transparent text-sm text-white placeholder:text-[#A1A1AA] focus:outline-none min-h-[42px]"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Hapus pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            ) : null}
          </div>
          <button
            type="submit"
            className="px-4 sm:px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[42px] shrink-0 transition-colors"
          >
            Cari
          </button>
        </form>
      </section>

      {/* 4. Kategori Produk (8 Categories) */}
      <section className="space-y-3.5">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white">Kategori Produk</h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
              Pilih game atau layanan digital yang ingin Anda beli.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('categories')}
            className="text-xs sm:text-sm font-semibold text-[#FF3030] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Lihat Semua
          </button>
        </div>

        {/* Mobile Horizontal Category Scroller + Desktop Grid */}
        <div className="flex md:grid md:grid-cols-4 gap-2.5 sm:gap-3 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                onSelectCategory(cat.id);
                onNavigate('catalog');
              }}
              className="group razent-card hover:border-[#FF3030]/60 rounded-2xl p-2.5 sm:p-3 text-left transition-colors flex items-center gap-3 shrink-0 min-w-[168px] md:min-w-0"
            >
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl overflow-hidden bg-[#090909] border border-[#292929] shrink-0">
                <SafeThumb
                  src={cat.imageUrl}
                  alt={cat.name}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#FF3030] transition-colors truncate">
                  {cat.name}
                </p>
                <p className="text-[11px] text-[#A1A1AA] truncate hidden sm:block">
                  {cat.description}
                </p>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 5. Produk Populer */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white">Produk Populer</h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
              Pilihan produk digital terpopuler dengan stok terverifikasi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectCategory('all');
              onNavigate('catalog');
            }}
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#FF3030] hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            <span>Semua Produk</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="razent-card rounded-2xl h-64 animate-pulse" />
            ))}
          </div>
        ) : popularProducts.length === 0 ? (
          <div className="razent-card rounded-2xl p-10 text-center space-y-3">
            <Gamepad2 className="w-9 h-9 text-[#A1A1AA] mx-auto" />
            <h3 className="text-base font-semibold text-white">Belum Ada Produk</h3>
            <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-md mx-auto">
              Admin belum menambahkan produk ke katalog saat ini.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {popularProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onSelect={onSelectProduct}
                onBuyNow={onBuyNow}
              />
            ))}
          </div>
        )}
      </section>

      {/* 6. Produk Terbaru */}
      {newestProducts.length > 0 ? (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-lg sm:text-2xl font-bold text-white">Produk Terbaru</h2>
              <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
                Rilisan akun dan produk digital terbaru di RAZENT.ID.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="text-xs sm:text-sm font-semibold text-[#FF3030] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Lihat Katalog
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {newestProducts.map((product) => (
              <ProductCard
                key={`new-${product.id}`}
                product={product}
                onSelect={onSelectProduct}
                onBuyNow={onBuyNow}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 7. Produk Terlaris */}
      {bestSellers.length > 0 ? (
        <section className="space-y-4">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white">Produk Terlaris</h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
              Item dengan jumlah transaksi selesai tertinggi.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {bestSellers.map((product) => (
              <ProductCard
                key={`best-${product.id}`}
                product={product}
                onSelect={onSelectProduct}
                onBuyNow={onBuyNow}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* 8. Keunggulan RAZENT.ID */}
      <section className="space-y-4">
        <div>
          <h2 className="font-display text-lg sm:text-2xl font-bold text-white">
            Keunggulan RAZENT.ID
          </h2>
          <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
            Standar keamanan dan kejelasan alur transaksi di setiap pembelian.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {[
            {
              icon: ShieldCheck,
              title: 'Verifikasi QRIS Terpusat',
              desc: 'Setiap bukti pembayaran diperiksa langsung oleh admin resmi sebelum pesanan diproses.',
            },
            {
              icon: Zap,
              title: 'Proses Cepat & Terukur',
              desc: 'Estimasi pengerjaan jelas dan dapat dilacak kapan saja menggunakan ID Transaksi.',
            },
            {
              icon: Wallet,
              title: 'Harga Final Transparan',
              desc: 'Total pembayaran dihitung otomatis dan divalidasi di server tanpa biaya tersembunyi.',
            },
            {
              icon: Lock,
              title: 'Privasi Data Terjaga',
              desc: 'Informasi akun serta riwayat pesanan terlindungi khusus untuk pemilik akun dan admin.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="razent-card rounded-2xl p-5 space-y-2.5">
                <div className="w-10 h-10 rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/30 text-[#FF3030] flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-semibold text-white">{feat.title}</h3>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* 9. Panduan Transaksi */}
      <section className="razent-card rounded-2xl sm:rounded-3xl p-5 sm:p-8 space-y-5">
        <div>
          <h2 className="font-display text-lg sm:text-2xl font-bold text-white">Panduan Transaksi</h2>
          <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
            Empat langkah berbelanja akun game dan produk digital di RAZENT.ID.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              num: '01',
              title: 'Pilih Produk',
              desc: 'Cari produk atau jelajahi 8 kategori game dan layanan digital yang tersedia.',
            },
            {
              num: '02',
              title: 'Checkout Pesanan',
              desc: 'Isi nama pembeli, Gmail, nomor WhatsApp aktif, serta detail akun tujuan.',
            },
            {
              num: '03',
              title: 'Bayar QRIS & Upload Bukti',
              desc: 'Scan QRIS resmi toko sesuai total pembayaran dan unggah bukti JPG/PNG.',
            },
            {
              num: '04',
              title: 'Verifikasi & Selesai',
              desc: 'Admin memverifikasi pembayaran Anda dan mengirimkan pesanan hingga status Selesai.',
            },
          ].map((step) => (
            <div key={step.num} className="space-y-1.5 border-t border-[#292929] pt-4 sm:border-t-0 sm:pt-0">
              <span className="font-mono-tabular text-xs font-bold text-[#FF3030]">{step.num}</span>
              <h3 className="text-sm font-semibold text-white">{step.title}</h3>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 10. Testimoni Pembeli Asli */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white">
              Testimoni Pembeli
            </h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] mt-0.5">
              Hanya menampilkan ulasan asli dari pesanan yang telah selesai.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowReviewModal(true)}
            className="px-4 py-2 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-semibold text-white transition-colors w-fit min-h-[40px]"
          >
            Tulis Ulasan Pembeli
          </button>
        </div>

        {reviews.length === 0 ? (
          <div className="razent-card rounded-2xl p-8 text-center space-y-2.5">
            <Star className="w-7 h-7 text-[#A1A1AA] mx-auto" />
            <p className="text-sm font-semibold text-white">Belum Ada Ulasan Pembeli</p>
            <p className="text-xs text-[#A1A1AA] max-w-lg mx-auto leading-relaxed">
              Kami hanya menampilkan ulasan nyata dari transaksi terverifikasi. Pembeli dengan pesanan
              berstatus Selesai dapat menambahkan ulasan melalui tombol di atas.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {reviews.slice(0, 6).map((rev) => (
              <article key={rev.id} className="razent-card rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-0.5 text-amber-400" aria-label={`Rating ${rev.rating} dari 5`}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`w-4 h-4 ${
                          star <= rev.rating ? 'fill-amber-400 text-amber-400' : 'text-[#292929]'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                    {rev.orderId}
                  </span>
                </div>
                <p className="text-sm text-white leading-relaxed">&ldquo;{rev.comment}&rdquo;</p>
                <div className="pt-2 border-t border-[#292929] text-xs text-[#A1A1AA] flex items-center justify-between gap-2">
                  <span className="font-medium text-white truncate">{rev.buyerAlias}</span>
                  <span className="truncate max-w-[180px] text-[#FF3030]">{rev.productName}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* 11. Kontak WhatsApp */}
      <section className="razent-card rounded-2xl sm:rounded-3xl p-5 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-5">
        <div className="space-y-1.5 max-w-2xl">
          <h2 className="font-display text-lg sm:text-2xl font-bold text-white">
            Kontak Admin WhatsApp
          </h2>
          <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
            Konsultasi ketersediaan stok, tanya detail akun, atau bantuan konfirmasi pembayaran pada
            jam operasional {settings.supportHours}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {cleanWa ? (
            <a
              href={`https://wa.me/${cleanWa}?text=${encodeURIComponent(
                'Halo Admin RAZENT.ID, saya ingin bertanya mengenai produk/pesanan.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors min-h-[46px]"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Chat WhatsApp Admin</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('support')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold transition-colors min-h-[46px]"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Buka Kontak & Bantuan</span>
            </button>
          )}
        </div>
      </section>

      {showReviewModal ? (
        <SubmitReviewModal
          onClose={() => setShowReviewModal(false)}
          onSuccess={() => {
            setShowReviewModal(false);
            onNotify('success', 'Terima Kasih!', 'Ulasan terverifikasi Anda telah diterbitkan.');
          }}
        />
      ) : null}
    </div>
  );
}

function SubmitReviewModal({
  initialOrderId = '',
  initialPhoneLast4 = '',
  onClose,
  onSuccess,
}: {
  initialOrderId?: string;
  initialPhoneLast4?: string;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const [orderId, setOrderId] = useState(initialOrderId);
  const [phoneLast4, setPhoneLast4] = useState(initialPhoneLast4);
  const [verifiedOrder, setVerifiedOrder] = useState<{
    orderId: string;
    itemsSummary: string;
  } | null>(null);
  const [buyerAlias, setBuyerAlias] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await safeFetchJson<{
        orderId: string;
        itemsSummary: string;
        error?: string;
      }>('/api/reviews/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: orderId.trim().toUpperCase(),
          phoneLast4: phoneLast4.replace(/\D/g, ''),
        }),
      });
      if (!res.ok || !res.data) {
        setError(res.error || 'Verifikasi pesanan gagal.');
        return;
      }
      setVerifiedOrder({
        orderId: res.data.orderId,
        itemsSummary: res.data.itemsSummary,
      });
    } catch {
      setError('Gagal menghubungi server verifikasi.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifiedOrder) return;
    if (buyerAlias.trim().length < 2) {
      setError('Masukkan nama tampilan Anda (min 2 karakter).');
      return;
    }
    if (comment.trim().length < 5) {
      setError('Tuliskan ulasan minimal 5 karakter.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await setDoc(doc(db, 'reviews', verifiedOrder.orderId), {
        orderId: verifiedOrder.orderId,
        productName: verifiedOrder.itemsSummary.slice(0, 160),
        buyerAlias: buyerAlias.trim().slice(0, 60),
        rating,
        comment: comment.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
      onSuccess();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `reviews/${verifiedOrder.orderId}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="razent-card-elevated rounded-2xl max-w-md w-full p-6 space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold text-white">Tulis Ulasan Terverifikasi</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal ulasan"
            className="p-1.5 rounded-lg bg-[#090909] border border-[#292929] text-[#A1A1AA] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!verifiedOrder ? (
          <form onSubmit={(e) => void handleVerify(e)} className="space-y-4">
            <p className="text-xs text-[#A1A1AA] leading-relaxed">
              Masukkan ID Transaksi berstatus Selesai dan 4 digit akhir WhatsApp pembeli untuk
              memverifikasi keaslian ulasan.
            </p>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A1AA]">ID Transaksi</label>
              <input
                type="text"
                required
                value={orderId}
                onChange={(e) => setOrderId(e.target.value.toUpperCase())}
                placeholder="RZN-20261207-XXXXXX"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A1AA]">4 Digit Terakhir WhatsApp</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={4}
                required
                value={phoneLast4}
                onChange={(e) => setPhoneLast4(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="7890"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
              />
            </div>
            {error ? <p className="text-xs text-[#FF3030]">{error}</p> : null}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px]"
            >
              {busy ? 'Memverifikasi...' : 'Verifikasi Pesanan'}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-4">
            <div className="rounded-xl bg-[#090909] border border-[#292929] p-3 text-xs space-y-1">
              <p className="font-mono-tabular text-[#FF3030]">{verifiedOrder.orderId}</p>
              <p className="text-white">{verifiedOrder.itemsSummary}</p>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A1AA]">Nama Tampilan</label>
              <input
                type="text"
                required
                maxLength={60}
                value={buyerAlias}
                onChange={(e) => setBuyerAlias(e.target.value)}
                placeholder="Contoh: Rizky P."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A1AA]">Rating</label>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1.5 rounded-lg hover:bg-[#090909]"
                  >
                    <Star
                      className={`w-6 h-6 ${
                        star <= rating ? 'fill-amber-400 text-amber-400' : 'text-[#292929]'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs text-[#A1A1AA]">Ulasan Anda</label>
              <textarea
                rows={3}
                required
                maxLength={500}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ceritakan pengalaman transaksi Anda..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
              />
            </div>
            {error ? <p className="text-xs text-[#FF3030]">{error}</p> : null}
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px]"
            >
              {busy ? 'Mengirim...' : 'Kirim Ulasan'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function CatalogPage({
  categories,
  products,
  selectedCategoryId,
  searchQuery,
  loading,
  onSearchChange,
  onSelectCategory,
  onSelectProduct,
  onBuyNow,
}: {
  categories: Category[];
  products: Product[];
  selectedCategoryId: string;
  searchQuery: string;
  loading: boolean;
  onSearchChange: (q: string) => void;
  onSelectCategory: (id: string) => void;
  onSelectProduct: (product: Product) => void;
  onBuyNow: (product: Product) => void;
}) {
  const [typeFilter, setTypeFilter] = useState<'all' | ProductType>('all');
  const [priceFilter, setPriceFilter] = useState<'all' | 'under50' | '50to200' | 'above200'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'price-asc' | 'price-desc' | 'sold-desc'>('newest');

  const filtered = products
    .filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      if (typeFilter !== 'all' && p.productType !== typeFilter) return false;
      if (priceFilter === 'under50' && p.price >= 50000) return false;
      if (priceFilter === '50to200' && (p.price < 50000 || p.price > 200000)) return false;
      if (priceFilter === 'above200' && p.price <= 200000) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
        );
      }
      return true;
    })
    .sort((a, b) => {
      if (sortBy === 'price-asc') return a.price - b.price;
      if (sortBy === 'price-desc') return b.price - a.price;
      if (sortBy === 'sold-desc') return (b.soldCount || 0) - (a.soldCount || 0);
      return 0;
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Katalog Produk</h1>
          <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
            Menampilkan <span className="font-mono-tabular text-white font-medium">{filtered.length}</span> produk tersedia
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Cari produk..."
              className="w-full sm:w-56 pl-10 pr-4 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#FF3030] min-h-[44px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={priceFilter}
              onChange={(e) =>
                setPriceFilter(e.target.value as 'all' | 'under50' | '50to200' | 'above200')
              }
              aria-label="Filter harga"
              className="px-3 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-xs sm:text-sm text-white focus:outline-none focus:border-[#FF3030] min-h-[44px]"
            >
              <option value="all">Semua Harga</option>
              <option value="under50">&lt; Rp 50.000</option>
              <option value="50to200">Rp 50rb – 200rb</option>
              <option value="above200">&gt; Rp 200.000</option>
            </select>
            <select
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'newest' | 'price-asc' | 'price-desc' | 'sold-desc')
              }
              aria-label="Urutkan produk"
              className="px-3 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-xs sm:text-sm text-white focus:outline-none focus:border-[#FF3030] min-h-[44px]"
            >
              <option value="newest">Terbaru</option>
              <option value="price-asc">Termurah</option>
              <option value="price-desc">Termahal</option>
              <option value="sold-desc">Terlaris</option>
            </select>
          </div>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <button
          type="button"
          onClick={() => onSelectCategory('all')}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[38px] border ${
            selectedCategoryId === 'all'
              ? 'bg-[#FF3030] border-[#FF3030] text-white'
              : 'bg-[#151515] text-[#A1A1AA] hover:text-white border-[#292929]'
          }`}
        >
          Semua Kategori
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onSelectCategory(cat.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[38px] border ${
              selectedCategoryId === cat.id
                ? 'bg-[#FF3030] border-[#FF3030] text-white'
                : 'bg-[#151515] text-[#A1A1AA] hover:text-white border-[#292929]'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Product Type Filter */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'all', label: 'Semua Tipe' },
            { id: 'account', label: 'Akun Game' },
            { id: 'topup', label: 'Top Up' },
            { id: 'nokos', label: 'Nokos' },
            { id: 'voucher', label: 'Voucher' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTypeFilter(t.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors border ${
              typeFilter === t.id
                ? 'bg-[#151515] text-white border-[#FF3030]'
                : 'border-transparent text-[#A1A1AA] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
            <div key={i} className="razent-card rounded-2xl h-64 animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="razent-card rounded-2xl p-10 text-center space-y-3">
          <Search className="w-8 h-8 text-[#A1A1AA] mx-auto" />
          <h3 className="text-base font-semibold text-white">Produk Tidak Ditemukan</h3>
          <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-md mx-auto">
            Tidak ada produk yang cocok dengan kata kunci atau filter kategori dan harga Anda.
          </p>
          <button
            type="button"
            onClick={() => {
              onSearchChange('');
              setTypeFilter('all');
              setPriceFilter('all');
              onSelectCategory('all');
            }}
            className="mt-1 px-4 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[40px]"
          >
            Reset Filter
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {filtered.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              onSelect={onSelectProduct}
              onBuyNow={onBuyNow}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function CategoriesPage({
  categories,
  products,
  onSelectCategory,
  onNavigate,
}: {
  categories: Category[];
  products: Product[];
  onSelectCategory: (id: string) => void;
  onNavigate: (page: AppPage) => void;
}) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Kategori Produk</h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
          Pilih kategori game, top up, atau layanan digital di RAZENT.ID.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {categories.map((cat) => {
          const count = products.filter((p) => p.categoryId === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                onSelectCategory(cat.id);
                onNavigate('catalog');
              }}
              className="group razent-card hover:border-[#FF3030]/60 rounded-2xl overflow-hidden text-left flex flex-col transition-all"
            >
              <div className="aspect-[16/9] w-full bg-[#090909] overflow-hidden relative">
                <SafeThumb
                  src={cat.imageUrl}
                  alt={cat.name}
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  iconClassName="w-7 h-7 text-[#FF3030]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#151515] via-[#151515]/30 to-transparent pointer-events-none" />
              </div>
              <div className="p-4 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white group-hover:text-[#FF3030] transition-colors">
                    {cat.name}
                  </h2>
                  <span className="font-mono-tabular text-xs text-[#A1A1AA]">{count} item</span>
                </div>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">{cat.description}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ProductDetailPage({
  product,
  categories,
  allProducts,
  onBack,
  onSelectProduct,
  onAddToCart,
  onBuyNow,
}: {
  product: Product | null;
  categories: Category[];
  allProducts: Product[];
  onBack: () => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (product: Product, qty: number) => void;
  onBuyNow: (product: Product, qty: number) => void;
}) {
  const [qty, setQty] = useState(1);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  if (!product) {
    return (
      <div className="razent-card rounded-2xl p-10 text-center space-y-4">
        <p className="text-[#A1A1AA]">Produk tidak ditemukan.</p>
        <button
          type="button"
          onClick={onBack}
          className="px-4 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px]"
        >
          Kembali ke Katalog
        </button>
      </div>
    );
  }

  const catImage = categories.find((c) => c.id === product.categoryId)?.imageUrl;
  const galleryImages = Array.from(
    new Set([product.imageUrl, catImage, HERO_SHOWCASE_IMAGE].filter(Boolean) as string[])
  );
  const currentImg = galleryImages[activePhotoIdx] || product.imageUrl;

  const inStock = product.isAvailable && product.stock > 0;
  const maxQty = Math.max(1, product.stock);
  const sold = typeof product.soldCount === 'number' ? product.soldCount : 0;
  const extraEntries = Object.entries(product.extraInfo || {});

  const sameCategoryRelated = allProducts.filter(
    (p) => p.id !== product.id && p.categoryId === product.categoryId
  );
  const otherRelated = allProducts.filter(
    (p) => p.id !== product.id && p.categoryId !== product.categoryId
  );
  const relatedProducts = [...sameCategoryRelated, ...otherRelated].slice(0, 4);

  return (
    <div className="space-y-12">
      <div className="space-y-5">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs sm:text-sm text-[#A1A1AA] hover:text-white transition-colors min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Katalog</span>
        </button>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Galeri Foto + Deskripsi */}
          <div className="lg:col-span-7 space-y-4">
            <div className="razent-card rounded-2xl overflow-hidden aspect-[4/3] bg-[#090909]">
              <SafeThumb
                src={currentImg}
                alt={product.name}
                className="w-full h-full object-cover"
                iconClassName="w-10 h-10 text-[#FF3030]"
              />
            </div>

            {galleryImages.length > 1 ? (
              <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
                {galleryImages.map((imgUrl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`w-20 h-16 rounded-xl overflow-hidden border shrink-0 transition-all ${
                      activePhotoIdx === idx
                        ? 'border-[#FF3030] ring-2 ring-[#FF3030]/35'
                        : 'border-[#292929] opacity-65 hover:opacity-100'
                    }`}
                  >
                    <SafeThumb
                      src={imgUrl}
                      alt={`${product.name} ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            ) : null}

            <div className="razent-card rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="text-base sm:text-lg font-semibold text-white">
                Deskripsi & Informasi Produk
              </h2>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">{product.description}</p>
              {product.details ? (
                <p className="text-sm text-white/90 leading-relaxed pt-3 border-t border-[#292929]">
                  {product.details}
                </p>
              ) : null}

              {extraEntries.length > 0 ? (
                <div className="pt-4 border-t border-[#292929]">
                  <h3 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-3">
                    Informasi Produk
                  </h3>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {extraEntries.map(([k, v]) => (
                      <div key={k} className="bg-[#090909] border border-[#292929] rounded-xl p-3">
                        <dt className="text-xs text-[#A1A1AA]">{k}</dt>
                        <dd className="text-sm font-medium text-white mt-0.5">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right Purchase Module */}
          <div className="lg:col-span-5 lg:sticky lg:top-24 razent-card rounded-2xl p-5 sm:p-7 space-y-5">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <span className="text-[#FF3030] font-semibold">{product.categoryName}</span>
                <span aria-hidden="true">·</span>
                <span className="uppercase">{product.productType}</span>
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-white leading-snug">
                {product.name}
              </h1>
            </div>

            <div className="flex items-baseline justify-between gap-4 py-4 border-y border-[#292929]">
              <div>
                <p className="text-xs text-[#A1A1AA]">Harga</p>
                <p className="font-mono-tabular text-2xl sm:text-3xl font-bold text-white mt-0.5">
                  {formatIDR(product.price)}
                </p>
              </div>
              <div className="text-right space-y-0.5">
                <p className={`text-sm font-semibold ${inStock ? 'text-emerald-400' : 'text-[#FF3030]'}`}>
                  {inStock ? `Stok: ${product.stock}` : 'Stok Habis'}
                </p>
                <p className="text-xs text-[#A1A1AA] font-mono-tabular">{sold} terjual</p>
              </div>
            </div>

            {product.requiredFields && product.requiredFields.length > 0 ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-white">Data yang diperlukan saat checkout:</p>
                <ul className="space-y-1 text-xs text-[#A1A1AA]">
                  {product.requiredFields.map((field, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#FF3030] shrink-0" />
                      <span>{field}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-4">
              <span className="text-sm text-[#A1A1AA]">Jumlah</span>
              <div className="inline-flex items-center gap-2 bg-[#090909] border border-[#292929] rounded-xl p-1">
                <button
                  type="button"
                  disabled={qty <= 1 || !inStock}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Kurangi jumlah"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white hover:bg-[#1f1f1f] disabled:opacity-40"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="font-mono-tabular text-sm font-semibold text-white w-8 text-center">
                  {qty}
                </span>
                <button
                  type="button"
                  disabled={qty >= maxQty || !inStock}
                  onClick={() => setQty((q) => Math.min(maxQty, q + 1))}
                  aria-label="Tambah jumlah"
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-white hover:bg-[#1f1f1f] disabled:opacity-40"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={!inStock}
                onClick={() => onAddToCart(product, qty)}
                className="w-full py-3 px-4 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] disabled:opacity-40 border border-[#292929] text-white text-sm font-medium transition-colors min-h-[46px] inline-flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Tambah ke Keranjang</span>
              </button>
              <button
                type="button"
                disabled={!inStock}
                onClick={() => onBuyNow(product, qty)}
                className="w-full py-3 px-4 rounded-xl bg-[#FF3030] hover:bg-[#B51220] disabled:opacity-40 text-white text-sm font-semibold transition-colors min-h-[46px]"
              >
                {inStock ? 'Beli Sekarang' : 'Stok Habis'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Produk Terkait */}
      {relatedProducts.length > 0 ? (
        <section className="space-y-4 pt-6 border-t border-[#292929]">
          <h2 className="font-display text-xl font-bold text-white">Produk Terkait</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {relatedProducts.map((rel) => (
              <ProductCard
                key={rel.id}
                product={rel}
                onSelect={(p) => {
                  setActivePhotoIdx(0);
                  setQty(1);
                  onSelectProduct(p);
                }}
                onBuyNow={(p) => onBuyNow(p, 1)}
              />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

export function CartPage({
  items,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
  onBrowseCatalog,
}: {
  items: CartItem[];
  onUpdateQty: (productId: string, qty: number) => void;
  onRemoveItem: (productId: string, productName: string) => void;
  onCheckout: () => void;
  onBrowseCatalog: () => void;
}) {
  const total = items.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-8">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Keranjang Belanja</h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
          Periksa kembali item digital Anda sebelum melanjutkan ke checkout QRIS.
        </p>
      </div>

      {items.length === 0 ? (
        <div className="razent-card rounded-2xl p-12 text-center space-y-4">
          <ShoppingBag className="w-10 h-10 text-[#A1A1AA] mx-auto" />
          <h2 className="text-lg font-semibold text-white">Keranjang Masih Kosong</h2>
          <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
            Tambahkan akun game, paket top up, atau layanan nokos dari katalog kami untuk memulai transaksi.
          </p>
          <button
            type="button"
            onClick={onBrowseCatalog}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold transition-colors min-h-[44px]"
          >
            Buka Katalog
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 space-y-3.5">
            {items.map(({ product, quantity }) => (
              <div
                key={product.id}
                className="razent-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="w-full sm:w-24 h-36 sm:h-20 rounded-xl overflow-hidden bg-[#090909] border border-[#292929] shrink-0">
                  <SafeThumb
                    src={product.imageUrl}
                    alt={product.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-xs text-[#FF3030] font-semibold">
                    {product.categoryName}
                  </p>
                  <h3 className="text-sm sm:text-base font-semibold text-white truncate">{product.name}</h3>
                  <p className="font-mono-tabular text-xs sm:text-sm text-[#A1A1AA]">
                    {formatIDR(product.price)} / item · Stok {product.stock}
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#292929]">
                  <div className="inline-flex items-center gap-1.5 bg-[#090909] border border-[#292929] rounded-xl p-1">
                    <button
                      type="button"
                      disabled={quantity <= 1}
                      onClick={() => onUpdateQty(product.id, quantity - 1)}
                      aria-label="Kurangi"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white hover:bg-[#1f1f1f] disabled:opacity-40"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono-tabular text-sm font-semibold text-white w-7 text-center">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      disabled={quantity >= product.stock}
                      onClick={() => onUpdateQty(product.id, quantity + 1)}
                      aria-label="Tambah"
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white hover:bg-[#1f1f1f] disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => onRemoveItem(product.id, product.name)}
                    aria-label="Hapus item"
                    className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#FF3030] hover:bg-[#FF3030]/10 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-4 razent-card rounded-2xl p-6 space-y-5 lg:sticky lg:top-24">
            <h2 className="text-lg font-semibold text-white">Ringkasan Belanja</h2>
            <div className="space-y-2.5 text-sm border-y border-[#292929] py-4">
              <div className="flex justify-between text-[#A1A1AA]">
                <span>Total Item</span>
                <span className="font-mono-tabular text-white">
                  {items.reduce((a, b) => a + b.quantity, 0)}
                </span>
              </div>
              <div className="flex justify-between text-white font-semibold text-base pt-1">
                <span>Total Pembayaran</span>
                <span className="font-mono-tabular text-[#FF3030]">{formatIDR(total)}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={onCheckout}
              className="w-full py-3.5 px-5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold transition-colors min-h-[48px]"
            >
              Lanjut ke Checkout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CheckoutPage({
  items,
  submitting,
  user,
  userProfile,
  onBackToCart,
  onSubmitCheckout,
}: {
  items: CartItem[];
  submitting: boolean;
  user: FirebaseUser | null;
  userProfile: UserProfile | null;
  onBackToCart: () => void;
  onSubmitCheckout: (payload: {
    buyerName: string;
    buyerEmail: string;
    buyerPhone: string;
    accountDetails: string;
  }) => Promise<void>;
}) {
  const [buyerName, setBuyerName] = useState(
    userProfile?.displayName || user?.displayName || ''
  );
  const [buyerEmail, setBuyerEmail] = useState(user?.email || userProfile?.email || '');
  const [buyerPhone, setBuyerPhone] = useState(userProfile?.whatsapp || '');
  const [accountDetails, setAccountDetails] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    if (user?.email && !buyerEmail) {
      setBuyerEmail(user.email);
    }
    if ((userProfile?.displayName || user?.displayName) && !buyerName) {
      setBuyerName(userProfile?.displayName || user?.displayName || '');
    }
    if (userProfile?.whatsapp && !buyerPhone) {
      setBuyerPhone(userProfile.whatsapp);
    }
  }, [user, userProfile, buyerEmail, buyerName, buyerPhone]);

  const total = items.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
  const hints = Array.from(
    new Set(items.flatMap((i) => i.product.requiredFields || []).filter(Boolean))
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (buyerName.trim().length < 2) {
      setFormError('Masukkan nama lengkap Anda (minimal 2 karakter).');
      return;
    }
    const trimmedEmail = buyerEmail.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setFormError('Masukkan alamat Gmail yang aktif dan valid.');
      return;
    }
    const digits = buyerPhone.replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 16) {
      setFormError('Masukkan nomor WhatsApp yang aktif dan valid (contoh: 081234567890).');
      return;
    }
    if (accountDetails.trim().length < 2) {
      setFormError('Lengkapi detail akun atau informasi pesanan yang dibutuhkan.');
      return;
    }
    await onSubmitCheckout({
      buyerName: buyerName.trim(),
      buyerEmail: trimmedEmail,
      buyerPhone: buyerPhone.trim(),
      accountDetails: accountDetails.trim(),
    });
  };

  if (items.length === 0) {
    return (
      <div className="razent-card rounded-2xl p-10 text-center space-y-4 max-w-xl mx-auto">
        <p className="text-[#A1A1AA]">Tidak ada item di keranjang untuk di-checkout.</p>
        <button
          type="button"
          onClick={onBackToCart}
          className="px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px]"
        >
          Kembali ke Keranjang
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Checkout Pesanan</h1>
          <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
            Lengkapi informasi pembeli. Total pembayaran divalidasi langsung di server.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-medium shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-[#FF3030] text-white font-semibold">
            1. Data Pesanan
          </span>
          <span className="text-[#A1A1AA]">→</span>
          <span className="px-3 py-1.5 rounded-xl bg-[#151515] border border-[#292929] text-[#A1A1AA]">
            2. Bayar QRIS & Bukti
          </span>
        </div>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 razent-card rounded-2xl p-5 sm:p-7 space-y-5">
          <h2 className="text-lg font-semibold text-white">Informasi Pembeli</h2>

          <div className="space-y-1.5">
            <label htmlFor="buyerName" className="block text-xs sm:text-sm font-medium text-white">
              Nama Pembeli
            </label>
            <input
              id="buyerName"
              type="text"
              required
              maxLength={100}
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Contoh: Rizky Pratama"
              className="w-full px-4 py-3 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF3030] min-h-[46px]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="buyerEmail" className="block text-xs sm:text-sm font-medium text-white">
              Alamat Gmail
            </label>
            <input
              id="buyerEmail"
              type="email"
              required
              maxLength={160}
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              placeholder="nama@gmail.com"
              className="w-full px-4 py-3 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF3030] min-h-[46px]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="buyerPhone" className="block text-xs sm:text-sm font-medium text-white">
              Nomor WhatsApp Aktif
            </label>
            <input
              id="buyerPhone"
              type="tel"
              required
              maxLength={25}
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="Contoh: 081234567890"
              className="w-full px-4 py-3 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF3030] min-h-[46px] font-mono-tabular"
            />
            <p className="text-xs text-[#A1A1AA]">
              4 digit terakhir nomor ini digunakan untuk verifikasi aman saat melacak pesanan.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="accountDetails" className="block text-xs sm:text-sm font-medium text-white">
              Detail Akun / Pesanan
            </label>
            {hints.length > 0 ? (
              <p className="text-xs text-[#FF3030]">Wajib cantumkan: {hints.join(' · ')}</p>
            ) : null}
            <textarea
              id="accountDetails"
              rows={4}
              required
              maxLength={500}
              value={accountDetails}
              onChange={(e) => setAccountDetails(e.target.value)}
              placeholder="Contoh: User ID: 12345678 (1234) / Nickname / Email pemindahan akun"
              className="w-full px-4 py-3 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA]/60 focus:outline-none focus:border-[#FF3030]"
            />
          </div>

          {formError ? (
            <p className="text-sm text-[#FF3030] bg-[#FF3030]/10 border border-[#FF3030]/30 rounded-xl px-4 py-3">
              {formError}
            </p>
          ) : null}
        </div>

        <div className="lg:col-span-5 razent-card rounded-2xl p-5 sm:p-7 space-y-5 lg:sticky lg:top-24">
          <h2 className="text-lg font-semibold text-white">Ringkasan Pesanan</h2>

          <div className="space-y-3 divide-y divide-[#292929]">
            {items.map(({ product, quantity }) => (
              <div key={product.id} className="pt-3 first:pt-0 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-10 rounded-lg overflow-hidden bg-[#090909] border border-[#292929] shrink-0">
                    <SafeThumb
                      src={product.imageUrl}
                      alt={product.name}
                      className="w-full h-full object-cover"
                      iconClassName="w-4 h-4 text-[#FF3030]"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-white line-clamp-1">{product.name}</p>
                    <p className="text-xs text-[#A1A1AA] mt-0.5 font-mono-tabular">
                      {quantity} × {formatIDR(product.price)}
                    </p>
                  </div>
                </div>
                <span className="font-mono-tabular text-white shrink-0">
                  {formatIDR(product.price * quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#292929] space-y-2 text-sm">
            <div className="flex justify-between text-[#A1A1AA]">
              <span>Metode Pembayaran</span>
              <span className="text-white font-medium">QRIS Manual</span>
            </div>
            <div className="flex justify-between text-[#A1A1AA]">
              <span>ID Transaksi</span>
              <span className="font-mono-tabular text-[#A1A1AA]">Dibuat Otomatis</span>
            </div>
            <div className="flex justify-between items-baseline pt-2 text-base font-semibold text-white">
              <span>Total Pembayaran</span>
              <span className="font-mono-tabular text-xl text-[#FF3030]">{formatIDR(total)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] disabled:opacity-50 text-white text-sm font-semibold transition-colors min-h-[48px]"
          >
            {submitting ? 'Memvalidasi & Membuat Pesanan...' : 'Buat Pesanan & Bayar QRIS'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function HistoryPage({
  sessions,
  categories,
  products,
  user,
  onLoginGoogle,
  onOpenOrder,
  onRefreshStatuses,
  onNavigate,
  onNotify,
}: {
  sessions: LocalOrderSession[];
  categories: Category[];
  products: Product[];
  user: FirebaseUser | null;
  onLoginGoogle: () => void;
  onOpenOrder: (session: LocalOrderSession) => void;
  onRefreshStatuses: () => Promise<void>;
  onNavigate: (page: AppPage) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DELIVERED' | 'WAITING' | 'PROCESSING'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | '7D' | '30D'>('ALL');
  const [detailSession, setDetailSession] = useState<LocalOrderSession | null>(null);
  const [reviewSession, setReviewSession] = useState<LocalOrderSession | null>(null);
  const [proofZoomUrl, setProofZoomUrl] = useState('');

  const availableCategoryNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of categories) {
      if (c.name) names.add(c.name);
    }
    for (const s of sessions) {
      for (const item of s.items) {
        if (item.categoryName) names.add(item.categoryName);
      }
    }
    return Array.from(names);
  }, [categories, sessions]);

  const filteredSessions = useMemo(() => {
    const nowMs = Date.now();
    return sessions.filter((s) => {
      if (statusFilter === 'DELIVERED' && s.status !== 'DELIVERED' && s.status !== 'COMPLETED') {
        return false;
      }
      if (
        statusFilter === 'WAITING' &&
        s.status !== 'WAITING_PAYMENT' &&
        s.status !== 'WAITING_VERIFICATION'
      ) {
        return false;
      }
      if (statusFilter === 'PROCESSING' && s.status !== 'PAID' && s.status !== 'PROCESSING') {
        return false;
      }

      if (categoryFilter !== 'ALL') {
        const matchesCat = s.items.some(
          (i) => i.categoryName.toLowerCase() === categoryFilter.toLowerCase()
        );
        if (!matchesCat) return false;
      }

      if (dateFilter !== 'ALL') {
        const dt = new Date(s.createdAtIso);
        if (Number.isNaN(dt.getTime())) return false;
        if (dateFilter === 'TODAY') {
          const today = new Date();
          if (
            dt.getFullYear() !== today.getFullYear() ||
            dt.getMonth() !== today.getMonth() ||
            dt.getDate() !== today.getDate()
          ) {
            return false;
          }
        } else if (dateFilter === '7D') {
          if (nowMs - dt.getTime() > 7 * 24 * 60 * 60 * 1000) return false;
        } else if (dateFilter === '30D') {
          if (nowMs - dt.getTime() > 30 * 24 * 60 * 60 * 1000) return false;
        }
      }

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const itemText = s.items.map((i) => `${i.productName} ${i.categoryName}`).join(' ').toLowerCase();
        return (
          s.orderId.toLowerCase().includes(q) ||
          s.buyerName.toLowerCase().includes(q) ||
          (s.accountDetails || '').toLowerCase().includes(q) ||
          itemText.includes(q)
        );
      }

      return true;
    });
  }, [sessions, statusFilter, categoryFilter, dateFilter, searchTerm]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshStatuses();
    } finally {
      setRefreshing(false);
    }
  };

  const resolveThumb = (s: LocalOrderSession): string => {
    const first = s.items[0];
    if (!first) return '';
    if (first.imageUrl) return first.imageUrl;
    const prod = products.find((p) => p.id === first.productId);
    if (prod?.imageUrl) return prod.imageUrl;
    const cat = categories.find(
      (c) => c.name.toLowerCase() === first.categoryName.toLowerCase()
    );
    return cat?.imageUrl || '';
  };

  const formatCardDate = (iso: string): string => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    const dateStr = d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    const timeStr = d.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return `${dateStr} · ${timeStr}`;
  };

  const getCardPrompt = (s: LocalOrderSession): { text: string; actionLabel: string } => {
    switch (s.status) {
      case 'WAITING_PAYMENT':
        return {
          text: 'Segera selesaikan pembayaran QRIS & upload bukti.',
          actionLabel: 'Bayar QRIS',
        };
      case 'WAITING_VERIFICATION':
        return {
          text: 'Bukti transfer diterima, menunggu verifikasi admin.',
          actionLabel: 'Lihat Detail',
        };
      case 'PAID':
      case 'PROCESSING':
        return {
          text: 'Pembayaran terverifikasi, pesanan sedang diproses.',
          actionLabel: 'Lihat Detail',
        };
      case 'DELIVERED':
      case 'COMPLETED':
        return {
          text: 'Pesanan terkirim! Bagikan pengalaman transaksi Anda.',
          actionLabel: 'Tulis Ulasan',
        };
      case 'REJECTED':
      case 'CANCELLED':
        return {
          text: s.adminNotes || 'Pesanan ditolak/dibatalkan. Cek catatan admin.',
          actionLabel: 'Lihat Detail',
        };
    }
  };

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* Top Search & Refresh Bar */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="ID Pesanan / Username Game"
            aria-label="Cari ID Pesanan atau Username Game"
            className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] focus:outline-none focus:border-[#FF3030] min-h-[44px]"
          />
          {searchTerm ? (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="Hapus pencarian"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#A1A1AA] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          ) : null}
        </div>
        {sessions.length > 0 ? (
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            aria-label="Perbarui status pesanan"
            title="Perbarui status pesanan"
            className="w-11 h-11 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-white flex items-center justify-center shrink-0 transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#FF3030]' : ''}`} />
          </button>
        ) : null}
      </div>

      {/* Primary Status Filters: Semua, Terkirim, Diproses, Menunggu */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
        {(
          [
            { id: 'ALL', label: 'Semua' },
            { id: 'DELIVERED', label: 'Terkirim' },
            { id: 'PROCESSING', label: 'Diproses' },
            { id: 'WAITING', label: 'Menunggu' },
          ] as const
        ).map((pill) => (
          <button
            key={pill.id}
            type="button"
            onClick={() => setStatusFilter(pill.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors min-h-[38px] ${
              statusFilter === pill.id
                ? 'bg-[#FF3030]/15 border-[#FF3030] text-white'
                : 'bg-[#151515] border-[#292929] text-[#A1A1AA] hover:text-white'
            }`}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {/* Side-by-Side Kategori & Tanggal Filters */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="relative">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter kategori pesanan"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-xs sm:text-sm text-white focus:outline-none focus:border-[#FF3030] min-h-[42px]"
          >
            <option value="ALL">Kategori: Semua</option>
            {availableCategoryNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Calendar className="w-3.5 h-3.5 text-[#A1A1AA] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value as 'ALL' | 'TODAY' | '7D' | '30D')}
            aria-label="Filter tanggal pesanan"
            className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#151515] border border-[#292929] text-xs sm:text-sm text-white focus:outline-none focus:border-[#FF3030] min-h-[42px]"
          >
            <option value="ALL">Tanggal: Semua</option>
            <option value="TODAY">Hari Ini</option>
            <option value="7D">7 Hari Terakhir</option>
            <option value="30D">30 Hari Terakhir</option>
          </select>
        </div>
      </div>

      {/* Account Lookup Callout */}
      <div className="rounded-2xl bg-[#151515] border border-[#FF3030]/30 px-4 py-3 flex items-center gap-3 text-xs sm:text-sm">
        <AlertCircle className="w-4 h-4 text-[#FF3030] shrink-0" />
        <p className="text-[#E4E4E7] leading-snug flex-1">
          Tidak dapat menemukan pesanan? Cek email akun yang digunakan.{' '}
          <button
            type="button"
            onClick={() => (user ? onNavigate('tracking') : onLoginGoogle())}
            className="font-semibold text-[#FF3030] hover:underline ml-1"
          >
            {user ? 'Lacak ID Pesanan' : 'Masuk / Ganti Akun'}
          </button>
        </p>
      </div>

      {/* Empty State / Auth Prompt */}
      {!user && sessions.length === 0 ? (
        <div className="razent-card rounded-2xl p-8 sm:p-10 text-center space-y-4">
          <Package className="w-10 h-10 text-[#FF3030] mx-auto" />
          <div className="space-y-1.5">
            <h2 className="text-lg font-semibold text-white">Masuk untuk Melihat Pesanan Anda</h2>
            <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
              Riwayat pesanan disinkronkan secara aman dengan akun Gmail Anda, atau lacak langsung menggunakan ID Transaksi.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={onLoginGoogle}
              className="px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 min-h-[44px]"
            >
              <LogIn className="w-4 h-4" />
              <span>Masuk dengan Google</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tracking')}
              className="px-5 py-2.5 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs sm:text-sm font-medium min-h-[44px]"
            >
              Lacak ID Pesanan
            </button>
          </div>
        </div>
      ) : filteredSessions.length === 0 ? (
        <div className="razent-card rounded-2xl p-10 text-center space-y-3">
          <Clock className="w-9 h-9 text-[#A1A1AA] mx-auto" />
          <h2 className="text-base font-semibold text-white">
            {sessions.length === 0 ? 'Belum Ada Pesanan' : 'Pesanan Tidak Ditemukan'}
          </h2>
          <p className="text-xs sm:text-sm text-[#A1A1AA] max-w-md mx-auto">
            {sessions.length === 0
              ? 'Semua transaksi yang Anda buat akan muncul di sini.'
              : 'Coba ubah filter status, kategori, tanggal, atau kata kunci pencarian.'}
          </p>
          {sessions.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('ALL');
                setCategoryFilter('ALL');
                setDateFilter('ALL');
              }}
              className="px-4 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[40px]"
            >
              Reset Filter
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('catalog')}
              className="px-4 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[40px]"
            >
              Lihat Produk
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredSessions.map((s) => {
            const firstItem = s.items[0];
            const thumb = resolveThumb(s);
            const prompt = getCardPrompt(s);
            const buyerDisplay = s.accountDetails?.split('\n')[0]?.trim() || s.buyerName;

            return (
              <article
                key={s.orderId}
                onClick={() => setDetailSession(s)}
                className="razent-card hover:border-[#FF3030]/60 rounded-2xl overflow-hidden cursor-pointer transition-colors"
              >
                {/* Red Header Bar */}
                <div className="bg-[#B51220] px-3.5 sm:px-4 py-2 flex items-center justify-between gap-3 text-white">
                  <span className="text-xs font-semibold truncate">
                    {firstItem?.categoryName || 'Produk Digital'}
                  </span>
                  <span className="font-mono-tabular text-[11px] text-white/90 whitespace-nowrap shrink-0">
                    {formatCardDate(s.createdAtIso)}
                  </span>
                </div>

                {/* Buyer Row + Status Badge */}
                <div className="px-3.5 sm:px-4 pt-2.5 pb-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-5 h-5 rounded-full bg-[#090909] border border-[#292929] flex items-center justify-center shrink-0">
                      <User className="w-3 h-3 text-[#A1A1AA]" />
                    </div>
                    <span className="text-xs font-medium text-[#D4D4D8] truncate">
                      {buyerDisplay}
                    </span>
                  </div>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 ${getOrderStatusTone(
                      s.status
                    )}`}
                  >
                    {getOrderStatusLabel(s.status)}
                  </span>
                </div>

                {/* Product Row (SafeThumb + Clear Hierarchy + Price & Payment Status) */}
                <div className="px-3.5 sm:px-4 py-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-[#090909] border border-[#292929] shrink-0 flex items-center justify-center">
                      <SafeThumb
                        src={thumb}
                        alt={firstItem?.productName || s.orderId}
                        className="w-full h-full object-cover"
                        iconClassName="w-5 h-5 text-[#FF3030]"
                      />
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[10px] sm:text-[11px] uppercase tracking-wider text-[#A1A1AA] truncate">
                        {firstItem?.categoryName || 'ORDER'}
                        {s.items.length > 1 ? ` · +${s.items.length - 1} item` : ''}
                      </p>
                      <h3 className="text-sm font-semibold text-white truncate">
                        {firstItem ? `${firstItem.quantity}× ${firstItem.productName}` : s.orderId}
                      </h3>
                      <p className="font-mono-tabular text-[11px] text-[#A1A1AA] truncate">
                        {s.orderId}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <p className="font-mono-tabular text-sm sm:text-base font-bold text-white">
                      {formatIDR(s.totalAmount)}
                    </p>
                    <p className={`text-[11px] font-medium ${getPaymentStatusTone(s.paymentStatus)}`}>
                      {getPaymentStatusLabel(s.paymentStatus)}
                    </p>
                  </div>
                </div>

                {/* Dashed Divider + Contextual Info & Action Button */}
                <div className="mx-3.5 sm:mx-4 border-t border-dashed border-[#292929] py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0 text-xs text-[#A1A1AA]">
                    <Star className="w-3.5 h-3.5 text-[#FF3030] shrink-0" />
                    <span className="line-clamp-2">{prompt.text}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (s.status === 'WAITING_PAYMENT') {
                        onOpenOrder(s);
                      } else if (s.status === 'DELIVERED' || s.status === 'COMPLETED') {
                        setReviewSession(s);
                      } else {
                        setDetailSession(s);
                      }
                    }}
                    className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 min-h-[38px] transition-colors ${
                      s.status === 'WAITING_PAYMENT' ||
                      s.status === 'DELIVERED' ||
                      s.status === 'COMPLETED'
                        ? 'bg-[#FF3030] hover:bg-[#B51220] text-white'
                        : 'bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white'
                    }`}
                  >
                    {prompt.actionLabel}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Order Detail Modal */}
      {detailSession ? (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="razent-card-elevated rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 my-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono-tabular text-xs text-[#FF3030] font-semibold">
                  {detailSession.orderId}
                </p>
                <h2 className="text-lg font-bold text-white mt-0.5">Detail Pesanan</h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  {formatDateTime(detailSession.createdAtIso)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailSession(null)}
                aria-label="Tutup detail pesanan"
                className="p-2 rounded-xl bg-[#090909] border border-[#292929] text-[#A1A1AA] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`px-2.5 py-1 rounded-lg border text-xs font-semibold ${getOrderStatusTone(
                  detailSession.status
                )}`}
              >
                {getOrderStatusLabel(detailSession.status)}
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-[#090909] border border-[#292929] text-xs text-[#A1A1AA]">
                Pembayaran:{' '}
                <span className={getPaymentStatusTone(detailSession.paymentStatus)}>
                  {getPaymentStatusLabel(detailSession.paymentStatus)}
                </span>
              </span>
            </div>

            <div className="bg-[#090909] border border-[#292929] rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between gap-2">
                <span className="text-[#A1A1AA]">Pembeli</span>
                <span className="text-white font-medium text-right">{detailSession.buyerName}</span>
              </div>
              {detailSession.buyerEmail ? (
                <div className="flex justify-between gap-2">
                  <span className="text-[#A1A1AA]">Email</span>
                  <span className="text-white text-right break-all">{detailSession.buyerEmail}</span>
                </div>
              ) : null}
              {detailSession.buyerPhone ? (
                <div className="flex justify-between gap-2">
                  <span className="text-[#A1A1AA]">WhatsApp</span>
                  <span className="font-mono-tabular text-white">{detailSession.buyerPhone}</span>
                </div>
              ) : null}
              {detailSession.accountDetails ? (
                <div className="pt-2 border-t border-[#292929] space-y-1">
                  <span className="text-[#A1A1AA] block">Detail Akun / Pesanan</span>
                  <p className="text-white whitespace-pre-wrap">{detailSession.accountDetails}</p>
                </div>
              ) : null}
            </div>

            <div className="bg-[#090909] border border-[#292929] rounded-xl p-3.5 space-y-2 text-xs">
              {detailSession.items.map((it, idx) => (
                <div key={idx} className="flex items-center justify-between gap-3">
                  <span className="text-white">
                    {it.productName} × {it.quantity}
                  </span>
                  <span className="font-mono-tabular text-white shrink-0">
                    {formatIDR(it.subtotal)}
                  </span>
                </div>
              ))}
              <div className="border-t border-[#292929] pt-2 flex items-center justify-between text-sm font-bold">
                <span className="text-white">Total Pembayaran</span>
                <span className="font-mono-tabular text-[#FF3030]">
                  {formatIDR(detailSession.totalAmount)}
                </span>
              </div>
            </div>

            {detailSession.adminNotes ? (
              <div className="rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/30 p-3 text-xs text-white">
                <span className="font-semibold text-[#FF3030] block mb-0.5">Catatan Admin:</span>
                {detailSession.adminNotes}
              </div>
            ) : null}

            {detailSession.proofUrl ? (
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#A1A1AA]">Bukti Pembayaran</p>
                <button
                  type="button"
                  onClick={() => setProofZoomUrl(detailSession.proofUrl || '')}
                  className="block w-full rounded-xl overflow-hidden border border-[#292929] bg-[#090909] max-h-48"
                >
                  <SafeThumb
                    src={detailSession.proofUrl}
                    alt={`Bukti ${detailSession.orderId}`}
                    className="w-full max-h-48 object-contain"
                  />
                </button>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2 pt-1">
              {detailSession.status === 'WAITING_PAYMENT' || detailSession.status === 'REJECTED' ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailSession;
                    setDetailSession(null);
                    onOpenOrder(target);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[42px]"
                >
                  {detailSession.status === 'REJECTED' ? 'Upload Ulang Bukti QRIS' : 'Bayar QRIS & Upload Bukti'}
                </button>
              ) : null}
              {detailSession.status === 'DELIVERED' || detailSession.status === 'COMPLETED' ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailSession;
                    setDetailSession(null);
                    setReviewSession(target);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[42px]"
                >
                  Tulis Ulasan
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => {
                  setDetailSession(null);
                  onNavigate('support');
                }}
                className="py-2.5 px-4 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs font-medium min-h-[42px]"
              >
                Bantuan
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {proofZoomUrl ? (
        <div
          onClick={() => setProofZoomUrl('')}
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <img
            src={proofZoomUrl}
            alt="Bukti pembayaran diperbesar"
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
          />
        </div>
      ) : null}

      {reviewSession ? (
        <SubmitReviewModal
          initialOrderId={reviewSession.orderId}
          initialPhoneLast4={reviewSession.buyerPhoneLast4}
          onClose={() => setReviewSession(null)}
          onSuccess={() => {
            setReviewSession(null);
            onNotify('success', 'Terima Kasih!', 'Ulasan terverifikasi Anda telah diterbitkan.');
          }}
        />
      ) : null}
    </div>
  );
}

export function SupportPage({ settings }: { settings: PublicSettings }) {
  const cleanWa = settings.supportWhatsapp.replace(/\D/g, '');
  const faqs = [
    {
      q: 'Bagaimana proses pembayaran manual QRIS?',
      a: 'Setelah membuat pesanan, scan kode QRIS resmi toko pada halaman pembayaran, transfer nominal yang tertera, lalu unggah foto bukti transfer berformat JPG/PNG. Admin akan memverifikasi mutasi secara manual.',
    },
    {
      q: 'Berapa lama verifikasi bukti pembayaran?',
      a: `Umumnya 5 hingga 20 menit pada jam operasional toko (${settings.supportHours}). Status pesanan dapat dipantau secara real-time di halaman Lacak Pesanan.`,
    },
    {
      q: 'Mengapa saya harus memasukkan 4 digit terakhir WhatsApp saat melacak pesanan?',
      a: 'Langkah verifikasi ini menjaga privasi data pembeli agar pihak lain tidak dapat mengakses status maupun detail pesanan Anda hanya dengan menebak ID transaksi.',
    },
  ];

  return (
    <div className="space-y-8 max-w-4xl mx-auto">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Chat & Bantuan</h1>
        <p className="text-xs sm:text-sm text-[#A1A1AA] mt-1">
          Hubungi tim {settings.storeName} jika mengalami kendala pembayaran atau membutuhkan bantuan verifikasi pesanan.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="razent-card rounded-2xl p-5 space-y-2">
          <Clock className="w-5 h-5 text-[#FF3030]" />
          <h2 className="text-sm font-semibold text-white">Jam Operasional</h2>
          <p className="text-sm text-[#A1A1AA]">{settings.supportHours}</p>
        </div>

        <div className="razent-card rounded-2xl p-5 space-y-2">
          <Mail className="w-5 h-5 text-[#FF3030]" />
          <h2 className="text-sm font-semibold text-white">Email Resmi</h2>
          <p className="text-sm text-[#A1A1AA] break-all">{settings.supportEmail}</p>
        </div>

        <div className="razent-card rounded-2xl p-5 space-y-2">
          <MessageCircle className="w-5 h-5 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">WhatsApp Admin</h2>
          {cleanWa ? (
            <a
              href={`https://wa.me/${cleanWa}?text=${encodeURIComponent(
                'Halo Admin RAZENT.ID, saya membutuhkan bantuan terkait pesanan.'
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-4"
            >
              <span>Chat WhatsApp Support</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <p className="text-xs text-[#A1A1AA]">Nomor WhatsApp bantuan belum diatur oleh Admin.</p>
          )}
        </div>
      </div>

      <div className="razent-card rounded-2xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          <HelpCircle className="w-5 h-5 text-[#FF3030]" />
          <h2 className="text-lg font-semibold text-white">Pertanyaan Umum</h2>
        </div>
        <div className="divide-y divide-[#292929]">
          {faqs.map((item, idx) => (
            <div key={idx} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
              <h3 className="text-sm font-semibold text-white">{item.q}</h3>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="razent-card rounded-2xl p-5 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-[#FF3030] shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-[#A1A1AA] leading-relaxed">
          Demi keamanan, jangan pernah membagikan kata sandi email pribadi atau kode OTP akun Anda
          di luar instruksi resmi pesanan. Semua konfirmasi pembayaran hanya dilakukan melalui
          halaman Pembayaran RAZENT.ID.
        </p>
      </div>
    </div>
  );
}

export function ProfilePage({
  user,
  authReady,
  isAdmin,
  userProfile,
  onLoginGoogle,
  onLogout,
  onSaveProfile,
  onNavigate,
}: {
  user: FirebaseUser | null;
  authReady: boolean;
  isAdmin: boolean;
  userProfile: UserProfile | null;
  onLoginGoogle: () => void;
  onLogout: () => void;
  onSaveProfile: (displayName: string, whatsapp: string) => Promise<void>;
  onNavigate: (page: AppPage) => void;
}) {
  const [displayName, setDisplayName] = useState(
    userProfile?.displayName || user?.displayName || ''
  );
  const [whatsapp, setWhatsapp] = useState(userProfile?.whatsapp || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDisplayName(userProfile?.displayName || user?.displayName || '');
    setWhatsapp(userProfile?.whatsapp || '');
  }, [user, userProfile]);

  if (!authReady) {
    return (
      <div className="razent-card rounded-2xl p-10 text-center max-w-md mx-auto">
        <p className="text-sm text-[#A1A1AA]">Memeriksa status akun...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="razent-card rounded-2xl p-7 sm:p-10 max-w-md mx-auto text-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-[#FF3030]/10 border border-[#FF3030]/30 text-[#FF3030] flex items-center justify-center mx-auto">
          <User className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-white">Masuk ke RAZENT.ID</h1>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Login dengan akun Google / Gmail untuk menyimpan keranjang belanja, mempercepat checkout,
            dan memantau riwayat transaksi Anda secara real-time.
          </p>
        </div>
        <button
          type="button"
          onClick={onLoginGoogle}
          className="w-full py-3.5 px-5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold inline-flex items-center justify-center gap-2 min-h-[48px] transition-colors"
        >
          <LogIn className="w-4 h-4" />
          <span>Masuk dengan Google</span>
        </button>
      </div>
    );
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onSaveProfile(displayName, whatsapp);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-8">
      <div className="razent-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt={user.displayName || 'Profil'}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-full object-cover border border-[#292929] shrink-0"
            />
          ) : (
            <div className="w-14 h-14 rounded-full bg-[#FF3030]/15 text-[#FF3030] flex items-center justify-center shrink-0">
              <User className="w-7 h-7" />
            </div>
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-xl font-bold text-white truncate">
                {userProfile?.displayName || user.displayName || 'Pengguna RAZENT.ID'}
              </h1>
              {isAdmin ? (
                <span className="px-2 py-0.5 rounded-md bg-[#FF3030] text-white text-[11px] font-bold">
                  ADMIN
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-md bg-[#090909] border border-[#292929] text-[#A1A1AA] text-[11px] font-medium">
                  USER
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-[#A1A1AA] truncate">{user.email}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {isAdmin ? (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="px-4 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold inline-flex items-center gap-1.5 min-h-[42px]"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Dashboard Admin</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2.5 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-[#A1A1AA] hover:text-white text-xs font-medium inline-flex items-center gap-1.5 min-h-[42px]"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      {/* Edit Profile Info */}
      <form onSubmit={(e) => void handleSubmit(e)} className="razent-card rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Pengaturan Profil Pembeli</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#A1A1AA]">Nama Tampilan</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={100}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none min-h-[44px]"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#A1A1AA]">Nomor WhatsApp</label>
            <input
              type="tel"
              maxLength={30}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="081234567890"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none min-h-[44px]"
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px]"
        >
          {saving ? 'Menyimpan...' : 'Simpan Profil'}
        </button>
      </form>

      {/* Quick User Menu: Riwayat Pesanan, Bantuan, Lacak, Dashboard Admin (Admin Only) */}
      <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'} gap-3.5`}>
        <button
          type="button"
          onClick={() => onNavigate('history')}
          className="razent-card hover:border-[#FF3030]/60 rounded-2xl p-4 text-left space-y-1 transition-colors"
        >
          <p className="text-sm font-semibold text-white">Riwayat Pesanan</p>
          <p className="text-xs text-[#A1A1AA]">Lihat semua pesanan akun Anda</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('tracking')}
          className="razent-card hover:border-[#FF3030]/60 rounded-2xl p-4 text-left space-y-1 transition-colors"
        >
          <p className="text-sm font-semibold text-white">Lacak Pesanan</p>
          <p className="text-xs text-[#A1A1AA]">Pantau progres dengan ID Transaksi</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('support')}
          className="razent-card hover:border-[#FF3030]/60 rounded-2xl p-4 text-left space-y-1 transition-colors"
        >
          <p className="text-sm font-semibold text-white">Bantuan</p>
          <p className="text-xs text-[#A1A1AA]">Kontak admin WhatsApp & FAQ</p>
        </button>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="razent-card border-[#FF3030]/40 hover:border-[#FF3030] rounded-2xl p-4 text-left space-y-1 transition-colors"
          >
            <p className="text-sm font-semibold text-[#FF3030]">Dashboard Admin</p>
            <p className="text-xs text-[#A1A1AA]">Kelola produk, stok & verifikasi QRIS</p>
          </button>
        ) : null}
      </div>
    </div>
  );
}
