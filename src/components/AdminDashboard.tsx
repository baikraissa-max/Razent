import { useEffect, useMemo, useRef, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  Activity,
  BarChart3,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  Edit3,
  ExternalLink,
  FolderKanban,
  Globe,
  Layers,
  LogIn,
  LogOut,
  MessageCircle,
  Package,
  Plus,
  QrCode,
  Receipt,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import type {
  AdminLog,
  AdminNotification,
  Category,
  HeroBannerSlide,
  OrderRecord,
  OrderStatus,
  PaymentProofRecord,
  PaymentStatus,
  PrivateSettings,
  Product,
  ProductType,
  PublicSettings,
  UserProfile,
} from '../types';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import { compressImageForUpload, safeFetchJson } from '../lib/http';
import {
  DEFAULT_BRAND_LOGO,
  DEFAULT_CATEGORIES,
  DEFAULT_HERO_SLIDES,
  DEFAULT_WHATSAPP_TEMPLATE,
  HERO_SHOWCASE_IMAGE,
} from '../lib/demoData';
import { VectorBannerSlide } from './HeroBannerCarousel';
import {
  formatDateTime,
  formatIDR,
  getOrderStatusLabel,
  getOrderStatusTone,
  getPaymentStatusLabel,
  getWhatsappStatusLabel,
  slugify,
  toDateObj,
} from '../lib/format';

type AdminTab =
  | 'dashboard'
  | 'products'
  | 'categories'
  | 'stock'
  | 'orders'
  | 'verification'
  | 'customers'
  | 'history'
  | 'qris'
  | 'whatsapp'
  | 'website';

function resolveAdminBannerSlides(ps: PublicSettings): HeroBannerSlide[] {
  if (Array.isArray(ps.heroSlides) && ps.heroSlides.length > 0) {
    return ps.heroSlides.map((s, idx) => {
      const def = DEFAULT_HERO_SLIDES[idx] || DEFAULT_HERO_SLIDES[0];
      return {
        id: s.id || def.id,
        imageUrl: typeof s.imageUrl === 'string' ? s.imageUrl : def.imageUrl,
        topRibbon: s.topRibbon || def.topRibbon,
        title: s.title || def.title,
        subtitle: s.subtitle || def.subtitle,
        bottomRibbon: s.bottomRibbon || def.bottomRibbon,
      };
    });
  }
  const legacyUrl = ps.heroImageUrl?.trim() || '';
  const firstImg =
    legacyUrl && legacyUrl !== HERO_SHOWCASE_IMAGE ? legacyUrl : '/hero-razent-v4.svg';
  return DEFAULT_HERO_SLIDES.map((s, idx) =>
    idx === 0 ? { ...s, imageUrl: firstImg } : { ...s }
  );
}

export function AdminDashboard({
  user,
  authReady,
  isAdminUser,
  categories,
  products,
  publicSettings,
  onLoginGoogle,
  onLogout,
  onRequestConfirm,
  onNotify,
}: {
  user: FirebaseUser | null;
  authReady: boolean;
  isAdminUser: boolean;
  categories: Category[];
  products: Product[];
  publicSettings: PublicSettings;
  onLoginGoogle: () => void;
  onLogout: () => void;
  onRequestConfirm: (opts: {
    title: string;
    description: string;
    confirmLabel: string;
    tone?: 'primary' | 'danger';
    onConfirm: () => Promise<void>;
  }) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [proofs, setProofs] = useState<PaymentProofRecord[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminLog[]>([]);
  const [privateSettings, setPrivateSettings] = useState<PrivateSettings>({
    adminNotifyWhatsapp: '',
    autoNotifyOnProof: true,
    whatsappTemplate: DEFAULT_WHATSAPP_TEMPLATE,
  });

  const [waServerStatus, setWaServerStatus] = useState<{
    configured: boolean;
    tokenSet: boolean;
    phoneIdSet: boolean;
    adminPhoneSet: boolean;
    adminPhoneMasked: string;
    apiVersion: string;
  } | null>(null);

  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [orderSearch, setOrderSearch] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [stockFilter, setStockFilter] = useState<'ALL' | 'LOW' | 'OUT'>('ALL');
  const [lightboxUrl, setLightboxUrl] = useState<string>('');
  const [adminNotesDraft, setAdminNotesDraft] = useState('');

  // Product Form State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [pName, setPName] = useState('');
  const [pCatId, setPCatId] = useState('');
  const [pType, setPType] = useState<ProductType>('account');
  const [pPrice, setPPrice] = useState('50000');
  const [pStock, setPStock] = useState('1');
  const [pAvailable, setPAvailable] = useState(true);
  const [pImageUrl, setPImageUrl] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pDetails, setPDetails] = useState('');
  const [pExtraText, setPExtraText] = useState('Region: Indonesia\nEstimasi: 5-15 Menit');
  const [pRequiredText, setPRequiredText] = useState('User ID & Server / Detail Akun');
  const [savingProduct, setSavingProduct] = useState(false);

  // Category Form State
  const [showCatForm, setShowCatForm] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [cName, setCName] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cImageUrl, setCImageUrl] = useState('/src/assets/images/hero_gaming_showcase_1796618706283.jpg');
  const [cSort, setCSort] = useState('1');
  const [cActive, setCActive] = useState(true);
  const [savingCat, setSavingCat] = useState(false);

  // QRIS, WhatsApp & Website Settings Form State
  const [qrisEnabled, setQrisEnabled] = useState(publicSettings.qrisEnabled);
  const [qrisImageUrl, setQrisImageUrl] = useState(publicSettings.qrisImageUrl);
  const [qrisMerchantName, setQrisMerchantName] = useState(publicSettings.qrisMerchantName);
  const [qrisInstructions, setQrisInstructions] = useState(publicSettings.qrisInstructions);

  const [storeName, setStoreName] = useState(publicSettings.storeName);
  const [tagline, setTagline] = useState(publicSettings.tagline);
  const [logoUrl, setLogoUrl] = useState(publicSettings.logoUrl || DEFAULT_BRAND_LOGO);
  const [logoSize, setLogoSize] = useState<'sm' | 'md' | 'lg'>(publicSettings.logoSize || 'md');
  const [showLogo, setShowLogo] = useState(publicSettings.showLogo !== false);
  const [heroTitle, setHeroTitle] = useState(
    publicSettings.heroTitle || 'Marketplace Akun Game & Produk Digital'
  );
  const [heroSubtitle, setHeroSubtitle] = useState(publicSettings.heroSubtitle || '');
  const [heroSlides, setHeroSlides] = useState<HeroBannerSlide[]>(() =>
    resolveAdminBannerSlides(publicSettings)
  );
  const [activeBannerSlideIdx, setActiveBannerSlideIdx] = useState(0);
  const [announcementText, setAnnouncementText] = useState(publicSettings.announcementText || '');
  const [supportWhatsapp, setSupportWhatsapp] = useState(publicSettings.supportWhatsapp);
  const [supportEmail, setSupportEmail] = useState(publicSettings.supportEmail);
  const [supportHours, setSupportHours] = useState(publicSettings.supportHours);

  const [adminNotifyWa, setAdminNotifyWa] = useState('');
  const [autoNotifyOnProof, setAutoNotifyOnProof] = useState(true);
  const [whatsappTemplate, setWhatsappTemplate] = useState(DEFAULT_WHATSAPP_TEMPLATE);
  const [savingSettings, setSavingSettings] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<string | null>(null);

  const qrisFileRef = useRef<HTMLInputElement | null>(null);
  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const heroFileRef = useRef<HTMLInputElement | null>(null);
  const productFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setQrisEnabled(publicSettings.qrisEnabled);
    setQrisImageUrl(publicSettings.qrisImageUrl);
    setQrisMerchantName(publicSettings.qrisMerchantName);
    setQrisInstructions(publicSettings.qrisInstructions);
    setStoreName(publicSettings.storeName);
    setTagline(publicSettings.tagline);
    setLogoUrl(publicSettings.logoUrl || DEFAULT_BRAND_LOGO);
    setLogoSize(publicSettings.logoSize || 'md');
    setShowLogo(publicSettings.showLogo !== false);
    setHeroTitle(publicSettings.heroTitle || 'Marketplace Akun Game & Produk Digital');
    setHeroSubtitle(publicSettings.heroSubtitle || '');
    setHeroSlides(resolveAdminBannerSlides(publicSettings));
    setAnnouncementText(publicSettings.announcementText || '');
    setSupportWhatsapp(publicSettings.supportWhatsapp);
    setSupportEmail(publicSettings.supportEmail);
    setSupportHours(publicSettings.supportHours);
  }, [publicSettings]);

  // Admin-only Firestore subscriptions (strictly mounted ONLY after verified Admin auth)
  useEffect(() => {
    if (!authReady || !isAdminUser || !user) return;

    const ordersQuery = query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(120));
    const unsubOrders = onSnapshot(
      ordersQuery,
      (snap) => {
        setOrders(snap.docs.map((d) => d.data() as OrderRecord));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders')
    );

    const proofsQuery = query(
      collection(db, 'payment_proofs'),
      orderBy('uploadedAt', 'desc'),
      limit(100)
    );
    const unsubProofs = onSnapshot(
      proofsQuery,
      (snap) => {
        setProofs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PaymentProofRecord, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'payment_proofs')
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        setNotifications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminNotification, 'id'>) }))
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const usersQuery = query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100));
    const unsubUsers = onSnapshot(
      usersQuery,
      (snap) => {
        setCustomers(snap.docs.map((d) => d.data() as UserProfile));
      },
      () => {
        // Collection may be empty initially
      }
    );

    const logsQuery = query(collection(db, 'admin_logs'), orderBy('createdAt', 'desc'), limit(40));
    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        setAdminLogs(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminLog, 'id'>) }))
        );
      },
      () => {
        // Collection may be empty initially
      }
    );

    void (async () => {
      try {
        const privSnap = await getDoc(doc(db, 'admin_settings', 'private'));
        if (privSnap.exists()) {
          const data = privSnap.data() as PrivateSettings;
          setPrivateSettings(data);
          setAdminNotifyWa(data.adminNotifyWhatsapp || '');
          setAutoNotifyOnProof(Boolean(data.autoNotifyOnProof));
          setWhatsappTemplate(data.whatsappTemplate || DEFAULT_WHATSAPP_TEMPLATE);
        }
      } catch {
        // Not created yet
      }
      try {
        const idToken = await user.getIdToken();
        const res = await safeFetchJson<{
          configured: boolean;
          tokenSet: boolean;
          phoneIdSet: boolean;
          adminPhoneSet: boolean;
          adminPhoneMasked: string;
          apiVersion: string;
        }>('/api/admin/whatsapp-status', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (res.ok && res.data) {
          setWaServerStatus(res.data);
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      unsubOrders();
      unsubProofs();
      unsubNotifs();
      unsubUsers();
      unsubLogs();
    };
  }, [authReady, isAdminUser, user]);

  const writeAdminLog = async (action: string, target: string, detail: string) => {
    if (!user?.email) return;
    try {
      await addDoc(collection(db, 'admin_logs'), {
        action: action.slice(0, 80),
        target: target.slice(0, 120),
        detail: detail.slice(0, 400),
        adminEmail: user.email,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking audit log
    }
  };

  // Real 7-Day Revenue Aggregation (Strict real data — zero fabricated points)
  const dailyRevenueSeries = useMemo(() => {
    const days: Array<{ key: string; label: string; total: number; count: number }> = [];
    const now = new Date();
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
      days.push({ key, label, total: 0, count: 0 });
    }
    const dayMap = new Map(days.map((d) => [d.key, d]));
    for (const o of orders) {
      if (!['PAID', 'PROCESSING', 'DELIVERED', 'COMPLETED'].includes(o.status)) continue;
      const dt = toDateObj(o.createdAt);
      if (!dt) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
      const bucket = dayMap.get(key);
      if (bucket) {
        bucket.total += o.totalAmount;
        bucket.count += 1;
      }
    }
    return days;
  }, [orders]);

  // Customer directory merged cleanly from /users and order records
  const mergedCustomers = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        email: string;
        whatsapp: string;
        photoUrl: string;
        orderCount: number;
        totalSpend: number;
        isRegistered: boolean;
        joinedAt: unknown;
      }
    >();

    for (const u of customers) {
      const emailKey = (u.email || u.uid).toLowerCase();
      map.set(emailKey, {
        key: u.uid,
        name: u.displayName || 'Pengguna Google',
        email: u.email,
        whatsapp: u.whatsapp || '-',
        photoUrl: u.photoUrl || '',
        orderCount: 0,
        totalSpend: 0,
        isRegistered: true,
        joinedAt: u.createdAt,
      });
    }

    for (const o of orders) {
      const emailKey = (o.buyerEmail || o.buyerPhone || o.orderId).toLowerCase();
      const existing = map.get(emailKey);
      const isPaidOrder = ['PAID', 'PROCESSING', 'DELIVERED', 'COMPLETED'].includes(o.status);
      if (existing) {
        existing.orderCount += 1;
        if (isPaidOrder) existing.totalSpend += o.totalAmount;
        if (existing.whatsapp === '-' && o.buyerPhone) existing.whatsapp = o.buyerPhone;
      } else {
        map.set(emailKey, {
          key: emailKey,
          name: o.buyerName,
          email: o.buyerEmail || '-',
          whatsapp: o.buyerPhone,
          photoUrl: '',
          orderCount: 1,
          totalSpend: isPaidOrder ? o.totalAmount : 0,
          isRegistered: false,
          joinedAt: o.createdAt,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.totalSpend - a.totalSpend || b.orderCount - a.orderCount);
  }, [customers, orders]);

  const uploadAdminImage = async (file: File, folder: string): Promise<string> => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('Format gambar harus JPG, PNG, atau WEBP.');
    }
    if (file.size > 8 * 1024 * 1024) {
      throw new Error('Ukuran gambar mentah maksimal 8 MB.');
    }

    const uploadFile = await compressImageForUpload(file, {
      maxDimension: 1400,
      targetMaxBytes: 550 * 1024,
      allowWebp: true,
    });
    if (uploadFile.size > 4 * 1024 * 1024) {
      throw new Error('Ukuran gambar setelah kompresi melebihi batas 4 MB.');
    }

    if (user) {
      const idToken = await user.getIdToken();
      const form = new FormData();
      form.append('file', uploadFile);
      const res = await safeFetchJson<{ url?: string; error?: string }>('/api/admin/upload-asset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body: form,
      });
      if (res.ok && res.data?.url) {
        return res.data.url;
      }
      // If server upload returned an explicit client/server error and storage is unavailable, try storage fallback only on network/404
      if (res.status >= 400 && res.status !== 404) {
        throw new Error(res.error || res.data?.error || 'Gagal mengunggah aset gambar.');
      }
    }

    const cleanName = `${folder}-${Date.now()}-${uploadFile.name.replace(/[^a-zA-Z0-9._-]/g, '')}`;
    const storageRef = ref(storage, `store_assets/${folder}/${cleanName}`);
    await uploadBytes(storageRef, uploadFile, { contentType: uploadFile.type });
    return await getDownloadURL(storageRef);
  };

  const handleInitDefaultCategories = () => {
    onRequestConfirm({
      title: 'Inisialisasi 8 Kategori Utama ke Firestore?',
      description:
        'Menambahkan 8 kategori standar toko (Mobile Legends, Free Fire, Roblox, PUBG, Akun Game, Top Up, Nokos, Produk Digital Lainnya) ke database live.',
      confirmLabel: 'Simpan 8 Kategori',
      onConfirm: async () => {
        const batch = writeBatch(db);
        for (const cat of DEFAULT_CATEGORIES) {
          batch.set(doc(db, 'categories', cat.id), {
            name: cat.name,
            slug: cat.slug,
            description: cat.description,
            imageUrl: cat.imageUrl,
            sortOrder: cat.sortOrder,
            isActive: cat.isActive,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        try {
          await batch.commit();
          await writeAdminLog('INIT_CATEGORIES', 'Kategori', 'Menyimpan 8 kategori utama toko ke Firestore');
          onNotify('success', 'Kategori Utama Disimpan', '8 kategori toko siap digunakan untuk produk live.');
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, 'categories');
        }
      },
    });
  };

  const openNewProductForm = () => {
    setEditingProduct(null);
    setPName('');
    setPCatId(categories[0]?.id || 'mobile-legends');
    setPType('account');
    setPPrice('50000');
    setPStock('1');
    setPAvailable(true);
    setPImageUrl(categories[0]?.imageUrl || '/src/assets/images/hero_gaming_showcase_1796618706283.jpg');
    setPDesc('');
    setPDetails('');
    setPExtraText('Region: Indonesia\nEstimasi: 5-15 Menit');
    setPRequiredText('User ID & Server / Detail Akun');
    setShowProductForm(true);
  };

  const openEditProductForm = (p: Product) => {
    setEditingProduct(p);
    setPName(p.name);
    setPCatId(p.categoryId);
    setPType(p.productType);
    setPPrice(String(p.price));
    setPStock(String(p.stock));
    setPAvailable(p.isAvailable);
    setPImageUrl(p.imageUrl);
    setPDesc(p.description);
    setPDetails(p.details);
    setPExtraText(
      Object.entries(p.extraInfo || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n')
    );
    setPRequiredText((p.requiredFields || []).join('\n'));
    setShowProductForm(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const cat = categories.find((c) => c.id === pCatId) || DEFAULT_CATEGORIES[0];
    const priceNum = Math.max(1000, Math.round(Number(pPrice) || 0));
    const stockNum = Math.max(0, Math.round(Number(pStock) || 0));
    const extraInfo: Record<string, string> = {};
    for (const line of pExtraText.split('\n')) {
      const idx = line.indexOf(':');
      if (idx > 0) {
        const key = line.slice(0, idx).trim();
        const val = line.slice(idx + 1).trim();
        if (key && val) extraInfo[key] = val;
      }
    }
    const requiredFields = pRequiredText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);

    const id = editingProduct
      ? editingProduct.id
      : `${slugify(pName) || 'produk'}-${Date.now().toString(36)}`;

    setSavingProduct(true);
    try {
      const payload = {
        name: pName.trim().slice(0, 120),
        slug: slugify(pName) || id,
        categoryId: cat.id,
        categoryName: cat.name,
        productType: pType,
        price: priceNum,
        stock: stockNum,
        isAvailable: pAvailable,
        isDemo: false,
        imageUrl: pImageUrl.trim() || cat.imageUrl,
        description: pDesc.trim().slice(0, 2000),
        details: pDetails.trim().slice(0, 2000),
        extraInfo,
        requiredFields,
        updatedAt: serverTimestamp(),
      };
      if (editingProduct) {
        await updateDoc(doc(db, 'products', id), payload);
        await writeAdminLog('UPDATE_PRODUCT', id, `Memperbarui produk ${payload.name}`);
      } else {
        await setDoc(doc(db, 'products', id), {
          ...payload,
          soldCount: 0,
          createdAt: serverTimestamp(),
        });
        await writeAdminLog('CREATE_PRODUCT', id, `Menambah produk ${payload.name}`);
      }
      setShowProductForm(false);
      onNotify('success', editingProduct ? 'Produk Diperbarui' : 'Produk Ditambahkan');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${id}`);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleAdjustStock = async (product: Product, delta: number) => {
    const nextStock = Math.max(0, product.stock + delta);
    try {
      await updateDoc(doc(db, 'products', product.id), {
        stock: nextStock,
        isAvailable: nextStock > 0 ? product.isAvailable : false,
        updatedAt: serverTimestamp(),
      });
      await writeAdminLog('ADJUST_STOCK', product.id, `${product.name}: ${product.stock} -> ${nextStock}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleToggleProductAvailability = async (product: Product) => {
    try {
      await updateDoc(doc(db, 'products', product.id), {
        isAvailable: !product.isAvailable,
        updatedAt: serverTimestamp(),
      });
      await writeAdminLog(
        'TOGGLE_PRODUCT',
        product.id,
        `${product.name}: ${!product.isAvailable ? 'Tersedia' : 'Nonaktif'}`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleDeleteProduct = (product: Product) => {
    onRequestConfirm({
      title: 'Hapus Produk?',
      description: `Produk "${product.name}" akan dihapus permanen dari katalog.`,
      confirmLabel: 'Hapus Produk',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'products', product.id));
          await writeAdminLog('DELETE_PRODUCT', product.id, `Menghapus produk ${product.name}`);
          onNotify('success', 'Produk Dihapus');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
        }
      },
    });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = editingCat ? editingCat.id : slugify(cName) || `cat-${Date.now().toString(36)}`;
    setSavingCat(true);
    try {
      const payload = {
        name: cName.trim().slice(0, 64),
        slug: slugify(cName) || id,
        description: cDesc.trim().slice(0, 300),
        imageUrl: cImageUrl.trim() || '/src/assets/images/hero_gaming_showcase_1796618706283.jpg',
        sortOrder: Math.max(0, Number(cSort) || 1),
        isActive: cActive,
        updatedAt: serverTimestamp(),
      };
      if (editingCat) {
        await updateDoc(doc(db, 'categories', id), payload);
        await writeAdminLog('UPDATE_CATEGORY', id, `Memperbarui kategori ${payload.name}`);
      } else {
        await setDoc(doc(db, 'categories', id), {
          ...payload,
          createdAt: serverTimestamp(),
        });
        await writeAdminLog('CREATE_CATEGORY', id, `Menambah kategori ${payload.name}`);
      }
      setShowCatForm(false);
      onNotify('success', editingCat ? 'Kategori Diperbarui' : 'Kategori Ditambahkan');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = (cat: Category) => {
    onRequestConfirm({
      title: 'Hapus Kategori?',
      description: `Kategori "${cat.name}" akan dihapus dari daftar kategori toko.`,
      confirmLabel: 'Hapus Kategori',
      tone: 'danger',
      onConfirm: async () => {
        try {
          await deleteDoc(doc(db, 'categories', cat.id));
          await writeAdminLog('DELETE_CATEGORY', cat.id, `Menghapus kategori ${cat.name}`);
          onNotify('success', 'Kategori Dihapus');
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `categories/${cat.id}`);
        }
      },
    });
  };

  const updateOrderState = async (
    order: OrderRecord,
    nextStatus: OrderStatus,
    nextPaymentStatus: PaymentStatus,
    notes: string,
    decrementStock = false
  ) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.orderId), {
      status: nextStatus,
      paymentStatus: nextPaymentStatus,
      adminNotes: notes.slice(0, 500),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'order_tracking', order.orderId), {
      status: nextStatus,
      paymentStatus: nextPaymentStatus,
      updatedAt: serverTimestamp(),
    });

    const matchingProof = proofs.find((p) => p.orderId === order.orderId);
    if (matchingProof && (nextPaymentStatus === 'VERIFIED' || nextPaymentStatus === 'REJECTED')) {
      batch.update(doc(db, 'payment_proofs', matchingProof.id), {
        reviewStatus: nextPaymentStatus === 'VERIFIED' ? 'APPROVED' : 'REJECTED',
        reviewedBy: user?.email || 'admin',
        updatedAt: serverTimestamp(),
      });
    }

    if (decrementStock && order.paymentStatus !== 'VERIFIED') {
      for (const item of order.items) {
        const prod = products.find((p) => p.id === item.productId);
        if (prod) {
          const nextStock = Math.max(0, prod.stock - item.quantity);
          batch.update(doc(db, 'products', prod.id), {
            stock: increment(-Math.min(prod.stock, item.quantity)),
            soldCount: increment(item.quantity),
            isAvailable: nextStock > 0 ? prod.isAvailable : false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    try {
      await batch.commit();
      await writeAdminLog(
        'UPDATE_ORDER_STATUS',
        order.orderId,
        `${order.status} -> ${nextStatus}${notes ? ` (${notes.slice(0, 80)})` : ''}`
      );
      setSelectedOrder((prev) =>
        prev && prev.orderId === order.orderId
          ? { ...prev, status: nextStatus, paymentStatus: nextPaymentStatus, adminNotes: notes }
          : prev
      );
      onNotify('success', `Status ${order.orderId} diperbarui`, getOrderStatusLabel(nextStatus));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderId}`);
    }
  };

  const handleNotifyBuyerStatus = async (order: OrderRecord) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const summary = order.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ');
      const res = await safeFetchJson<{
        status?: string;
        manualWhatsappUrl?: string;
        error?: string;
      }>('/api/admin/notify-buyer-status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          orderId: order.orderId,
          buyerPhone: order.buyerPhone,
          status: getOrderStatusLabel(order.status),
          productSummary: summary,
          totalAmount: order.totalAmount,
        }),
      });
      if (res.ok && res.data?.status === 'SENT') {
        onNotify('success', 'Notifikasi Status Terkirim via WhatsApp Cloud API');
      } else {
        onNotify(
          'info',
          'WhatsApp API Belum Aktif — Gunakan Link Manual',
          res.error || res.data?.error
        );
      }
    } catch {
      onNotify('error', 'Gagal mengirim notifikasi status.');
    }
  };

  const saveAllSettings = async (logLabel: string) => {
    setSavingSettings(true);
    const sanitizedSlides: HeroBannerSlide[] = (
      heroSlides.length > 0 ? heroSlides : DEFAULT_HERO_SLIDES
    ).map((s, idx) => {
      const def = DEFAULT_HERO_SLIDES[idx] || DEFAULT_HERO_SLIDES[0];
      return {
        id: (s.id || def.id).trim().slice(0, 40),
        imageUrl: (s.imageUrl || '').trim().slice(0, 1000),
        topRibbon: (s.topRibbon || def.topRibbon).trim().slice(0, 80),
        title: (s.title || def.title).trim().slice(0, 60),
        subtitle: (s.subtitle || def.subtitle).trim().slice(0, 140),
        bottomRibbon: (s.bottomRibbon || def.bottomRibbon).trim().slice(0, 80),
      };
    });
    const publicPayload = {
      storeName: storeName.trim().slice(0, 64) || 'RAZENT.ID',
      tagline: tagline.trim().slice(0, 160),
      logoUrl: logoUrl.trim().slice(0, 1000) || DEFAULT_BRAND_LOGO,
      logoSize,
      showLogo,
      heroTitle: heroTitle.trim().slice(0, 140),
      heroSubtitle: heroSubtitle.trim().slice(0, 300),
      heroImageUrl: sanitizedSlides[0]?.imageUrl || '/hero-razent-v4.svg',
      heroSlides: sanitizedSlides,
      announcementText: announcementText.trim().slice(0, 200),
      supportWhatsapp: supportWhatsapp.trim().slice(0, 30),
      supportEmail: supportEmail.trim().slice(0, 120),
      supportHours: supportHours.trim().slice(0, 80),
      qrisEnabled,
      qrisImageUrl: qrisImageUrl.trim().slice(0, 1000),
      qrisMerchantName: qrisMerchantName.trim().slice(0, 120),
      qrisInstructions: qrisInstructions.trim().slice(0, 1000),
    };
    const privatePayload = {
      adminNotifyWhatsapp: adminNotifyWa.trim().slice(0, 30),
      autoNotifyOnProof,
      whatsappTemplate: whatsappTemplate.trim().slice(0, 1000) || DEFAULT_WHATSAPP_TEMPLATE,
    };

    try {
      let saved = false;
      let lastErrorMsg = '';

      try {
        const batch = writeBatch(db);
        batch.set(
          doc(db, 'admin_settings', 'public'),
          {
            ...publicPayload,
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
        batch.set(
          doc(db, 'admin_settings', 'private'),
          {
            ...privatePayload,
            updatedAt: serverTimestamp(),
          },
          { merge: false }
        );
        await batch.commit();
        saved = true;
      } catch (sdkErr) {
        lastErrorMsg = sdkErr instanceof Error ? sdkErr.message : String(sdkErr);
        if (user) {
          const idToken = await user.getIdToken();
          const apiRes = await safeFetchJson<{ ok?: boolean; error?: string }>(
            '/api/admin/qris-settings',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({
                publicSettings: publicPayload,
                privateSettings: privatePayload,
              }),
            }
          );
          if (apiRes.ok && apiRes.data?.ok) {
            saved = true;
          } else {
            lastErrorMsg = apiRes.error || apiRes.data?.error || lastErrorMsg;
          }
        }
      }

      if (!saved) {
        onNotify(
          'error',
          `${logLabel} Gagal`,
          lastErrorMsg || 'Gagal menyimpan pengaturan ke database.'
        );
        return;
      }

      await writeAdminLog('UPDATE_SETTINGS', logLabel, `Memperbarui ${logLabel}`);
      onNotify('success', `${logLabel} Berhasil Disimpan`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.';
      onNotify('error', `${logLabel} Gagal`, msg);
    } finally {
      setSavingSettings(false);
    }
  };

  // Auth / Access Gates
  if (!authReady) {
    return (
      <div className="razent-card rounded-2xl p-12 text-center max-w-md mx-auto">
        <p className="text-sm text-[#A1A1AA]">Memeriksa sesi administrator...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="razent-card rounded-2xl p-8 sm:p-10 max-w-md mx-auto text-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-[#FF3030]/10 border border-[#FF3030]/30 text-[#FF3030] flex items-center justify-center mx-auto">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-white">Dashboard Admin RAZENT.ID</h1>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Masuk dengan akun Google Administrator terverifikasi untuk mengelola katalog produk,
            verifikasi pembayaran QRIS, dan pengaturan toko.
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

  if (!isAdminUser) {
    return (
      <div className="razent-card rounded-2xl p-8 sm:p-10 max-w-md mx-auto text-center space-y-5 border-[#FF3030]/40">
        <div className="w-14 h-14 rounded-2xl bg-[#FF3030]/10 border border-[#FF3030]/30 text-[#FF3030] flex items-center justify-center mx-auto">
          <ShieldAlert className="w-7 h-7" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-2xl font-bold text-white">Akses Ditolak</h1>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Akun <strong className="text-white">{user.email}</strong> berstatus USER dan tidak
            memiliki hak akses ke Dashboard Admin RAZENT.ID.
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-5 py-2.5 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-sm font-medium inline-flex items-center gap-2 min-h-[42px] transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Logout</span>
        </button>
      </div>
    );
  }

  // Computed Real Admin KPIs
  const verifiedRevenue = orders
    .filter((o) => ['PAID', 'PROCESSING', 'DELIVERED', 'COMPLETED'].includes(o.status))
    .reduce((sum, o) => sum + o.totalAmount, 0);
  const pendingVerificationOrders = orders.filter((o) => o.status === 'WAITING_VERIFICATION');
  const completedOrdersCount = orders.filter((o) =>
    ['DELIVERED', 'COMPLETED'].includes(o.status)
  ).length;
  const outOfStockCount = products.filter((p) => p.stock <= 0 || !p.isAvailable).length;
  const pendingProofs = proofs.filter((p) => p.reviewStatus === 'PENDING_REVIEW');
  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const maxDailyRev = Math.max(...dailyRevenueSeries.map((d) => d.total), 1);

  const filteredOrders = orders.filter((o) => {
    if (orderStatusFilter !== 'ALL' && o.status !== orderStatusFilter) return false;
    if (orderSearch.trim()) {
      const q = orderSearch.trim().toLowerCase();
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.buyerName.toLowerCase().includes(q) ||
        (o.buyerEmail || '').toLowerCase().includes(q) ||
        o.buyerPhone.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const historyOrders = orders
    .filter((o) =>
      ['PAID', 'PROCESSING', 'DELIVERED', 'COMPLETED', 'REJECTED', 'CANCELLED'].includes(o.status)
    )
    .filter((o) => {
      if (!historySearch.trim()) return true;
      const q = historySearch.trim().toLowerCase();
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.buyerName.toLowerCase().includes(q) ||
        o.items.some((i) => i.productName.toLowerCase().includes(q))
      );
    });

  const stockProducts = products.filter((p) => {
    if (stockFilter === 'OUT') return p.stock <= 0 || !p.isAvailable;
    if (stockFilter === 'LOW') return p.stock > 0 && p.stock <= 5;
    return true;
  });

  // 12-Item Admin Navigation Sidebar
  const sidebarItems: Array<{
    id: AdminTab | 'logout';
    label: string;
    icon: typeof BarChart3;
    badge?: number;
  }> = [
    { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
    { id: 'products', label: 'Kelola Produk', icon: Package },
    { id: 'categories', label: 'Kategori', icon: FolderKanban },
    { id: 'stock', label: 'Stok Produk', icon: Layers, badge: outOfStockCount },
    { id: 'orders', label: 'Pesanan', icon: Receipt, badge: pendingVerificationOrders.length },
    { id: 'verification', label: 'Verifikasi Pembayaran', icon: CreditCard, badge: pendingProofs.length },
    { id: 'customers', label: 'Data Pelanggan', icon: Users },
    { id: 'history', label: 'Riwayat Transaksi', icon: Clock },
    { id: 'qris', label: 'Pengaturan QRIS', icon: QrCode },
    { id: 'whatsapp', label: 'Pengaturan WhatsApp', icon: MessageCircle, badge: unreadNotifCount },
    { id: 'website', label: 'Pengaturan Website', icon: Globe },
    { id: 'logout', label: 'Logout', icon: LogOut },
  ];

  return (
    <div className="space-y-6 pb-8">
      {/* Top Admin Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#292929]">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-[#FF3030] text-white text-[10px] font-bold tracking-wider">
              ADMIN
            </span>
            <p className="text-xs text-[#A1A1AA]">{user.email}</p>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
            Dashboard Admin RAZENT.ID
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          {pendingVerificationOrders.length > 0 ? (
            <button
              type="button"
              onClick={() => setActiveTab('verification')}
              className="px-3.5 py-2 rounded-xl bg-[#FF3030]/10 border border-[#FF3030]/40 text-[#FF3030] text-xs font-semibold min-h-[40px] transition-colors hover:bg-[#FF3030]/20"
            >
              {pendingVerificationOrders.length} Menunggu Verifikasi
            </button>
          ) : null}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-medium text-[#A1A1AA] hover:text-white min-h-[40px] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* 12-Item Admin Sidebar (Horizontal scroll tabs on mobile, vertical sidebar on desktop) */}
        <aside className="lg:col-span-3 flex lg:flex-col gap-1.5 overflow-x-auto no-scrollbar pb-2 lg:pb-0 razent-card lg:rounded-2xl p-2">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = item.id !== 'logout' && activeTab === item.id;
            const isLogout = item.id === 'logout';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'logout') {
                    onLogout();
                  } else {
                    setActiveTab(item.id);
                  }
                }}
                className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors min-h-[42px] ${
                  active
                    ? 'bg-[#FF3030] text-white'
                    : isLogout
                    ? 'text-[#FF3030] hover:bg-[#FF3030]/10 border border-transparent lg:mt-2 lg:border-t lg:border-[#292929] lg:rounded-t-none'
                    : 'text-[#A1A1AA] hover:text-white hover:bg-[#090909]'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`font-mono-tabular text-[11px] px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-black/25 text-white' : 'bg-[#FF3030] text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </aside>

        {/* Admin Content Viewport */}
        <div className="lg:col-span-9 space-y-6 min-w-0">
          {/* 1. DASHBOARD */}
          {activeTab === 'dashboard' ? (
            <div className="space-y-6">
              {/* 6 Real KPI Cards */}
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4">
                <div className="razent-card rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Total Pendapatan</p>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-emerald-400 truncate">
                    {formatIDR(verifiedRevenue)}
                  </p>
                </div>
                <div className="razent-card rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Total Transaksi</p>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-white">
                    {orders.length}
                  </p>
                </div>
                <div className="razent-card rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Pesanan Menunggu</p>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-[#FF3030]">
                    {pendingVerificationOrders.length}
                  </p>
                </div>
                <div className="razent-card rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Pesanan Selesai</p>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-white">
                    {completedOrdersCount}
                  </p>
                </div>
                <div className="razent-card rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Total Produk</p>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-white">
                    {products.length}
                  </p>
                </div>
                <div className="razent-card rounded-2xl p-4 sm:p-5 space-y-1">
                  <p className="text-xs text-[#A1A1AA]">Produk Habis</p>
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-amber-400">
                    {outOfStockCount}
                  </p>
                </div>
              </div>

              {/* Real 7-Day Revenue Bar Chart */}
              <div className="razent-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-white">
                      Grafik Pendapatan (7 Hari Terakhir)
                    </h2>
                    <p className="text-xs text-[#A1A1AA]">
                      Dihitung langsung dari transaksi berstatus Pembayaran Berhasil hingga Selesai.
                    </p>
                  </div>
                  <span className="font-mono-tabular text-sm font-semibold text-emerald-400">
                    {formatIDR(dailyRevenueSeries.reduce((a, b) => a + b.total, 0))}
                  </span>
                </div>

                {verifiedRevenue === 0 ? (
                  <div className="rounded-xl bg-[#090909] border border-[#292929] p-6 text-center text-xs text-[#A1A1AA]">
                    Belum ada transaksi terverifikasi dalam 7 hari terakhir (Total: Rp 0).
                  </div>
                ) : (
                  <div className="grid grid-cols-7 gap-2 sm:gap-3 items-end h-44 pt-6 px-2 rounded-xl bg-[#090909] border border-[#292929]">
                    {dailyRevenueSeries.map((day) => {
                      const pct = day.total > 0 ? Math.max(8, Math.round((day.total / maxDailyRev) * 100)) : 4;
                      return (
                        <div key={day.key} className="flex flex-col items-center gap-2 h-full justify-end">
                          <span className="font-mono-tabular text-[10px] text-[#A1A1AA] truncate max-w-full">
                            {day.total > 0 ? `${Math.round(day.total / 1000)}rb` : '0'}
                          </span>
                          <div className="w-full max-w-[34px] flex-1 flex items-end justify-center">
                            <div
                              style={{ height: `${pct}%` }}
                              title={`${day.label}: ${formatIDR(day.total)} (${day.count} pesanan)`}
                              className={`w-full rounded-t-lg transition-all ${
                                day.total > 0 ? 'bg-[#FF3030]' : 'bg-[#292929]/60'
                              }`}
                            />
                          </div>
                          <span className="text-[10px] text-[#A1A1AA] pb-2 whitespace-nowrap">
                            {day.label.split(',')[0]}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Quick Catalog Bootstrap Tools */}
              <div className="razent-card rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h2 className="text-base font-semibold text-white inline-flex items-center gap-2">
                    <Database className="w-4 h-4 text-[#FF3030]" />
                    <span>Status Database Katalog Live</span>
                  </h2>
                  <p className="text-xs text-[#A1A1AA] leading-relaxed">
                    Saat ini terdapat {categories.length} kategori dan {products.length} produk aktif di
                    Firestore. Seluruh transaksi langsung terhubung ke katalog live.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5 shrink-0">
                  {categories.length < 8 ? (
                    <button
                      type="button"
                      onClick={handleInitDefaultCategories}
                      className="px-4 py-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs font-semibold min-h-[40px] transition-colors"
                    >
                      Inisialisasi 8 Kategori Utama
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('products');
                      openNewProductForm();
                    }}
                    className="px-4 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[40px] transition-colors"
                  >
                    + Tambah Produk Baru
                  </button>
                </div>
              </div>

              {/* Transaksi Terbaru & Aktivitas Admin */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                <div className="razent-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                      <ShoppingBag className="w-4 h-4 text-[#FF3030]" />
                      <span>Transaksi & Pesanan Terbaru</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('orders')}
                      className="text-xs font-medium text-[#FF3030] hover:underline"
                    >
                      Lihat Semua
                    </button>
                  </div>

                  {orders.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA] py-4">Belum ada pesanan yang masuk.</p>
                  ) : (
                    <div className="divide-y divide-[#292929]">
                      {orders.slice(0, 5).map((o) => (
                        <button
                          key={o.orderId}
                          type="button"
                          onClick={() => {
                            setSelectedOrder(o);
                            setAdminNotesDraft(o.adminNotes || '');
                            setActiveTab('orders');
                          }}
                          className="w-full text-left py-3 flex items-center justify-between gap-3 hover:bg-[#090909]/70 px-2 rounded-lg transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="font-mono-tabular text-xs font-semibold text-white truncate">
                              {o.orderId} · {o.buyerName}
                            </p>
                            <p className="text-[11px] text-[#A1A1AA] truncate">
                              {o.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono-tabular text-xs font-bold text-white">
                              {formatIDR(o.totalAmount)}
                            </p>
                            <span
                              className={`inline-block mt-0.5 text-[10px] px-1.5 py-0.5 rounded border ${getOrderStatusTone(
                                o.status
                              )}`}
                            >
                              {getOrderStatusLabel(o.status)}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="razent-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold text-white inline-flex items-center gap-2">
                      <Activity className="w-4 h-4 text-[#FF3030]" />
                      <span>Aktivitas Admin</span>
                    </h2>
                    <span className="text-[11px] text-[#A1A1AA]">{adminLogs.length} log</span>
                  </div>

                  {adminLogs.length === 0 ? (
                    <p className="text-xs text-[#A1A1AA] py-4">
                      Belum ada aktivitas admin yang tercatat.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#292929] max-h-72 overflow-y-auto pr-1">
                      {adminLogs.slice(0, 8).map((log) => (
                        <div key={log.id} className="py-2.5 text-xs space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white">{log.action}</span>
                            <span className="text-[11px] text-[#A1A1AA]">
                              {formatDateTime(log.createdAt)}
                            </span>
                          </div>
                          <p className="text-[#A1A1AA] line-clamp-1">{log.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {/* 2. KELOLA PRODUK */}
          {activeTab === 'products' ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg font-semibold text-white">
                  Kelola Produk ({products.length})
                </h2>
                <button
                  type="button"
                  onClick={openNewProductForm}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[42px] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Produk</span>
                </button>
              </div>

              {products.length === 0 ? (
                <div className="razent-card rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
                  Belum ada produk di katalog live. Klik &ldquo;Tambah Produk&rdquo; untuk mulai menjual produk Anda.
                </div>
              ) : (
                <div className="space-y-3">
                  {products.map((p) => (
                    <div
                      key={p.id}
                      className="razent-card rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-12 rounded-xl object-cover bg-[#090909] border border-[#292929] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                            <span className="text-[#FF3030] font-semibold">{p.categoryName}</span>
                          </div>
                          <p className="text-sm font-semibold text-white truncate">{p.name}</p>
                          <p className="font-mono-tabular text-xs text-[#A1A1AA]">
                            {formatIDR(p.price)} · Stok {p.stock} · {p.soldCount || 0} terjual
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleToggleProductAvailability(p)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                            p.isAvailable
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : 'border-[#FF3030]/40 bg-[#FF3030]/10 text-[#FF3030]'
                          }`}
                        >
                          {p.isAvailable ? 'Tersedia' : 'Nonaktif'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openEditProductForm(p)}
                          aria-label="Edit produk"
                          className="p-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white transition-colors"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p)}
                          aria-label="Hapus produk"
                          className="p-2 rounded-xl bg-[#FF3030]/10 hover:bg-[#FF3030]/20 border border-[#FF3030]/30 text-[#FF3030] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* 3. KATEGORI */}
          {activeTab === 'categories' ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg font-semibold text-white">
                  Kategori Produk ({categories.length})
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCat(null);
                    setCName('');
                    setCDesc('');
                    setCSort(String(categories.length + 1));
                    setCActive(true);
                    setCImageUrl('/src/assets/images/hero_gaming_showcase_1796618706283.jpg');
                    setShowCatForm(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold min-h-[42px] transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Kategori</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="razent-card rounded-2xl p-4 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={cat.imageUrl}
                        alt={cat.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-12 rounded-xl object-cover bg-[#090909] border border-[#292929] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{cat.name}</p>
                        <p className="text-xs text-[#A1A1AA] truncate">{cat.description}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(cat);
                          setCName(cat.name);
                          setCDesc(cat.description);
                          setCImageUrl(cat.imageUrl);
                          setCSort(String(cat.sortOrder));
                          setCActive(cat.isActive);
                          setShowCatForm(true);
                        }}
                        className="p-2 rounded-lg bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white transition-colors"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(cat)}
                        className="p-2 rounded-lg bg-[#FF3030]/10 hover:bg-[#FF3030]/20 border border-[#FF3030]/30 text-[#FF3030] transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* 4. STOK PRODUK */}
          {activeTab === 'stock' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">Manajemen Stok Produk</h2>
                <div className="flex items-center gap-2 flex-wrap">
                  {(
                    [
                      { id: 'ALL', label: `Semua (${products.length})` },
                      {
                        id: 'LOW',
                        label: `Menipis (${products.filter((p) => p.stock > 0 && p.stock <= 5).length})`,
                      },
                      { id: 'OUT', label: `Habis (${outOfStockCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStockFilter(f.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                        stockFilter === f.id
                          ? 'bg-[#FF3030] border-[#FF3030] text-white'
                          : 'bg-[#151515] border-[#292929] text-[#A1A1AA] hover:text-white'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {stockProducts.length === 0 ? (
                <div className="razent-card rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
                  Tidak ada produk pada filter stok ini.
                </div>
              ) : (
                <div className="space-y-3">
                  {stockProducts.map((p) => (
                    <div
                      key={p.id}
                      className="razent-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-xs text-[#FF3030] font-semibold">{p.categoryName}</p>
                        <p className="text-sm font-semibold text-white truncate">{p.name}</p>
                        <p className="text-xs text-[#A1A1AA] font-mono-tabular">
                          {formatIDR(p.price)} · Terjual {p.soldCount || 0}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="inline-flex items-center gap-1 bg-[#090909] border border-[#292929] rounded-xl px-2 py-1 text-xs">
                          <button
                            type="button"
                            onClick={() => void handleAdjustStock(p, -1)}
                            className="w-7 h-7 rounded hover:bg-[#1f1f1f] text-white font-bold transition-colors"
                          >
                            -
                          </button>
                          <span className="font-mono-tabular font-bold text-white w-9 text-center">
                            {p.stock}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleAdjustStock(p, 1)}
                            className="w-7 h-7 rounded hover:bg-[#1f1f1f] text-white font-bold transition-colors"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleAdjustStock(p, 5)}
                            className="px-2 h-7 rounded hover:bg-[#1f1f1f] text-[#A1A1AA] hover:text-white transition-colors"
                          >
                            +5
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleToggleProductAvailability(p)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                            p.isAvailable && p.stock > 0
                              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                              : 'border-[#FF3030]/40 bg-[#FF3030]/10 text-[#FF3030]'
                          }`}
                        >
                          {p.isAvailable && p.stock > 0 ? 'Tersedia' : 'Habis / Nonaktif'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* 5. PESANAN */}
          {activeTab === 'orders' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">Daftar Pesanan ({filteredOrders.length})</h2>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Cari ID, nama, Gmail..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#151515] border border-[#292929] text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {(
                  [
                    'ALL',
                    'WAITING_PAYMENT',
                    'WAITING_VERIFICATION',
                    'PAID',
                    'PROCESSING',
                    'DELIVERED',
                    'COMPLETED',
                    'REJECTED',
                    'CANCELLED',
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                      orderStatusFilter === st
                        ? 'bg-[#FF3030] border-[#FF3030] text-white'
                        : 'bg-[#151515] border-[#292929] text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {st === 'ALL' ? 'Semua' : getOrderStatusLabel(st)}
                  </button>
                ))}
              </div>

              {filteredOrders.length === 0 ? (
                <div className="razent-card rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
                  Belum ada pesanan pada filter ini.
                </div>
              ) : (
                <div className="razent-card rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[#292929] text-xs text-[#A1A1AA] bg-[#151515]">
                        <tr>
                          <th className="py-3.5 px-4 font-medium">ID Transaksi</th>
                          <th className="py-3.5 px-4 font-medium">Pembeli</th>
                          <th className="py-3.5 px-4 font-medium text-right">Total</th>
                          <th className="py-3.5 px-4 font-medium">Status</th>
                          <th className="py-3.5 px-4 font-medium text-right">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#292929]">
                        {filteredOrders.map((order) => (
                          <tr key={order.orderId} className="hover:bg-[#090909]/60 transition-colors">
                            <td className="py-3.5 px-4 font-mono-tabular text-xs font-semibold text-white whitespace-nowrap">
                              {order.orderId}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="text-white font-medium">{order.buyerName}</p>
                              <p className="text-xs text-[#A1A1AA] font-mono-tabular">
                                {order.buyerPhone} {order.buyerEmail ? `· ${order.buyerEmail}` : ''}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-white whitespace-nowrap">
                              {formatIDR(order.totalAmount)}
                            </td>
                            <td className="py-3.5 px-4">
                              <span
                                className={`inline-flex px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap ${getOrderStatusTone(
                                  order.status
                                )}`}
                              >
                                {getOrderStatusLabel(order.status)}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedOrder(order);
                                  setAdminNotesDraft(order.adminNotes || '');
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#090909] hover:bg-[#FF3030] border border-[#292929] hover:border-[#FF3030] text-white hover:text-white text-xs font-medium transition-colors"
                              >
                                Detail
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* 6. VERIFIKASI PEMBAYARAN */}
          {activeTab === 'verification' ? (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-white">Verifikasi Pembayaran QRIS</h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Periksa bukti transfer pembeli dan setujui atau tolak pembayaran secara manual.
                </p>
              </div>

              {pendingVerificationOrders.length > 0 ? (
                <div className="razent-card rounded-2xl p-5 space-y-3 border-[#FF3030]/40">
                  <h3 className="text-sm font-semibold text-white">
                    Antrean Perlu Tindakan ({pendingVerificationOrders.length})
                  </h3>
                  <div className="divide-y divide-[#292929]">
                    {pendingVerificationOrders.map((o) => (
                      <div
                        key={o.orderId}
                        className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {o.proofUrl ? (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(o.proofUrl)}
                              className="w-14 h-14 rounded-xl overflow-hidden border border-[#292929] shrink-0 bg-[#090909]"
                            >
                              <img
                                src={o.proofUrl}
                                alt={o.orderId}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ) : null}
                          <div className="min-w-0">
                            <p className="font-mono-tabular text-xs font-semibold text-white">
                              {o.orderId} · {o.buyerName}
                            </p>
                            <p className="text-xs text-[#A1A1AA] truncate">
                              {o.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}
                            </p>
                            <p className="font-mono-tabular text-xs font-bold text-[#FF3030]">
                              {formatIDR(o.totalAmount)}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void updateOrderState(o, 'PAID', 'VERIFIED', o.adminNotes || '', true)}
                            className="px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Setujui</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void updateOrderState(o, 'REJECTED', 'REJECTED', 'Bukti transfer tidak sesuai mutasi QRIS')
                            }
                            className="px-3 py-2 rounded-xl bg-[#FF3030]/10 hover:bg-[#FF3030]/20 border border-[#FF3030]/30 text-[#FF3030] text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Tolak</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(o);
                              setAdminNotesDraft(o.adminNotes || '');
                            }}
                            className="px-3 py-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs font-medium transition-colors"
                          >
                            Detail
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Arsip Bukti Transfer ({proofs.length})
                </h3>
                {proofs.length === 0 ? (
                  <div className="razent-card rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
                    Belum ada bukti transfer yang diunggah pembeli.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {proofs.map((pf) => (
                      <div key={pf.id} className="razent-card rounded-2xl overflow-hidden flex flex-col">
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(pf.imageUrl)}
                          className="h-44 bg-[#090909] overflow-hidden block"
                        >
                          <img
                            src={pf.imageUrl}
                            alt={pf.orderId}
                            className="w-full h-full object-cover hover:scale-105 transition-transform"
                          />
                        </button>
                        <div className="p-4 space-y-1.5 text-xs">
                          <p className="font-mono-tabular font-semibold text-white">{pf.orderId}</p>
                          <p className="text-[#A1A1AA]">
                            Status: <strong className="text-white">{pf.reviewStatus}</strong>
                          </p>
                          <p className="text-[#A1A1AA]">{formatDateTime(pf.uploadedAt)}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* 7. DATA PELANGGAN */}
          {activeTab === 'customers' ? (
            <div className="space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Data Pelanggan ({mergedCustomers.length})
                </h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Pengguna terdaftar Google dan pembeli dari catatan pesanan Firestore.
                </p>
              </div>

              {mergedCustomers.length === 0 ? (
                <div className="razent-card rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
                  Belum ada data pelanggan tercatat.
                </div>
              ) : (
                <div className="razent-card rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-[#292929] text-xs text-[#A1A1AA] bg-[#151515]">
                        <tr>
                          <th className="py-3.5 px-4 font-medium">Nama Pelanggan</th>
                          <th className="py-3.5 px-4 font-medium">Gmail / WhatsApp</th>
                          <th className="py-3.5 px-4 font-medium text-center">Order</th>
                          <th className="py-3.5 px-4 font-medium text-right">Total Belanja</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#292929]">
                        {mergedCustomers.map((c) => (
                          <tr key={c.key} className="hover:bg-[#090909]/60 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-2.5">
                                {c.photoUrl ? (
                                  <img
                                    src={c.photoUrl}
                                    alt={c.name}
                                    referrerPolicy="no-referrer"
                                    className="w-8 h-8 rounded-full object-cover border border-[#292929]"
                                  />
                                ) : null}
                                <div>
                                  <p className="font-medium text-white">{c.name}</p>
                                  <span className="text-[10px] text-[#A1A1AA]">
                                    {c.isRegistered ? 'Akun Google' : 'Checkout Tamu'}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs">
                              <p className="text-white">{c.email}</p>
                              <p className="font-mono-tabular text-[#A1A1AA]">{c.whatsapp}</p>
                            </td>
                            <td className="py-3.5 px-4 text-center font-mono-tabular text-white">
                              {c.orderCount}
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular font-semibold text-emerald-400">
                              {formatIDR(c.totalSpend)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {/* 8. RIWAYAT TRANSAKSI */}
          {activeTab === 'history' ? (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-lg font-semibold text-white">
                  Riwayat Transaksi Terproses ({historyOrders.length})
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder="Cari ID atau produk..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#151515] border border-[#292929] text-xs text-white placeholder:text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
              </div>

              {historyOrders.length === 0 ? (
                <div className="razent-card rounded-2xl p-10 text-center text-sm text-[#A1A1AA]">
                  Belum ada transaksi selesai, diproses, atau ditolak.
                </div>
              ) : (
                <div className="space-y-3">
                  {historyOrders.map((o) => (
                    <div
                      key={o.orderId}
                      className="razent-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                          <span className="font-mono-tabular font-semibold text-white">{o.orderId}</span>
                          <span>·</span>
                          <span>{formatDateTime(o.updatedAt || o.createdAt)}</span>
                        </div>
                        <p className="text-sm font-medium text-white truncate">
                          {o.buyerName} — {o.items.map((i) => `${i.productName} (${i.quantity}x)`).join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono-tabular text-sm font-bold text-white">
                          {formatIDR(o.totalAmount)}
                        </span>
                        <span
                          className={`px-2.5 py-1 rounded-lg border text-xs font-medium ${getOrderStatusTone(
                            o.status
                          )}`}
                        >
                          {getOrderStatusLabel(o.status)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* 9. PENGATURAN QRIS */}
          {activeTab === 'qris' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveAllSettings('Pengaturan QRIS');
              }}
              className="razent-card rounded-2xl p-6 space-y-6"
            >
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-white">Pengaturan QRIS Resmi Toko</h2>
                  <p className="text-xs text-[#A1A1AA]">
                    Unggah gambar QRIS asli toko Anda. Pembeli akan melihat gambar ini pada halaman Pembayaran.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qrisEnabled}
                    onChange={(e) => setQrisEnabled(e.target.checked)}
                    className="rounded accent-[#FF3030]"
                  />
                  <span>QRIS Aktif</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                <div className="md:col-span-5 bg-[#090909] border border-[#292929] rounded-2xl p-4 flex flex-col items-center justify-center gap-3">
                  {qrisImageUrl ? (
                    <img
                      src={qrisImageUrl}
                      alt="QRIS Toko"
                      className="max-h-60 rounded-xl object-contain bg-white p-2"
                    />
                  ) : (
                    <div className="py-12 text-center text-xs text-[#A1A1AA] space-y-2">
                      <QrCode className="w-8 h-8 mx-auto text-[#A1A1AA]" />
                      <p>Belum ada gambar QRIS</p>
                    </div>
                  )}
                  <input
                    ref={qrisFileRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      void uploadAdminImage(f, 'qris')
                        .then((url) => {
                          setQrisImageUrl(url);
                          onNotify('success', 'Gambar QRIS Diunggah', 'Klik Simpan untuk menerapkan.');
                        })
                        .catch((err) =>
                          onNotify(
                            'error',
                            'Upload QRIS Gagal',
                            err instanceof Error ? err.message : String(err)
                          )
                        );
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => qrisFileRef.current?.click()}
                    className="w-full py-2.5 px-4 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload / Ganti Gambar QRIS</span>
                  </button>
                </div>

                <div className="md:col-span-7 space-y-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#A1A1AA]">Nama Penerima / Merchant QRIS</label>
                    <input
                      type="text"
                      value={qrisMerchantName}
                      onChange={(e) => setQrisMerchantName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#A1A1AA]">URL Gambar QRIS (Otomatis dari upload)</label>
                    <input
                      type="text"
                      value={qrisImageUrl}
                      onChange={(e) => setQrisImageUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-xs font-mono-tabular text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-[#A1A1AA]">Petunjuk Pembayaran</label>
                    <textarea
                      rows={4}
                      value={qrisInstructions}
                      onChange={(e) => setQrisInstructions(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px] transition-colors"
                  >
                    {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan QRIS'}
                  </button>
                </div>
              </div>
            </form>
          ) : null}

          {/* 10. PENGATURAN WHATSAPP */}
          {activeTab === 'whatsapp' ? (
            <div className="space-y-6">
              <div className="razent-card rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-semibold text-white inline-flex items-center gap-2">
                  <MessageCircle className="w-4 h-4 text-emerald-400" />
                  <span>Status WhatsApp Business Cloud API (Server)</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="bg-[#090909] border border-[#292929] rounded-xl p-3.5">
                    <p className="text-[#A1A1AA]">Access Token</p>
                    <p className="font-semibold text-white mt-1">
                      {waServerStatus?.tokenSet ? 'Terkonfigurasi' : 'Belum Diisi'}
                    </p>
                  </div>
                  <div className="bg-[#090909] border border-[#292929] rounded-xl p-3.5">
                    <p className="text-[#A1A1AA]">Phone Number ID</p>
                    <p className="font-semibold text-white mt-1">
                      {waServerStatus?.phoneIdSet ? 'Terkonfigurasi' : 'Belum Diisi'}
                    </p>
                  </div>
                  <div className="bg-[#090909] border border-[#292929] rounded-xl p-3.5">
                    <p className="text-[#A1A1AA]">Nomor Admin Server</p>
                    <p className="font-semibold text-white mt-1 font-mono-tabular">
                      {waServerStatus?.adminPhoneMasked || 'Belum Diisi'}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Token API dikelola pada environment variables server (<code className="text-white">WHATSAPP_ACCESS_TOKEN</code>,{' '}
                  <code className="text-white">WHATSAPP_PHONE_NUMBER_ID</code>, <code className="text-white">WHATSAPP_ADMIN_PHONE</code>) agar tidak terekspos ke browser.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveAllSettings('Pengaturan WhatsApp');
                }}
                className="razent-card rounded-2xl p-6 space-y-5"
              >
                <h2 className="text-base font-semibold text-white">Nomor & Template Pesan WhatsApp</h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="block text-xs text-[#A1A1AA]">Nomor WhatsApp Notifikasi Admin</label>
                    <input
                      type="tel"
                      value={adminNotifyWa}
                      onChange={(e) => setAdminNotifyWa(e.target.value)}
                      placeholder="6281234567890"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs text-[#A1A1AA]">Nomor WhatsApp Bantuan Pembeli</label>
                    <input
                      type="tel"
                      value={supportWhatsapp}
                      onChange={(e) => setSupportWhatsapp(e.target.value)}
                      placeholder="6281234567890"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                    />
                  </div>
                </div>

                <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoNotifyOnProof}
                    onChange={(e) => setAutoNotifyOnProof(e.target.checked)}
                    className="accent-[#FF3030]"
                  />
                  <span>Kirim notifikasi WhatsApp otomatis saat pembeli mengunggah bukti transfer</span>
                </label>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-medium text-white">
                      Template Notifikasi Pesanan
                    </label>
                    <button
                      type="button"
                      onClick={() => setWhatsappTemplate(DEFAULT_WHATSAPP_TEMPLATE)}
                      className="text-xs text-[#FF3030] hover:underline"
                    >
                      Reset Default
                    </button>
                  </div>
                  <textarea
                    rows={7}
                    value={whatsappTemplate}
                    onChange={(e) => setWhatsappTemplate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-xs font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                  />
                  <p className="text-[11px] text-[#A1A1AA]">
                    Placeholder tersedia: {'{orderId}'}, {'{buyerName}'}, {'{buyerPhone}'}, {'{productSummary}'}, {'{totalAmount}'}, {'{orderTime}'}.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={savingSettings}
                  className="px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px] transition-colors"
                >
                  {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan WhatsApp'}
                </button>
              </form>

              {/* Recent Notification Feed */}
              <div className="razent-card rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">
                  Log Notifikasi Sistem ({notifications.length})
                </h3>
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#A1A1AA]">Belum ada notifikasi pesanan masuk.</p>
                ) : (
                  <div className="space-y-2.5">
                    {notifications.slice(0, 12).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl p-3.5 border flex items-start justify-between gap-3 ${
                          n.isRead
                            ? 'bg-[#090909] border-[#292929]'
                            : 'bg-[#FF3030]/10 border-[#FF3030]/30'
                        }`}
                      >
                        <div className="space-y-1 min-w-0">
                          <p className="text-xs font-semibold text-white">{n.title}</p>
                          <p className="text-xs text-[#A1A1AA]">{n.message}</p>
                          <p className="text-[11px] text-[#A1A1AA]">
                            {getWhatsappStatusLabel(n.whatsappDeliveryStatus)} · {formatDateTime(n.createdAt)}
                          </p>
                        </div>
                        {!n.isRead ? (
                          <button
                            type="button"
                            onClick={() => void updateDoc(doc(db, 'notifications', n.id), { isRead: true })}
                            className="px-2.5 py-1 rounded-lg bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs text-white shrink-0 inline-flex items-center gap-1 transition-colors"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Dibaca</span>
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {/* 11. PENGATURAN WEBSITE */}
          {activeTab === 'website' ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveAllSettings('Pengaturan Website');
              }}
              className="razent-card rounded-2xl p-6 space-y-5"
            >
              <div>
                <h2 className="text-lg font-semibold text-white">Pengaturan Tampilan & Info Website</h2>
                <p className="text-xs text-[#A1A1AA] mt-0.5">
                  Kelola nama toko, teks hero beranda, banner pengumuman, dan kontak layanan resmi.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">Nama Toko</label>
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">Tagline</label>
                  <input
                    type="text"
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs text-[#A1A1AA]">
                      Logo Header Website (Pojok Kiri Atas)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setLogoUrl(DEFAULT_BRAND_LOGO);
                        setLogoSize('md');
                        setShowLogo(true);
                      }}
                      className="text-xs text-[#FF3030] hover:underline"
                    >
                      Reset Default
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center bg-[#090909] border border-[#292929] rounded-xl p-3.5">
                    <div className="sm:col-span-5 flex flex-col gap-3">
                      <div className="px-3.5 py-3 rounded-lg bg-[#151515] border border-[#292929] flex items-center gap-2.5">
                        {showLogo && (logoUrl.trim() || DEFAULT_BRAND_LOGO) ? (
                          <img
                            src={logoUrl.trim() || DEFAULT_BRAND_LOGO}
                            alt="Pratinjau Logo Header"
                            referrerPolicy="no-referrer"
                            className={`${
                              logoSize === 'sm'
                                ? 'w-7 h-7'
                                : logoSize === 'lg'
                                ? 'w-10 h-10'
                                : 'w-8 h-8'
                            } rounded-lg object-cover border border-[#292929] bg-[#090909] shrink-0`}
                          />
                        ) : null}
                        <span className="font-display text-base font-bold tracking-tight text-white">
                          {storeName || 'RAZENT.ID'}
                        </span>
                      </div>
                      <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={showLogo}
                          onChange={(e) => setShowLogo(e.target.checked)}
                          className="accent-[#FF3030]"
                        />
                        <span>Tampilkan logo di sebelah teks</span>
                      </label>
                    </div>
                    <div className="sm:col-span-7 space-y-2.5">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-[#A1A1AA] mr-1">Ukuran:</span>
                        {(
                          [
                            { id: 'sm', label: 'Kecil' },
                            { id: 'md', label: 'Sedang' },
                            { id: 'lg', label: 'Besar' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setLogoSize(opt.id)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                              logoSize === opt.id
                                ? 'bg-[#FF3030] border-[#FF3030] text-white'
                                : 'bg-[#151515] border-[#292929] text-[#A1A1AA] hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <input
                        ref={logoFileRef}
                        type="file"
                        accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          if (!f) return;
                          void uploadAdminImage(f, 'logo')
                            .then((url) => {
                              setLogoUrl(url);
                              onNotify(
                                'success',
                                'Logo Diunggah',
                                'Klik Simpan Pengaturan Website untuk menerapkan.'
                              );
                            })
                            .catch((err) =>
                              onNotify(
                                'error',
                                'Upload Logo Gagal',
                                err instanceof Error ? err.message : String(err)
                              )
                            );
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => logoFileRef.current?.click()}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-semibold text-white inline-flex items-center justify-center gap-2 transition-colors"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Upload / Ganti Logo Website</span>
                      </button>
                      <input
                        type="text"
                        value={logoUrl}
                        onChange={(e) => setLogoUrl(e.target.value)}
                        placeholder="https://... atau path aset logo"
                        className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-xs font-mono-tabular text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">Judul Hero Beranda</label>
                  <input
                    type="text"
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">Subjudul Hero Beranda</label>
                  <textarea
                    rows={2}
                    value={heroSubtitle}
                    onChange={(e) => setHeroSubtitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-white">
                        Editor Banner Slider Beranda (4 Slide)
                      </label>
                      <p className="text-[11px] text-[#A1A1AA]">
                        Edit teks template atau upload gambar custom untuk masing-masing slide carousel.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setHeroSlides(DEFAULT_HERO_SLIDES.map((s) => ({ ...s })))
                      }
                      className="text-xs text-[#FF3030] hover:underline"
                    >
                      Reset 4 Slide Default
                    </button>
                  </div>

                  {/* Slide Switcher Tabs */}
                  <div className="flex flex-wrap gap-2">
                    {heroSlides.map((s, idx) => (
                      <button
                        key={`${s.id}-${idx}`}
                        type="button"
                        onClick={() => setActiveBannerSlideIdx(idx)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                          activeBannerSlideIdx === idx
                            ? 'bg-[#FF3030] border-[#FF3030] text-white'
                            : 'bg-[#090909] border-[#292929] text-[#A1A1AA] hover:text-white'
                        }`}
                      >
                        Slide {idx + 1}: {s.title || `Slide ${idx + 1}`}
                      </button>
                    ))}
                  </div>

                  {(() => {
                    const currentIdx = Math.min(activeBannerSlideIdx, heroSlides.length - 1);
                    const activeSlide = heroSlides[currentIdx] || DEFAULT_HERO_SLIDES[0];
                    const defSlide = DEFAULT_HERO_SLIDES[currentIdx] || DEFAULT_HERO_SLIDES[0];
                    const updateSlideField = (patch: Partial<HeroBannerSlide>) => {
                      setHeroSlides((prev) =>
                        prev.map((item, idx) =>
                          idx === currentIdx ? { ...item, ...patch } : item
                        )
                      );
                    };
                    const useImgPreview =
                      Boolean(activeSlide.imageUrl?.trim()) &&
                      activeSlide.imageUrl.trim() !== HERO_SHOWCASE_IMAGE &&
                      (activeSlide.imageUrl.trim() !== '/hero-razent-v4.svg' ||
                        (currentIdx === 0 &&
                          activeSlide.title === defSlide.title &&
                          activeSlide.subtitle === defSlide.subtitle &&
                          activeSlide.topRibbon === defSlide.topRibbon &&
                          activeSlide.bottomRibbon === defSlide.bottomRibbon));

                    return (
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start bg-[#090909] border border-[#292929] rounded-xl p-4">
                        {/* Live 1200/670 Preview */}
                        <div className="lg:col-span-5 space-y-2">
                          <div className="w-full aspect-[1200/670] rounded-[20px] overflow-hidden bg-[#090909] border border-[#292929]">
                            {useImgPreview ? (
                              <img
                                src={activeSlide.imageUrl}
                                alt={activeSlide.title || `Pratinjau Slide ${currentIdx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain block bg-[#090909]"
                              />
                            ) : (
                              <VectorBannerSlide slide={activeSlide} />
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              ref={heroFileRef}
                              type="file"
                              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                setUploadingTarget(`slide-${currentIdx}`);
                                void uploadAdminImage(f, `hero-slide-${currentIdx + 1}`)
                                  .then((url) => {
                                    updateSlideField({ imageUrl: url });
                                    onNotify(
                                      'success',
                                      `Gambar Slide ${currentIdx + 1} Diunggah`,
                                      'Klik Simpan Pengaturan Website untuk menerapkan ke beranda.'
                                    );
                                  })
                                  .catch((err) =>
                                    onNotify(
                                      'error',
                                      'Upload Banner Gagal',
                                      err instanceof Error ? err.message : String(err)
                                    )
                                  )
                                  .finally(() => setUploadingTarget(null));
                              }}
                            />
                            <button
                              type="button"
                              disabled={uploadingTarget === `slide-${currentIdx}`}
                              onClick={() => heroFileRef.current?.click()}
                              className="flex-1 py-2 px-3 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {uploadingTarget === `slide-${currentIdx}`
                                  ? 'Mengunggah...'
                                  : 'Upload Gambar'}
                              </span>
                            </button>
                            {activeSlide.imageUrl ? (
                              <button
                                type="button"
                                onClick={() => updateSlideField({ imageUrl: '' })}
                                className="py-2 px-3 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs text-[#A1A1AA] hover:text-white transition-colors"
                              >
                                Pakai Template Teks
                              </button>
                            ) : null}
                          </div>
                        </div>

                        {/* Slide Fields */}
                        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-[11px] text-[#A1A1AA]">
                              Judul Utama Slide {currentIdx + 1}
                            </label>
                            <input
                              type="text"
                              value={activeSlide.title}
                              onChange={(e) => updateSlideField({ title: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-xs text-white focus:border-[#FF3030] focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-[11px] text-[#A1A1AA]">
                              Subjudul Slide {currentIdx + 1}
                            </label>
                            <input
                              type="text"
                              value={activeSlide.subtitle}
                              onChange={(e) => updateSlideField({ subtitle: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-xs text-white focus:border-[#FF3030] focus:outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#A1A1AA]">Pita Miring Atas</label>
                            <input
                              type="text"
                              value={activeSlide.topRibbon}
                              onChange={(e) => updateSlideField({ topRibbon: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-xs text-white focus:border-[#FF3030] focus:outline-none"
                            />
                          </div>
                          <div className="space-y-1">
                            <label className="block text-[11px] text-[#A1A1AA]">Pita Miring Bawah</label>
                            <input
                              type="text"
                              value={activeSlide.bottomRibbon}
                              onChange={(e) => updateSlideField({ bottomRibbon: e.target.value })}
                              className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-xs text-white focus:border-[#FF3030] focus:outline-none"
                            />
                          </div>
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-[11px] text-[#A1A1AA]">
                              URL Gambar Custom (kosongkan untuk memakai template hitam-merah otomatis)
                            </label>
                            <input
                              type="text"
                              value={activeSlide.imageUrl}
                              onChange={(e) => updateSlideField({ imageUrl: e.target.value })}
                              placeholder="Kosongkan untuk template teks atau isi https://... / /api/assets/..."
                              className="w-full px-3 py-2 rounded-lg bg-[#151515] border border-[#292929] text-xs font-mono-tabular text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>
                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">
                    Banner Pengumuman Atas (kosongkan jika tidak dipakai)
                  </label>
                  <input
                    type="text"
                    value={announcementText}
                    onChange={(e) => setAnnouncementText(e.target.value)}
                    placeholder="Contoh: Promo Akhir Pekan · Verifikasi QRIS aktif hingga 23:00 WIB"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">Email Resmi</label>
                  <input
                    type="email"
                    value={supportEmail}
                    onChange={(e) => setSupportEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs text-[#A1A1AA]">Jam Layanan</label>
                  <input
                    type="text"
                    value={supportHours}
                    onChange={(e) => setSupportHours(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingSettings}
                className="px-5 py-2.5 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-sm font-semibold min-h-[44px] transition-colors"
              >
                {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan Website'}
              </button>
            </form>
          ) : null}
        </div>
      </div>

      {/* ORDER DETAIL & VERIFICATION MODAL */}
      {selectedOrder ? (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="razent-card-elevated rounded-2xl max-w-2xl w-full p-6 space-y-5 my-8">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="font-mono-tabular text-xs text-[#FF3030]">{selectedOrder.orderId}</p>
                <h3 className="text-lg font-bold text-white mt-0.5">Detail & Verifikasi Pesanan</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-[#A1A1AA] hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#090909] border border-[#292929] rounded-xl p-4">
              <div className="space-y-1">
                <p className="text-[#A1A1AA]">Pembeli</p>
                <p className="text-white font-semibold text-sm">{selectedOrder.buyerName}</p>
                {selectedOrder.buyerEmail ? (
                  <p className="text-[#A1A1AA]">{selectedOrder.buyerEmail}</p>
                ) : null}
                <p className="font-mono-tabular text-white">{selectedOrder.buyerPhone}</p>
              </div>
              <div className="space-y-1">
                <p className="text-[#A1A1AA]">Detail Akun / Pesanan</p>
                <p className="text-white whitespace-pre-wrap">{selectedOrder.accountDetails}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#A1A1AA]">Produk Dibeli</p>
              <div className="bg-[#090909] border border-[#292929] rounded-xl p-3.5 space-y-2 text-xs">
                {selectedOrder.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between">
                    <span className="text-white">
                      {it.productName} × {it.quantity}
                    </span>
                    <span className="font-mono-tabular text-white">{formatIDR(it.subtotal)}</span>
                  </div>
                ))}
                <div className="border-t border-[#292929] pt-2 flex justify-between font-bold text-sm">
                  <span className="text-white">Total</span>
                  <span className="font-mono-tabular text-[#FF3030]">
                    {formatIDR(selectedOrder.totalAmount)}
                  </span>
                </div>
              </div>
            </div>

            {selectedOrder.proofUrl ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#A1A1AA]">Bukti Pembayaran Pembeli</p>
                <button
                  type="button"
                  onClick={() => setLightboxUrl(selectedOrder.proofUrl)}
                  className="block rounded-xl overflow-hidden border border-[#292929] bg-[#090909] max-h-56"
                >
                  <img
                    src={selectedOrder.proofUrl}
                    alt="Bukti transfer"
                    className="max-h-56 object-contain"
                  />
                </button>
              </div>
            ) : (
              <div className="rounded-xl bg-[#090909] border border-[#292929] p-3 text-xs text-amber-300">
                Pembeli belum mengunggah bukti pembayaran.
              </div>
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-[#A1A1AA]">
                Catatan Admin / Alasan Penolakan
              </label>
              <input
                type="text"
                value={adminNotesDraft}
                onChange={(e) => setAdminNotesDraft(e.target.value)}
                placeholder="Catatan internal atau alasan jika ditolak..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white placeholder:text-[#A1A1AA] focus:border-[#FF3030] focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() =>
                  void updateOrderState(selectedOrder, 'PAID', 'VERIFIED', adminNotesDraft, true)
                }
                className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Verifikasi & Setujui</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateOrderState(selectedOrder, 'PROCESSING', 'VERIFIED', adminNotesDraft)
                }
                className="px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-semibold transition-colors"
              >
                Tandai Diproses
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateOrderState(selectedOrder, 'DELIVERED', 'VERIFIED', adminNotesDraft)
                }
                className="px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition-colors"
              >
                Tandai Terkirim
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateOrderState(selectedOrder, 'COMPLETED', 'VERIFIED', adminNotesDraft)
                }
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors"
              >
                Selesaikan Pesanan
              </button>
              <button
                type="button"
                onClick={() =>
                  void updateOrderState(
                    selectedOrder,
                    'REJECTED',
                    'REJECTED',
                    adminNotesDraft || 'Bukti pembayaran tidak valid'
                  )
                }
                className="px-3.5 py-2 rounded-xl bg-[#FF3030]/10 hover:bg-[#FF3030]/20 border border-[#FF3030]/40 text-[#FF3030] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <XCircle className="w-4 h-4" />
                <span>Tolak</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-[#292929]">
              <button
                type="button"
                onClick={() => void handleNotifyBuyerStatus(selectedOrder)}
                className="px-4 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim Update WA API</span>
              </button>
              <a
                href={`https://wa.me/${selectedOrder.buyerPhone}?text=${encodeURIComponent(
                  `Halo ${selectedOrder.buyerName}, update pesanan ${selectedOrder.orderId}: ${getOrderStatusLabel(
                    selectedOrder.status
                  )}.`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Buka WhatsApp Manual</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      ) : null}

      {/* PRODUCT ADD/EDIT MODAL */}
      {showProductForm ? (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveProduct(e)}
            className="razent-card-elevated rounded-2xl max-w-2xl w-full p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                className="p-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-[#A1A1AA] hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-[#A1A1AA]">Nama Produk</label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Kategori</label>
                <select
                  value={pCatId}
                  onChange={(e) => setPCatId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                >
                  {(categories.length > 0 ? categories : DEFAULT_CATEGORIES).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Tipe Produk</label>
                <select
                  value={pType}
                  onChange={(e) => setPType(e.target.value as ProductType)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                >
                  <option value="account">Akun Game</option>
                  <option value="topup">Top Up</option>
                  <option value="nokos">Nokos</option>
                  <option value="voucher">Voucher</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Harga (IDR)</label>
                <input
                  type="number"
                  min={1000}
                  required
                  value={pPrice}
                  onChange={(e) => setPPrice(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Stok</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pStock}
                  onChange={(e) => setPStock(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-[#A1A1AA]">Foto Produk (URL atau Upload)</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={pImageUrl}
                    onChange={(e) => setPImageUrl(e.target.value)}
                    className="flex-1 px-3.5 py-2 rounded-xl bg-[#090909] border border-[#292929] text-xs font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                  />
                  <input
                    ref={productFileRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (!f) return;
                      void uploadAdminImage(f, 'products')
                        .then((url) => setPImageUrl(url))
                        .catch((err) =>
                          onNotify(
                            'error',
                            'Upload Gagal',
                            err instanceof Error ? err.message : String(err)
                          )
                        );
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => productFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-xs text-white transition-colors"
                  >
                    Upload
                  </button>
                </div>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-[#A1A1AA]">Deskripsi Singkat</label>
                <textarea
                  rows={2}
                  required
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <label className="text-xs text-[#A1A1AA]">Detail Lengkap</label>
                <textarea
                  rows={3}
                  value={pDetails}
                  onChange={(e) => setPDetails(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Informasi Tambahan (Key: Value per baris)</label>
                <textarea
                  rows={3}
                  value={pExtraText}
                  onChange={(e) => setPExtraText(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#090909] border border-[#292929] text-xs font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Data Diperlukan dari Pembeli (per baris)</label>
                <textarea
                  rows={3}
                  value={pRequiredText}
                  onChange={(e) => setPRequiredText(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-[#090909] border border-[#292929] text-xs text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1 text-xs text-white">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pAvailable}
                  onChange={(e) => setPAvailable(e.target.checked)}
                  className="accent-[#FF3030]"
                />
                <span>Produk Tersedia</span>
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                className="px-4 py-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-xs font-medium text-[#A1A1AA] hover:text-white transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-5 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold transition-colors"
              >
                {savingProduct ? 'Menyimpan...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* CATEGORY ADD/EDIT MODAL */}
      {showCatForm ? (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveCategory(e)}
            className="razent-card-elevated rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white">
                {editingCat ? 'Edit Kategori' : 'Tambah Kategori'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCatForm(false)}
                className="p-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-[#A1A1AA] hover:text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Nama Kategori</label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Deskripsi</label>
                <textarea
                  rows={2}
                  value={cDesc}
                  onChange={(e) => setCDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">URL Gambar Kategori</label>
                <input
                  type="text"
                  value={cImageUrl}
                  onChange={(e) => setCImageUrl(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-xs font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[#A1A1AA]">Urutan Tampil</label>
                <input
                  type="number"
                  min={0}
                  value={cSort}
                  onChange={(e) => setCSort(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#090909] border border-[#292929] text-sm font-mono-tabular text-white focus:border-[#FF3030] focus:outline-none"
                />
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={cActive}
                  onChange={(e) => setCActive(e.target.checked)}
                  className="accent-[#FF3030]"
                />
                <span>Kategori Aktif</span>
              </label>
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCatForm(false)}
                className="px-4 py-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-xs text-[#A1A1AA] hover:text-white transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingCat}
                className="px-5 py-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] text-white text-xs font-semibold transition-colors"
              >
                {savingCat ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* LIGHTBOX PROOF PREVIEW */}
      {lightboxUrl ? (
        <div
          onClick={() => setLightboxUrl('')}
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl('')}
            aria-label="Tutup pratinjau"
            className="absolute top-5 right-5 p-2.5 rounded-xl bg-[#151515] hover:bg-[#1f1f1f] border border-[#292929] text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Bukti Transfer Pembeli"
            className="max-w-full max-h-[88vh] rounded-2xl object-contain"
          />
        </div>
      ) : null}
    </div>
  );
}
