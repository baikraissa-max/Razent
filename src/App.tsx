import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  AppPage,
  CartItem,
  Category,
  LocalOrderSession,
  OrderItem,
  OrderRecord,
  Product,
  PublicSettings,
  UserProfile,
  VerifiedReview,
} from './types';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import { DEFAULT_CATEGORIES, DEFAULT_PUBLIC_SETTINGS } from './lib/demoData';
import { toDateObj } from './lib/format';
import { safeFetchJson } from './lib/http';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConfirmModal, ToastContainer, type ConfirmState, type ToastItem } from './components/ToastAndConfirm';
import { Navbar } from './components/Navbar';
import {
  CartPage,
  CatalogPage,
  CategoriesPage,
  CheckoutPage,
  HistoryPage,
  HomePage,
  ProductDetailPage,
  ProfilePage,
  SupportPage,
} from './components/StorefrontPages';
import { PaymentPage, TrackingPage } from './components/PaymentAndTracking';
import { AdminDashboard } from './components/AdminDashboard';

const CART_STORAGE_KEY = 'razent_cart_v1';
const ORDERS_STORAGE_KEY = 'razent_orders_v1';

function readInitialHashPage(): AppPage {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  const valid: AppPage[] = [
    'home',
    'catalog',
    'categories',
    'product',
    'cart',
    'checkout',
    'payment',
    'tracking',
    'history',
    'support',
    'profile',
    'admin',
  ];
  return valid.includes(hash as AppPage) ? (hash as AppPage) : 'home';
}

