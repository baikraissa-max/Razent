import type { Category, HeroBannerSlide, PublicSettings } from '../types';

export const HERO_SHOWCASE_IMAGE = '/src/assets/images/hero_gaming_showcase_1796618706283.jpg';
export const DEFAULT_BRAND_LOGO = '/assets/aistudio/Screenshot_20261208_050129_Claude_289e8702.jpg';

export const DEFAULT_HERO_SLIDES: HeroBannerSlide[] = [
  {
    id: 'welcome',
    imageUrl: '/hero-razent-v4.svg',
    topRibbon: 'RAZENT.ID · MARKETPLACE DIGITAL TERPERCAYA',
    title: 'Welcome to Razent id',
    subtitle: 'Akun Game Terkurasi, Top Up Cepat & Nomor Virtual',
    bottomRibbon: 'AKUN GAME · TOP UP · NOMOR VIRTUAL · QRIS RESMI',
  },
  {
    id: 'akun-game',
    imageUrl: '',
    topRibbon: 'KATALOG AKUN GAME PILIHAN',
    title: 'Akun Game',
    subtitle: 'Pilih akun MLBB, Free Fire, Robux dan game lainnya.',
    bottomRibbon: 'STOK TERVERIFIKASI · PROSES AMAN · RAZENT.ID',
  },
  {
    id: 'top-up',
    imageUrl: '',
    topRibbon: 'LAYANAN PENGISIAN RESMI',
    title: 'Top Up',
    subtitle: 'Layanan top up game, proses cepat dan aman.',
    bottomRibbon: 'DIAMOND · UC · ROBUX · TRANSAKSI TERPANTAU',
  },
  {
    id: 'nomor-virtual',
    imageUrl: '',
    topRibbon: 'VERIFIKASI OTP & LAYANAN DIGITAL',
    title: 'Nomor Virtual',
    subtitle: 'Verifikasi pembayaran QRIS terpusat.',
    bottomRibbon: 'PEMBAYARAN QRIS MANUAL · VERIFIKASI ADMIN RESMI',
  },
];

export const DEFAULT_WHATSAPP_TEMPLATE = [
  'RAZENT.ID — PESANAN BARU',
  '',
  'ID Transaksi: {orderId}',
  'Nama Buyer: {buyerName}',
  'Nomor WhatsApp: {buyerPhone}',
  'Produk: {productSummary}',
  'Total: {totalAmount}',
  'Metode: QRIS Manual',
  'Status: MENUNGGU VERIFIKASI',
  'Waktu: {orderTime}',
].join('\n');

export const DEFAULT_PUBLIC_SETTINGS: PublicSettings = {
  storeName: 'RAZENT.ID',
  tagline: 'Marketplace Akun Game & Produk Digital.',
  logoUrl: DEFAULT_BRAND_LOGO,
  logoSize: 'md',
  showLogo: true,
  heroTitle: 'Marketplace Akun Game & Produk Digital',
  heroSubtitle:
    'Transaksi cepat dan aman untuk akun game pilihan, layanan top up, serta nomor virtual dengan verifikasi QRIS terpusat.',
  heroImageUrl: '/hero-razent-v4.svg',
  heroSlides: DEFAULT_HERO_SLIDES,
  announcementText: '',
  supportWhatsapp: '',
  supportEmail: 'support@razent.id',
  supportHours: '09:00 – 23:00 WIB',
  qrisEnabled: true,
  qrisImageUrl: '',
  qrisMerchantName: 'RAZENT.ID Official Store',
  qrisInstructions:
    'Scan kode QRIS di atas melalui e-wallet atau mobile banking Anda (GoPay, OVO, DANA, ShopeePay, BCA, Mandiri, BRI). Pastikan nominal transfer sesuai hingga digit terakhir lalu unggah bukti transfer JPG atau PNG.',
};

export const DEFAULT_CATEGORIES: Category[] = [
  {
    id: 'mobile-legends',
    name: 'Mobile Legends',
    slug: 'mobile-legends',
    description: 'Akun Mythic, skin collector, dan top up diamond resmi.',
    imageUrl: '/src/assets/images/cat_mobile_legends_1796618706824.jpg',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'free-fire',
    name: 'Free Fire',
    slug: 'free-fire',
    description: 'Akun old sultan, bundle langka, dan top up diamond cepat.',
    imageUrl: '/src/assets/images/cat_free_fire_1796618707641.jpg',
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'roblox',
    name: 'Roblox',
    slug: 'roblox',
    description: 'Robux gift card, gamepass, dan akun item terbatas.',
    imageUrl: '/src/assets/images/cat_roblox_1796618707400.jpg',
    sortOrder: 3,
    isActive: true,
  },
  {
    id: 'pubg-mobile',
    name: 'PUBG',
    slug: 'pubg',
    description: 'Akun Conqueror, outfit mythic, dan top up UC aman.',
    imageUrl: '/src/assets/images/cat_pubg_1796618707256.jpg',
    sortOrder: 4,
    isActive: true,
  },
  {
    id: 'akun-game',
    name: 'Akun Game',
    slug: 'akun-game',
    description: 'Valorant, Genshin Impact, eFootball, dan akun pilihan lain.',
    imageUrl: '/src/assets/images/hero_gaming_showcase_1796618706283.jpg',
    sortOrder: 5,
    isActive: true,
  },
  {
    id: 'top-up',
    name: 'Top Up',
    slug: 'top-up',
    description: 'Layanan pengisian mata uang game cepat dengan verifikasi QRIS.',
    imageUrl: '/src/assets/images/cat_nokos_topup_1796618708435.jpg',
    sortOrder: 6,
    isActive: true,
  },
  {
    id: 'nokos',
    name: 'Nokos',
    slug: 'nokos',
    description: 'Nomor virtual OTP siap pakai untuk verifikasi akun game & aplikasi.',
    imageUrl: '/src/assets/images/cat_nokos_topup_1796618708435.jpg',
    sortOrder: 7,
    isActive: true,
  },
  {
    id: 'produk-digital-lainnya',
    name: 'Produk Digital Lainnya',
    slug: 'produk-digital-lainnya',
    description: 'Voucher game, langganan digital, dan layanan utilitas gaming.',
    imageUrl: '/src/assets/images/hero_gaming_showcase_1796618706283.jpg',
    sortOrder: 8,
    isActive: true,
  },
];
