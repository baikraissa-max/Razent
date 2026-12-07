import { useCallback, useEffect, useRef, useState } from 'react';
import { HERO_SHOWCASE_IMAGE } from '../lib/demoData';

interface BannerSlide {
  id: string;
  topRibbon: string;
  title: string;
  subtitle: string;
  bottomRibbon: string;
}

const CUSTOM_SLIDES: BannerSlide[] = [
  {
    id: 'akun-game',
    topRibbon: 'KATALOG AKUN GAME PILIHAN',
    title: 'Akun Game',
    subtitle: 'Pilih akun MLBB, Free Fire, Robux dan game lainnya.',
    bottomRibbon: 'STOK TERVERIFIKASI · PROSES AMAN · RAZENT.ID',
  },
  {
    id: 'top-up',
    topRibbon: 'LAYANAN PENGISIAN RESMI',
    title: 'Top Up',
    subtitle: 'Layanan top up game, proses cepat dan aman.',
    bottomRibbon: 'DIAMOND · UC · ROBUX · TRANSAKSI TERPANTAU',
  },
  {
    id: 'nomor-virtual',
    topRibbon: 'VERIFIKASI OTP & LAYANAN DIGITAL',
    title: 'Nomor Virtual',
    subtitle: 'Verifikasi pembayaran QRIS terpusat.',
    bottomRibbon: 'PEMBAYARAN QRIS MANUAL · VERIFIKASI ADMIN RESMI',
  },
];

function VectorBannerSlide({ slide }: { slide: BannerSlide }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1200 670"
      className="w-full h-full block select-none"
      role="img"
      aria-label={`${slide.title} - ${slide.subtitle}`}
    >
      <rect width="1200" height="670" fill="#090909" />

      <g stroke="#151515" strokeWidth="1">
        <line x1="150" y1="0" x2="150" y2="670" />
        <line x1="300" y1="0" x2="300" y2="670" />
        <line x1="450" y1="0" x2="450" y2="670" />
        <line x1="600" y1="0" x2="600" y2="670" />
        <line x1="750" y1="0" x2="750" y2="670" />
        <line x1="900" y1="0" x2="900" y2="670" />
        <line x1="1050" y1="0" x2="1050" y2="670" />
        <line x1="0" y1="168" x2="1200" y2="168" />
        <line x1="0" y1="335" x2="1200" y2="335" />
        <line x1="0" y1="502" x2="1200" y2="502" />
      </g>

      <g stroke="#292929" strokeWidth="2" fill="none">
        <polyline points="48,180 48,148 80,148" />
        <polyline points="1152,180 1152,148 1120,148" />
        <polyline points="48,490 48,522 80,522" />
        <polyline points="1152,490 1152,522 1120,522" />
      </g>

      {/* Top slanted ribbon */}
      <polygon points="0,38 1200,14 1200,94 0,118" fill="#B51220" />
      <polygon points="0,118 1200,94 1200,102 0,126" fill="#FF3030" />
      <g transform="rotate(-1.15 600 66)">
        <text
          x="600"
          y="74"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="Outfit, 'DM Sans', Arial, sans-serif"
          fontSize="22"
          fontWeight="700"
          letterSpacing="4"
        >
          {slide.topRibbon}
        </text>
      </g>

      {/* Center headline & subtitle */}
      <rect x="556" y="246" width="88" height="5" rx="2.5" fill="#FF3030" />
      <text
        x="600"
        y="334"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="Outfit, 'DM Sans', Arial, sans-serif"
        fontSize="74"
        fontWeight="800"
        letterSpacing="-1"
      >
        {slide.title}
      </text>
      <text
        x="600"
        y="394"
        textAnchor="middle"
        fill="#A1A1AA"
        fontFamily="'DM Sans', Arial, sans-serif"
        fontSize="26"
        fontWeight="500"
      >
        {slide.subtitle}
      </text>

      {/* Bottom slanted ribbon */}
      <polygon points="0,564 1200,540 1200,548 0,572" fill="#FF3030" />
      <polygon points="0,572 1200,548 1200,628 0,652" fill="#B51220" />
      <g transform="rotate(-1.15 600 600)">
        <text
          x="600"
          y="608"
          textAnchor="middle"
          fill="#FFFFFF"
          fontFamily="Outfit, 'DM Sans', Arial, sans-serif"
          fontSize="20"
          fontWeight="700"
          letterSpacing="3"
        >
          {slide.bottomRibbon}
        </text>
      </g>
    </svg>
  );
}