function RazentApp() {
  const [page, setPage] = useState<AppPage>(() => readInitialHashPage());
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [trackingPrefill, setTrackingPrefill] = useState<{ orderId?: string; last4?: string }>({});

  // Global Auth & RBAC State
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userOrders, setUserOrders] = useState<OrderRecord[]>([]);
  const cartHydratedUidRef = useRef<string | null>(null);

  const [firestoreCategories, setFirestoreCategories] = useState<Category[]>([]);
  const [firestoreProducts, setFirestoreProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<VerifiedReview[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [publicSettings, setPublicSettings] = useState<PublicSettings>(DEFAULT_PUBLIC_SETTINGS);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  const [localOrders, setLocalOrders] = useState<LocalOrderSession[]>(() => {
    try {
      const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as LocalOrderSession[]) : [];
    } catch {
      return [];
    }
  });

  const [activeOrder, setActiveOrder] = useState<LocalOrderSession | null>(() => {
    try {
      const raw = localStorage.getItem(ORDERS_STORAGE_KEY);
      const list = raw ? (JSON.parse(raw) as LocalOrderSession[]) : [];
      return list[0] || null;
    } catch {
      return null;
    }
  });

  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const notify = useCallback(
    (type: 'success' | 'error' | 'info', title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    []
  );

  const navigate = useCallback((nextPage: AppPage) => {
    setPage(nextPage);
    window.location.hash = nextPage === 'home' ? '' : `#/${nextPage}`;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => setPage(readInitialHashPage());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore quota error
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(localOrders));
    } catch {
      // ignore quota error
    }
  }, [localOrders]);

  // Public Firestore listeners for categories, products, verified reviews, and storefront QRIS/website settings
  useEffect(() => {
    const catQ = query(collection(db, 'categories'), orderBy('sortOrder', 'asc'), limit(50));
    const unsubCats = onSnapshot(
      catQ,
      (snap) => {
        setFirestoreCategories(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Category, 'id'>) }))
            .filter((c) => c.isActive !== false)
        );
      },
      (err) => {
        setCatalogError('Gagal memuat kategori dari Firestore.');
        handleFirestoreError(err, OperationType.LIST, 'categories');
      }
    );

    const prodQ = query(collection(db, 'products'), orderBy('createdAt', 'desc'), limit(100));
    const unsubProds = onSnapshot(
      prodQ,
      (snap) => {
        setFirestoreProducts(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Product, 'id'>) }))
        );
        setCatalogLoading(false);
      },
      (err) => {
        setCatalogError('Gagal memuat produk dari Firestore.');
        setCatalogLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'products');
      }
    );

    const reviewsQ = query(collection(db, 'reviews'), orderBy('createdAt', 'desc'), limit(18));
    const unsubReviews = onSnapshot(
      reviewsQ,
      (snap) => {
        setReviews(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<VerifiedReview, 'id'>) }))
        );
      },
      () => {
        // Keep empty array if collection does not exist yet
      }
    );

    const unsubSettings = onSnapshot(
      doc(db, 'admin_settings', 'public'),
      (snap) => {
        if (snap.exists()) {
          setPublicSettings({ ...DEFAULT_PUBLIC_SETTINGS, ...(snap.data() as PublicSettings) });
        }
      },
      () => {
        // Keep defaults if settings doc not initialized yet
      }
    );

    return () => {
      unsubCats();
      unsubProds();
      unsubReviews();
      unsubSettings();
    };
  }, []);

  // Global Firebase Auth + Server Admin Verification + Profile & User Orders Listeners
  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubUserOrders: (() => void) | null = null;
    let cancelled = false;

    const unsubAuth = onAuthStateChanged(auth, async (currentUser) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubUserOrders) {
        unsubUserOrders();
        unsubUserOrders = null;
      }

      setUser(currentUser);
      if (!currentUser || !currentUser.emailVerified) {
        setIsAdmin(false);
        setUserProfile(null);
        setUserOrders([]);
        cartHydratedUidRef.current = null;
        setAuthReady(true);
        return;
      }

      // 1. Server-side + RBAC Admin Check
      let confirmedAdmin = false;
      try {
        const emailMatch =
          (currentUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
        const idToken = await currentUser.getIdToken();
        const verifyRes = await safeFetchJson<{ isAdmin?: boolean }>('/api/admin/verify', {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (verifyRes.ok && verifyRes.data) {
          confirmedAdmin = Boolean(verifyRes.data.isAdmin);
        } else if (emailMatch) {
          confirmedAdmin = true;
        }
      } catch {
        confirmedAdmin =
          (currentUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
      }
      if (!cancelled) {
        setIsAdmin(confirmedAdmin);
      }

      // 2. Ensure /users/{uid} Profile Doc Exists & Subscribe
      const userDocRef = doc(db, 'users', currentUser.uid);
      try {
        const existingProfile = await getDoc(userDocRef);
        if (!existingProfile.exists() && currentUser.email) {
          await setDoc(userDocRef, {
            uid: currentUser.uid,
            email: currentUser.email,
            displayName: (currentUser.displayName || currentUser.email.split('@')[0] || 'Pengguna').slice(
              0,
              100
            ),
            whatsapp: '',
            photoUrl: (currentUser.photoURL || '').slice(0, 1000),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-fatal if rules block edge cases
      }

      unsubProfile = onSnapshot(
        userDocRef,
        (snap) => {
          if (snap.exists()) {
            setUserProfile(snap.data() as UserProfile);
          }
        },
        () => {
          // ignore
        }
      );

      // 3. Subscribe to logged-in user's own orders (client-sorted, no composite index needed)
      const myOrdersQ = query(
        collection(db, 'orders'),
        where('buyerUid', '==', currentUser.uid),
        limit(50)
      );
      unsubUserOrders = onSnapshot(
        myOrdersQ,
        (snap) => {
          const list = snap.docs
            .map((d) => d.data() as OrderRecord)
            .sort((a, b) => {
              const ta = toDateObj(a.createdAt)?.getTime() || 0;
              const tb = toDateObj(b.createdAt)?.getTime() || 0;
              return tb - ta;
            });
          setUserOrders(list);
        },
        () => {
          // ignore
        }
      );

      if (!cancelled) {
        setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubUserOrders) unsubUserOrders();
    };
  }, []);

  const activeCategories =
    firestoreCategories.length > 0 ? firestoreCategories : DEFAULT_CATEGORIES;
  const activeProducts = firestoreProducts;

  // Hydrate per-user saved cart from /user_carts/{uid} once per signed-in session after catalog loads
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified || catalogLoading) return;
    if (cartHydratedUidRef.current === user.uid) return;

    let cancelled = false;
    void (async () => {
      try {
        const snap = await getDoc(doc(db, 'user_carts', user.uid));
        if (cancelled) return;
        if (snap.exists()) {
          const remoteItems = (snap.data()?.items || []) as Array<{
            productId?: string;
            quantity?: number;
          }>;
          const hydrated: CartItem[] = [];
          for (const entry of remoteItems) {
            const matched = firestoreProducts.find((p) => p.id === entry.productId);
            if (matched && matched.isAvailable && matched.stock > 0) {
              hydrated.push({
                product: matched,
                quantity: Math.max(1, Math.min(matched.stock, Number(entry.quantity || 1))),
              });
            }
          }
          if (hydrated.length > 0) {
            setCart((prev) => (prev.length > 0 ? prev : hydrated));
          }
        }
      } catch {
        // ignore if empty
      } finally {
        if (!cancelled) {
          cartHydratedUidRef.current = user.uid;
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, user, catalogLoading, firestoreProducts]);

  // Persist cart changes to /user_carts/{uid} for signed-in verified users
  useEffect(() => {
    if (!user || !user.emailVerified || cartHydratedUidRef.current !== user.uid) return;
    const timer = setTimeout(() => {
      void setDoc(doc(db, 'user_carts', user.uid), {
        uid: user.uid,
        items: cart.slice(0, 30).map((c) => ({
          productId: c.product.id,
          quantity: c.quantity,
        })),
        updatedAt: serverTimestamp(),
      }).catch(() => {
        // non-blocking cart sync
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [cart, user]);

  const handleLoginGoogle = async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      notify('success', 'Berhasil Masuk', `Selamat datang, ${cred.user.displayName || cred.user.email}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal login dengan Google.';
      notify('error', 'Login Gagal', msg);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
    setIsAdmin(false);
    setUserProfile(null);
    setUserOrders([]);
    setLocalOrders((prev) => prev.filter((s) => !s.buyerUid));
    setActiveOrder(null);
    cartHydratedUidRef.current = null;
    if (page === 'admin') {
      navigate('home');
    }
    notify('info', 'Anda telah keluar dari akun');
  };

  const handleSaveProfile = async (displayName: string, whatsapp: string) => {
    if (!user || !user.email) return;
    const cleanName = displayName.trim().slice(0, 100);
    const cleanWa = whatsapp.trim().slice(0, 30);
    if (cleanName.length < 2) {
      notify('error', 'Nama minimal 2 karakter');
      return;
    }
    try {
      const refDoc = doc(db, 'users', user.uid);
      const existing = await getDoc(refDoc);
      if (existing.exists()) {
        await updateDoc(refDoc, {
          displayName: cleanName,
          whatsapp: cleanWa,
          photoUrl: (user.photoURL || '').slice(0, 1000),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(refDoc, {
          uid: user.uid,
          email: user.email,
          displayName: cleanName,
          whatsapp: cleanWa,
          photoUrl: (user.photoURL || '').slice(0, 1000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      notify('success', 'Profil Diperbarui');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    }
  };

  // Merged Order History (Firestore buyer orders + user-isolated local sessions)
  const mergedHistorySessions = useMemo<LocalOrderSession[]>(() => {
    const map = new Map<string, LocalOrderSession>();
    for (const s of localOrders) {
      if (user ? s.buyerUid && s.buyerUid !== user.uid : Boolean(s.buyerUid)) {
        continue;
      }
      map.set(s.orderId, s);
    }
    for (const o of userOrders) {
      const dt = toDateObj(o.createdAt);
      map.set(o.orderId, {
        orderId: o.orderId,
        trackingToken: o.trackingToken,
        buyerUid: o.buyerUid || user?.uid,
        buyerEmail: o.buyerEmail,
        buyerName: o.buyerName,
        buyerPhone: o.buyerPhone,
        buyerPhoneLast4: o.buyerPhoneLast4,
        accountDetails: o.accountDetails,
        items: o.items,
        totalAmount: o.totalAmount,
        status: o.status,
        paymentStatus: o.paymentStatus,
        proofUrl: o.proofUrl,
        adminNotes: o.adminNotes,
        createdAtIso: dt ? dt.toISOString() : new Date().toISOString(),
      });
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.createdAtIso).getTime() - new Date(a.createdAtIso).getTime()
    );
  }, [localOrders, userOrders, user]);

  const addToCart = (product: Product, qty = 1) => {
    if (!product.isAvailable || product.stock <= 0) {
      notify('error', 'Stok Habis', `${product.name} sedang tidak tersedia.`);
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock, existing.quantity + qty);
        return prev.map((i) => (i.product.id === product.id ? { ...i, quantity: nextQty } : i));
      }
      return [...prev, { product, quantity: Math.min(product.stock, qty) }];
    });
    notify('success', 'Ditambahkan ke Keranjang', `${product.name} (${qty}x)`);
  };

  const handleBuyNow = (product: Product, qty = 1) => {
    if (!product.isAvailable || product.stock <= 0) {
      notify('error', 'Stok Habis');
      return;
    }
    setCart([{ product, quantity: Math.min(product.stock, qty) }]);
    navigate('checkout');
  };

  const handleRemoveCartItem = (productId: string, productName: string) => {
    setConfirmState({
      open: true,
      title: 'Hapus dari Keranjang?',
      description: `Hapus "${productName}" dari keranjang belanja Anda?`,
      confirmLabel: 'Hapus',
      tone: 'danger',
      onConfirm: () => {
        setCart((prev) => prev.filter((i) => i.product.id !== productId));
        setConfirmState(null);
      },
    });
  };

  const handleCheckoutSubmit = async (payload: {
    buyerName: string;
    buyerEmail: string;
    buyerPhone: string;
    accountDetails: string;
  }) => {
    setCheckoutBusy(true);
    try {
      const prepRes = await safeFetchJson<{
        error?: string;
        orderId: string;
        buyerName: string;
        buyerEmail?: string;
        buyerPhone: string;
        buyerPhoneLast4: string;
        accountDetails: string;
        items: OrderItem[];
        totalAmount: number;
        trackingToken: string;
        verifyHash: string;
        serverSignature: string;
      }>('/api/orders/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: cart.map((c) => ({ productId: c.product.id, quantity: c.quantity })),
          buyerName: payload.buyerName,
          buyerEmail: payload.buyerEmail,
          buyerPhone: payload.buyerPhone,
          accountDetails: payload.accountDetails,
        }),
      });
      const prepData = prepRes.data;
      if (!prepRes.ok || !prepData || !prepData.orderId) {
        notify(
          'error',
          'Checkout Ditolak Server',
          prepRes.error || prepData?.error || 'Validasi pesanan gagal.'
        );
        return;
      }

      const itemsSummary = prepData.items
        .map((i) => `${i.productName} (${i.quantity}x)`)
        .join(', ')
        .slice(0, 300);

      // Atomic Firestore batch write: orders/{orderId} + order_tracking/{orderId}
      const batch = writeBatch(db);
      batch.set(doc(db, 'orders', prepData.orderId), {
        orderId: prepData.orderId,
        buyerUid: user?.uid || '',
        buyerEmail: prepData.buyerEmail || payload.buyerEmail,
        buyerName: prepData.buyerName,
        buyerPhone: prepData.buyerPhone,
        buyerPhoneLast4: prepData.buyerPhoneLast4,
        accountDetails: prepData.accountDetails,
        items: prepData.items,
        totalAmount: prepData.totalAmount,
        paymentMethod: 'QRIS_MANUAL',
        status: 'WAITING_PAYMENT',
        paymentStatus: 'UNPAID',
        proofUrl: '',
        proofPath: '',
        trackingToken: prepData.trackingToken,
        whatsappStatus: 'NOT_SENT',
        whatsappError: '',
        adminNotes: '',
        serverSignature: prepData.serverSignature,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'order_tracking', prepData.orderId), {
        orderId: prepData.orderId,
        itemsSummary,
        totalAmount: prepData.totalAmount,
        status: 'WAITING_PAYMENT',
        paymentStatus: 'UNPAID',
        verifyHash: prepData.verifyHash,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `orders/${prepData.orderId}`);
      }

      const session: LocalOrderSession = {
        orderId: prepData.orderId,
        trackingToken: prepData.trackingToken,
        buyerUid: user?.uid || '',
        buyerEmail: prepData.buyerEmail || payload.buyerEmail,
        buyerName: prepData.buyerName,
        buyerPhone: prepData.buyerPhone,
        buyerPhoneLast4: prepData.buyerPhoneLast4,
        accountDetails: prepData.accountDetails,
        items: prepData.items,
        totalAmount: prepData.totalAmount,
        status: 'WAITING_PAYMENT',
        paymentStatus: 'UNPAID',
        createdAtIso: new Date().toISOString(),
      };

      setLocalOrders((prev) => [session, ...prev]);
      setActiveOrder(session);
      setCart([]);
      notify('success', 'Pesanan Dibuat', `ID Transaksi: ${prepData.orderId}`);
      navigate('payment');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal membuat pesanan.';
      notify('error', 'Checkout Gagal', msg);
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleOrderSessionUpdated = (updated: LocalOrderSession) => {
    setActiveOrder(updated);
    setLocalOrders((prev) => prev.map((o) => (o.orderId === updated.orderId ? updated : o)));
  };

  const handleRefreshHistoryStatuses = async () => {
    const updatedList: LocalOrderSession[] = [];
    for (const s of localOrders) {
      try {
        const res = await safeFetchJson<{
          status: OrderRecord['status'];
          paymentStatus: OrderRecord['paymentStatus'];
        }>('/api/orders/track', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: s.orderId, phoneLast4: s.buyerPhoneLast4 }),
        });
        if (res.ok && res.data) {
          updatedList.push({
            ...s,
            status: res.data.status,
            paymentStatus: res.data.paymentStatus,
          });
        } else {
          updatedList.push(s);
        }
      } catch {
        updatedList.push(s);
      }
    }
    setLocalOrders(updatedList);
    notify('success', 'Status Riwayat Diperbarui');
  };

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="min-h-screen bg-[#090909] text-white flex flex-col overflow-x-hidden">
      <Navbar
        currentPage={page}
        cartCount={cartCount}
        user={user}
        isAdmin={isAdmin}
        settings={publicSettings}
        onLoginGoogle={() => void handleLoginGoogle()}
        onLogout={() => void handleLogout()}
        onNavigate={navigate}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-8 pb-24 md:pb-14">
        {catalogError ? (
          <div className="mb-6 rounded-2xl bg-[#FF3030]/10 border border-[#FF3030]/40 px-4 py-3 text-sm text-[#FF3030]">
            {catalogError}
          </div>
        ) : null}

        {page === 'home' ? (
          <HomePage
            categories={activeCategories}
            products={activeProducts}
            reviews={reviews}
            loading={catalogLoading}
            settings={publicSettings}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSearchSubmit={(q) => {
              setSearchQuery(q);
              setSelectedCategoryId('all');
              navigate('catalog');
            }}
            onNavigate={navigate}
            onSelectCategory={(catId) => setSelectedCategoryId(catId)}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              navigate('product');
            }}
            onBuyNow={(p) => handleBuyNow(p, 1)}
            onNotify={notify}
          />
        ) : null}

        {page === 'catalog' ? (
          <CatalogPage
            categories={activeCategories}
            products={activeProducts}
            selectedCategoryId={selectedCategoryId}
            searchQuery={searchQuery}
            loading={catalogLoading}
            onSearchChange={setSearchQuery}
            onSelectCategory={setSelectedCategoryId}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              navigate('product');
            }}
            onBuyNow={(p) => handleBuyNow(p, 1)}
          />
        ) : null}

        {page === 'categories' ? (
          <CategoriesPage
            categories={activeCategories}
            products={activeProducts}
            onSelectCategory={setSelectedCategoryId}
            onNavigate={navigate}
          />
        ) : null}

        {page === 'product' ? (
          <ProductDetailPage
            product={selectedProduct}
            categories={activeCategories}
            allProducts={activeProducts}
            onBack={() => navigate('catalog')}
            onSelectProduct={(p) => {
              setSelectedProduct(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onAddToCart={(p, qty) => addToCart(p, qty)}
            onBuyNow={handleBuyNow}
          />
        ) : null}

        {page === 'cart' ? (
          <CartPage
            items={cart}
            onUpdateQty={(pid, qty) =>
              setCart((prev) =>
                prev.map((i) =>
                  i.product.id === pid ? { ...i, quantity: Math.max(1, Math.min(i.product.stock, qty)) } : i
                )
              )
            }
            onRemoveItem={handleRemoveCartItem}
            onCheckout={() => navigate('checkout')}
            onBrowseCatalog={() => navigate('catalog')}
          />
        ) : null}

        {page === 'checkout' ? (
          <CheckoutPage
            items={cart}
            submitting={checkoutBusy}
            user={user}
            userProfile={userProfile}
            onBackToCart={() => navigate('cart')}
            onSubmitCheckout={handleCheckoutSubmit}
          />
        ) : null}

        {page === 'payment' ? (
          <PaymentPage
            session={activeOrder}
            settings={publicSettings}
            onRequestConfirm={(opts) =>
              setConfirmState({
                open: true,
                title: opts.title,
                description: opts.description,
                confirmLabel: opts.confirmLabel,
                onConfirm: async () => {
                  setConfirmBusy(true);
                  try {
                    await opts.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmState(null);
                  }
                },
              })
            }
            onOrderUpdated={handleOrderSessionUpdated}
            onNotify={notify}
            onGoToTracking={(oid, last4) => {
              setTrackingPrefill({ orderId: oid, last4 });
              navigate('tracking');
            }}
          />
        ) : null}

        {page === 'tracking' ? (
          <TrackingPage
            initialOrderId={trackingPrefill.orderId}
            initialPhoneLast4={trackingPrefill.last4}
          />
        ) : null}

        {page === 'history' ? (
          <HistoryPage
            sessions={mergedHistorySessions}
            categories={activeCategories}
            products={activeProducts}
            user={user}
            onLoginGoogle={() => void handleLoginGoogle()}
            onOpenOrder={(s) => {
              setActiveOrder(s);
              navigate('payment');
            }}
            onRefreshStatuses={handleRefreshHistoryStatuses}
            onNavigate={navigate}
            onNotify={notify}
          />
        ) : null}

        {page === 'support' ? <SupportPage settings={publicSettings} /> : null}

        {page === 'profile' ? (
          <ProfilePage
            user={user}
            authReady={authReady}
            isAdmin={isAdmin}
            userProfile={userProfile}
            onLoginGoogle={() => void handleLoginGoogle()}
            onLogout={() => void handleLogout()}
            onSaveProfile={handleSaveProfile}
            onNavigate={navigate}
          />
        ) : null}

        {page === 'admin' ? (
          <AdminDashboard
            user={user}
            authReady={authReady}
            isAdminUser={isAdmin}
            categories={firestoreCategories}
            products={firestoreProducts}
            publicSettings={publicSettings}
            onLoginGoogle={() => void handleLoginGoogle()}
            onLogout={() => void handleLogout()}
            onRequestConfirm={(opts) =>
              setConfirmState({
                open: true,
                title: opts.title,
                description: opts.description,
                confirmLabel: opts.confirmLabel,
                tone: opts.tone,
                onConfirm: async () => {
                  setConfirmBusy(true);
                  try {
                    await opts.onConfirm();
                  } finally {
                    setConfirmBusy(false);
                    setConfirmState(null);
                  }
                },
              })
            }
            onNotify={notify}
          />
        ) : null}
      </main>

      {/* Professional Storefront Footer */}
      <footer className="border-t border-[#292929] bg-[#090909] pb-24 md:pb-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 text-xs text-[#A1A1AA]">
          <div className="space-y-2.5">
            <p className="font-display text-base font-bold text-white">
              RAZENT<span className="text-[#FF3030]">.ID</span>
            </p>
            <p className="leading-relaxed">
              {publicSettings.tagline} Marketplace akun game dan produk digital dengan verifikasi QRIS manual.
            </p>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-white uppercase tracking-wider">Kategori</p>
            <ul className="space-y-1.5">
              {activeCategories.slice(0, 6).map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      navigate('catalog');
                    }}
                    className="hover:text-white transition-colors"
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-white uppercase tracking-wider">Layanan Pembeli</p>
            <ul className="space-y-1.5">
              <li>
                <button type="button" onClick={() => navigate('catalog')} className="hover:text-white">
                  Katalog Produk
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('tracking')} className="hover:text-white">
                  Lacak Status Pesanan
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('history')} className="hover:text-white">
                  Riwayat Transaksi
                </button>
              </li>
              <li>
                <button type="button" onClick={() => navigate('support')} className="hover:text-white">
                  Kontak & Bantuan
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-white uppercase tracking-wider">Operasional & Akun</p>
            <p>Jam Layanan: {publicSettings.supportHours}</p>
            <p>Email: {publicSettings.supportEmail}</p>
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="inline-flex items-center gap-1.5 text-white hover:text-[#FF3030] font-medium pt-1 transition-colors"
            >
              {user ? 'Profil Akun Saya' : 'Masuk dengan Google'}
            </button>
            {isAdmin ? (
              <div>
                <button
                  type="button"
                  onClick={() => navigate('admin')}
                  className="inline-flex items-center gap-1.5 text-[#FF3030] hover:underline font-semibold pt-1"
                >
                  Dashboard Admin
                </button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="border-t border-[#292929] py-4 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#A1A1AA]">
          <p>© {new Date().getFullYear()} {publicSettings.storeName}. Seluruh hak cipta dilindungi.</p>
          <p>Pembayaran QRIS Manual · Verifikasi Transaksi Terpusat</p>
        </div>
      </footer>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
      <ConfirmModal
        state={confirmState}
        busy={confirmBusy}
        onClose={() => !confirmBusy && setConfirmState(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <RazentApp />
    </ErrorBoundary>
  );
}
