import { useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import { motion } from 'motion/react';
import { Home, LayoutGrid, ReceiptText, ShieldCheck, ShoppingCart, User } from 'lucide-react';
import type { AppPage, PublicSettings } from '../types';
import { DEFAULT_BRAND_LOGO } from '../lib/demoData';

interface NavbarProps {
  currentPage: AppPage;
  cartCount: number;
  user: FirebaseUser | null;
  isAdmin: boolean;
  settings?: PublicSettings;
  onLoginGoogle: () => void;
  onLogout: () => void;
  onNavigate: (page: AppPage) => void;
}

export function Navbar({
  currentPage,
  cartCount,
  isAdmin,
  settings,
  onNavigate,
}: NavbarProps) {
  const [logoFailed, setLogoFailed] = useState(false);

  const showLogo = settings?.showLogo !== false;
  const logoSrc = settings?.logoUrl?.trim() || DEFAULT_BRAND_LOGO;
  const logoSize = settings?.logoSize || 'md';
  const storeName = settings?.storeName?.trim() || 'RAZENT.ID';
  const dotIdx = storeName.indexOf('.');
  const brandMain = dotIdx > 0 ? storeName.slice(0, dotIdx) : storeName;
  const brandAccent = dotIdx > 0 ? storeName.slice(dotIdx) : '';

  useEffect(() => {
    setLogoFailed(false);
  }, [logoSrc]);

  const logoSizeClass =
    logoSize === 'sm'
      ? 'w-7 h-7'
      : logoSize === 'lg'
      ? 'w-9 h-9 sm:w-10 sm:h-10'
      : 'w-8 h-8 sm:w-9 sm:h-9';

  const bottomTabs: Array<{ id: AppPage; label: string; icon: typeof Home }> = [
    { id: 'home', label: 'Beranda', icon: Home },
    { id: 'catalog', label: 'Produk', icon: LayoutGrid },
    { id: 'history', label: 'Pesanan', icon: ReceiptText },
    { id: 'profile', label: 'Akun', icon: User },
  ];

  const isTabActive = (tabId: AppPage): boolean => {
    if (tabId === 'home') return currentPage === 'home';
    if (tabId === 'catalog') {
      return currentPage === 'catalog' || currentPage === 'product' || currentPage === 'categories';
    }
    if (tabId === 'history') {
      return currentPage === 'history' || currentPage === 'tracking' || currentPage === 'payment';
    }
    if (tabId === 'profile') {
      return currentPage === 'profile' || currentPage === 'support' || currentPage === 'admin';
    }
    return false;
  };

  return (
    <>
      {/* Sticky Compact Header: Logo + RAZENT.ID Left — Desktop Links Center — Cart Icon w/ Badge Right */}
      <header className="sticky top-0 z-40 border-b border-[#292929] bg-[#090909]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-6">
          {/* Left: Brand Logo & RAZENT.ID Wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="inline-flex items-center gap-2.5 font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3030] rounded-lg"
          >
            {showLogo && logoSrc && !logoFailed ? (
              <img
                src={logoSrc}
                alt={storeName}
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className={`${logoSizeClass} rounded-lg object-cover border border-[#292929] bg-[#090909] shrink-0 block`}
              />
            ) : null}
            <span className="inline-flex items-center leading-none">
              {brandMain}
              {brandAccent ? <span className="text-[#FF3030]">{brandAccent}</span> : null}
            </span>
          </button>

          {/* Center: Desktop Navigation (matches the exact 4 core sections + admin if verified) */}
          <nav aria-label="Navigasi Utama" className="hidden md:flex items-center gap-7">
            {bottomTabs.map((tab) => {
              const active = isTabActive(tab.id);
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onNavigate(tab.id)}
                  className={`text-sm font-medium whitespace-nowrap shrink-0 transition-colors py-1.5 border-b-2 ${
                    active
                      ? 'text-[#FF3030] border-[#FF3030]'
                      : 'text-[#A1A1AA] border-transparent hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className={`text-sm font-semibold whitespace-nowrap shrink-0 transition-colors py-1.5 border-b-2 inline-flex items-center gap-1.5 ${
                  currentPage === 'admin'
                    ? 'text-[#FF3030] border-[#FF3030]'
                    : 'text-[#FF3030] border-transparent hover:text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Admin</span>
              </button>
            ) : null}
          </nav>

          {/* Right: Cart Icon with Quantity Badge */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              aria-label={`Keranjang Belanja (${cartCount} produk)`}
              className={`relative inline-flex items-center justify-center min-w-[44px] min-h-[44px] px-2.5 sm:px-3.5 rounded-xl border transition-colors ${
                currentPage === 'cart' || currentPage === 'checkout'
                  ? 'bg-[#FF3030]/15 border-[#FF3030] text-white'
                  : 'bg-[#151515] hover:bg-[#1f1f1f] border-[#292929] text-white'
              }`}
            >
              <ShoppingCart className="w-5 h-5 text-white" />
              <span className="hidden sm:inline ml-2 text-xs font-medium">Keranjang</span>
              <span className="ml-1.5 font-mono-tabular text-[11px] font-bold bg-[#FF3030] text-white px-1.5 py-0.5 rounded-full min-w-[20px] text-center leading-none">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Fixed 4-Menu Mobile Bottom Navigation: Beranda | Produk | Pesanan | Akun */}
      <nav
        aria-label="Navigasi Bawah"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#090909] border-t border-[#292929] pb-safe"
      >
        <div className="grid grid-cols-4 items-stretch h-16">
          {bottomTabs.map((tab) => {
            const Icon = tab.icon;
            const active = isTabActive(tab.id);
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onNavigate(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 min-h-[48px] transition-colors focus-visible:outline-none ${
                  active ? 'text-[#FF3030]' : 'text-[#A1A1AA] hover:text-white'
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="razent-bottom-nav-indicator"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute top-0 left-3 right-3 h-[2.5px] rounded-b-full bg-[#FF3030]"
                  />
                ) : null}
                <Icon
                  className="w-5 h-5 shrink-0"
                  strokeWidth={active ? 2.25 : 1.75}
                />
                <span className="text-[11px] font-medium leading-none tracking-tight whitespace-nowrap">
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