export function HeroBannerCarousel({ heroImageUrl }: { heroImageUrl?: string }) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [slide1Failed, setSlide1Failed] = useState(false);
  const totalSlides = 4;

  const trimmedCustom = heroImageUrl?.trim() || '';
  const slide1Src =
    trimmedCustom && trimmedCustom !== HERO_SHOWCASE_IMAGE ? trimmedCustom : '/hero-razent-v4.svg';

  useEffect(() => {
    setSlide1Failed(false);
  }, [slide1Src]);

  const goToSlide = useCallback((index: number, behavior: ScrollBehavior = 'smooth') => {
    const track = trackRef.current;
    if (!track) return;
    const bounded = ((index % totalSlides) + totalSlides) % totalSlides;
    track.scrollTo({
      left: bounded * track.clientWidth,
      behavior,
    });
    setActiveIndex(bounded);
  }, []);

  useEffect(() => {
    if (isPaused) return;
    const mediaQuery =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    if (mediaQuery?.matches) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        const next = (prev + 1) % totalSlides;
        const track = trackRef.current;
        if (track) {
          track.scrollTo({
            left: next * track.clientWidth,
            behavior: 'smooth',
          });
        }
        return next;
      });
    }, 5000);

    return () => window.clearInterval(timer);
  }, [isPaused]);

  useEffect(() => {
    const handleResize = () => {
      const track = trackRef.current;
      if (!track) return;
      track.scrollTo({
        left: activeIndex * track.clientWidth,
        behavior: 'auto',
      });
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [activeIndex]);

  const handleTrackScroll = () => {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const idx = Math.round(track.scrollLeft / track.clientWidth);
    const bounded = Math.max(0, Math.min(totalSlides - 1, idx));
    if (bounded !== activeIndex) {
      setActiveIndex(bounded);
    }
  };

  return (
    <div className="w-full">
      {/* Clean Banner Frame: 1px #292929 border, 20px radius, 1200/670 aspect-ratio, zero shadows/glow/overlays */}
      <div
        className="w-full aspect-[1200/670] rounded-[20px] border border-[#292929] overflow-hidden bg-[#090909]"
        onTouchStart={() => setIsPaused(true)}
        onTouchEnd={() => setIsPaused(false)}
        onTouchCancel={() => setIsPaused(false)}
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
      >
        <div
          ref={trackRef}
          onScroll={handleTrackScroll}
          role="region"
          aria-roledescription="carousel"
          aria-label="Banner Promosi RAZENT.ID"
          className="w-full h-full flex overflow-x-auto snap-x snap-mandatory scroll-smooth no-scrollbar touch-pan-x"
        >
          {/* Slide 1: hero-razent-v4.svg ("Welcome to Razent id") */}
          <div className="w-full h-full shrink-0 snap-center bg-[#090909]">
            {slide1Failed ? (
              <VectorBannerSlide
                slide={{
                  id: 'welcome',
                  topRibbon: 'RAZENT.ID · MARKETPLACE DIGITAL TERPERCAYA',
                  title: 'Welcome to Razent id',
                  subtitle: 'Akun Game Terkurasi, Top Up Cepat & Nomor Virtual',
                  bottomRibbon: 'AKUN GAME · TOP UP · NOMOR VIRTUAL · QRIS RESMI',
                }}
              />
            ) : (
              <img
                src={slide1Src}
                alt="Welcome to Razent id"
                referrerPolicy="no-referrer"
                onError={() => setSlide1Failed(true)}
                className="w-full h-full object-contain block bg-[#090909]"
              />
            )}
          </div>

          {/* Slides 2-4: Akun Game, Top Up, Nomor Virtual */}
          {CUSTOM_SLIDES.map((slide) => (
            <div key={slide.id} className="w-full h-full shrink-0 snap-center bg-[#090909]">
              <VectorBannerSlide slide={slide} />
            </div>
          ))}
        </div>
      </div>

      {/* Carousel Dots */}
      <div className="mt-3 flex items-center justify-center gap-1" aria-label="Navigasi slide banner">
        {Array.from({ length: totalSlides }).map((_, idx) => {
          const isActive = idx === activeIndex;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => goToSlide(idx)}
              aria-label={`Tampilkan slide ${idx + 1}`}
              aria-current={isActive ? 'true' : 'false'}
              className="p-1.5 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3030] rounded-full"
            >
              <span
                className={`block h-2 rounded-full transition-all duration-200 ${
                  isActive ? 'w-5 bg-[#FF3030]' : 'w-2 bg-[#292929]'
                }`}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}
