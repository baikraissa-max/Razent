import { useState } from 'react';
import { Gamepad2, ShoppingBag } from 'lucide-react';
import type { Product } from '../types';
import { formatIDR } from '../lib/format';

interface ProductCardProps {
  product: Product;
  onSelect: (product: Product) => void;
  onBuyNow: (product: Product) => void;
}

export function ProductCard({ product, onSelect, onBuyNow }: ProductCardProps) {
  const [imgError, setImgError] = useState(false);
  const inStock = product.isAvailable && product.stock > 0;
  const sold = typeof product.soldCount === 'number' ? product.soldCount : 0;

  return (
    <article className="group razent-card hover:border-[#FF3030]/60 rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5">
      <button
        type="button"
        onClick={() => onSelect(product)}
        className="relative aspect-[4/3] w-full bg-[#090909] overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3030]"
      >
        {product.imageUrl && !imgError ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-[#111111] text-[#A1A1AA] p-3">
            <Gamepad2 className="w-7 h-7 text-[#FF3030]" />
            <span className="text-[11px] font-medium text-center text-white line-clamp-1">
              {product.categoryName}
            </span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#090909]/80 via-transparent to-transparent pointer-events-none" />

        {/* Compact EightStore-inspired Price Overlay Chip */}
        <div className="absolute bottom-2 left-2 px-2 py-1 rounded-lg bg-[#090909]/90 border border-[#292929] backdrop-blur-sm">
          <span className="font-mono-tabular text-xs sm:text-sm font-bold text-white">
            {formatIDR(product.price)}
          </span>
        </div>
      </button>

      <div className="p-2.5 sm:p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-1.5 text-[11px]">
            <span className="text-[#FF3030] font-medium truncate">
              {product.categoryName}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onSelect(product)}
            className="text-left w-full focus-visible:outline-none"
          >
            <h3 className="text-xs sm:text-sm font-semibold text-white group-hover:text-[#FF3030] transition-colors line-clamp-2 min-h-[2.25rem] sm:min-h-[2.5rem] leading-snug">
              {product.name}
            </h3>
          </button>
        </div>

        <div className="space-y-2 pt-1.5 border-t border-[#292929]">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-[#A1A1AA]">
            <span className={inStock ? 'text-emerald-400 font-medium' : 'text-[#FF3030] font-medium'}>
              {inStock ? `Stok: ${product.stock}` : 'Habis'}
            </span>
            <span>{sold} terjual</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onSelect(product)}
              className="py-2 px-2 rounded-xl bg-[#090909] hover:bg-[#1f1f1f] border border-[#292929] text-white text-xs font-medium transition-colors min-h-[38px]"
            >
              Detail
            </button>
            <button
              type="button"
              disabled={!inStock}
              onClick={() => onBuyNow(product)}
              className="py-2 px-2 rounded-xl bg-[#FF3030] hover:bg-[#B51220] disabled:opacity-40 text-white text-xs font-semibold transition-colors min-h-[38px] inline-flex items-center justify-center gap-1"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>Beli</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
