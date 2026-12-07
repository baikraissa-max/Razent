export type ProductType = 'account' | 'topup' | 'nokos' | 'voucher';

export type OrderStatus =
  | 'WAITING_PAYMENT'
  | 'WAITING_VERIFICATION'
  | 'PAID'
  | 'PROCESSING'
  | 'DELIVERED'
  | 'COMPLETED'
  | 'REJECTED'
  | 'CANCELLED';

export type PaymentStatus =
  | 'UNPAID'
  | 'PENDING_VERIFICATION'
  | 'VERIFIED'
  | 'REJECTED';

export type WhatsAppDeliveryStatus =
  | 'NOT_SENT'
  | 'SENT'
  | 'NOT_CONFIGURED'
  | 'FAILED';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  sortOrder: number;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  categoryId: string;
  categoryName: string;
  productType: ProductType;
  price: number;
  stock: number;
  soldCount?: number;
  isAvailable: boolean;
  isDemo: boolean;
  imageUrl: string;
  description: string;
  details: string;
  extraInfo: Record<string, string>;
  requiredFields: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  whatsapp: string;
  photoUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface OrderItem {
  productId: string;
  productName: string;
  categoryName: string;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
}

export interface OrderRecord {
  orderId: string;
  buyerUid?: string;
  buyerEmail?: string;
  buyerName: string;
  buyerPhone: string;
  buyerPhoneLast4: string;
  accountDetails: string;
  items: OrderItem[];
  totalAmount: number;
  paymentMethod: 'QRIS_MANUAL';
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  proofUrl: string;
  proofPath: string;
  proofUploadedAt?: unknown;
  trackingToken: string;
  whatsappStatus: WhatsAppDeliveryStatus;
  whatsappError: string;
  adminNotes: string;
  serverSignature: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LocalOrderSession {
  orderId: string;
  trackingToken: string;
  buyerUid?: string;
  buyerEmail?: string;
  buyerName: string;
  buyerPhone?: string;
  buyerPhoneLast4: string;
  accountDetails?: string;
  items: OrderItem[];
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  proofUrl?: string;
  adminNotes?: string;
  createdAtIso: string;
}

export interface OrderTrackingRecord {
  orderId: string;
  itemsSummary: string;
  totalAmount: number;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  verifyHash: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentProofRecord {
  id: string;
  orderId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png';
  fileSize: number;
  storageProvider: 'firebase_storage' | 'server_vault';
  imageUrl: string;
  storagePath: string;
  reviewStatus: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  reviewedBy: string;
  uploadedAt?: unknown;
  updatedAt?: unknown;
}

export interface HeroBannerSlide {
  id: string;
  imageUrl: string;
  topRibbon: string;
  title: string;
  subtitle: string;
  bottomRibbon: string;
}

export interface PublicSettings {
  storeName: string;
  tagline: string;
  logoUrl?: string;
  logoSize?: 'sm' | 'md' | 'lg';
  showLogo?: boolean;
  heroTitle?: string;
  heroSubtitle?: string;
  heroImageUrl?: string;
  heroSlides?: HeroBannerSlide[];
  announcementText?: string;
  supportWhatsapp: string;
  supportEmail: string;
  supportHours: string;
  qrisEnabled: boolean;
  qrisImageUrl: string;
  qrisMerchantName: string;
  qrisInstructions: string;
  updatedAt?: unknown;
}

export interface PrivateSettings {
  adminNotifyWhatsapp: string;
  autoNotifyOnProof: boolean;
  whatsappTemplate?: string;
  updatedAt?: unknown;
}

export interface AdminNotification {
  id: string;
  orderId: string;
  type: 'NEW_ORDER' | 'NEW_PAYMENT_PROOF' | 'WHATSAPP_ALERT';
  title: string;
  message: string;
  isRead: boolean;
  whatsappDeliveryStatus: WhatsAppDeliveryStatus;
  createdAt?: unknown;
}

export interface AdminLog {
  id: string;
  action: string;
  target: string;
  detail: string;
  adminEmail: string;
  createdAt?: unknown;
}

export interface VerifiedReview {
  id: string;
  orderId: string;
  productName: string;
  buyerAlias: string;
  rating: number;
  comment: string;
  createdAt?: unknown;
}

export type AppPage =
  | 'home'
  | 'catalog'
  | 'categories'
  | 'product'
  | 'cart'
  | 'checkout'
  | 'payment'
  | 'tracking'
  | 'history'
  | 'support'
  | 'profile'
  | 'admin';
