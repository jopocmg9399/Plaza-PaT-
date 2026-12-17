export type Role = 'admin_mipyme' | 'vendedor' | 'repartidor' | 'cliente' | 'superadmin' | 'affiliate';

export interface User {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  role: Role;
  createdAt: number;
  avatar?: string;
  associatedStoreId?: string;
}

export interface SaasPlanPricingOverrides {
  fundador?: {
    monthlyPriceCUP?: number;
    annualPriceCUP?: number;
    offerEnabled?: boolean;
    offerEndsAt?: number | null;
    bonusMonths?: number;
  };
  estandar?: {
    monthlyPriceCUP?: number;
    annualPriceCUP?: number;
  };
  pro?: {
    monthlyPriceCUP?: number;
    annualPriceCUP?: number;
  };
  diaspora?: {
    monthlyPriceUSD?: number;
    annualPriceUSD?: number;
  };
}

export interface PlatformSettings {
  commissionRate: number; // percentage (e.g., 5)
  defaultCommissionMaxDays?: number; // max days allowed since last settlement (default 10)
  defaultCommissionAlertThresholdCUP?: number; // pending CUP threshold to trigger collection alert
  platformLogo: string;
  assistantTone: 'formal' | 'colloquial';
  allowedProvinces: string[];
  maintenanceMode: boolean;
  platformTransferCard?: string;
  platformTransferPhone?: string;
  platformEnzonaAccount?: string;
  platformZelleAccount?: string;
  platformBillingWhatsapp?: string;
  saasPlanPricing?: SaasPlanPricingOverrides;
}

export type StoreSubscriptionPlan = 'trial' | 'fundador' | 'estandar' | 'pro' | 'diaspora';
export type StoreSubscriptionStatus = 'trial' | 'pending_verification' | 'active' | 'past_due' | 'expired';
export type StoreSubscriptionCycle = 'monthly' | 'annual';
export type StoreSubscriptionPaymentMethod = 'transfermovil' | 'enzona' | 'zelle' | 'cash';

export interface StoreSubscriptionPendingPayment {
  planId: Exclude<StoreSubscriptionPlan, 'trial'>;
  cycle: StoreSubscriptionCycle;
  method: StoreSubscriptionPaymentMethod;
  reference: string;
  amountCUP: number;
  amountUSD: number;
  currency: 'CUP' | 'USD';
  notes?: string;
  reportedAt: number;
  reportedBy?: string;
}

export interface StoreSubscriptionHistoryEntry {
  id: string;
  action: 'approved' | 'rejected' | 'assigned' | 'concession';
  planId: StoreSubscriptionPlan;
  cycle: StoreSubscriptionCycle;
  method?: string;
  reference?: string;
  amountCUP?: number;
  amountUSD?: number;
  durationDays?: number;
  notes?: string;
  verifiedBy?: string;
  verifiedAt: number;
}

export interface StoreCommissionPendingPayment {
  amountCUP: number;
  method: StoreSubscriptionPaymentMethod;
  reference: string;
  notes?: string;
  reportedAt: number;
  reportedBy?: string;
}

export interface StoreCommissionHistoryEntry {
  id: string;
  action: 'approved' | 'rejected' | 'settled' | 'waived' | 'concession';
  amountCUP?: number;
  method?: string;
  reference?: string;
  notes?: string;
  graceUntil?: number | null;
  recordedBy?: string;
  recordedAt: number;
}

export interface StoreSettings {
  name?: string;
  description: string;
  logo?: string;
  banner?: string | null;
  storeImage?: string | null;
  phone?: string;
  whatsappNumber?: string;
  telegramUsername?: string;
  address?: string;
  email?: string;
  openingHours?: string;
  minOrderAmount?: number;
  deliveryFee?: number;
  deliveryFeePerKm?: number;
  freeDeliveryThreshold?: number;
  activePaymentMethods?: ('cash' | 'transfer' | 'zelle' | string)[];
  mainCurrency?: Currency;
  enabledCurrencies?: Currency[];
  exchangeRates?: Record<string, number>;
  cupPaymentInstructions?: string;
  mlcPaymentInstructions?: string;
  zelleInstructions?: string;
  zelleAccount?: string;
  transferInstructions?: string;
  cashInstructions?: string;
  socialLinks?: {
    facebook?: string;
    instagram?: string;
    whatsapp?: string;
  };
  policies?: {
    shippingPolicy?: string;
    returnPolicy?: string;
    privacyPolicy?: string;
  };
  lowStockThreshold?: number;
  loyaltyConfig?: {
    enabled: boolean;
    pointsPer100CUP: number;
    cupValuePerPoint: number;
    maxRedeemPercent?: number;
  };
  suggestedBundles?: {
    id: string;
    title: string;
    description?: string;
    productIds: string[];
    triggerProductIds?: string[];
    suggestedProductIds?: string[];
    active?: boolean;
  }[];
  affiliateSystemEnabled?: boolean;
  affiliateMode?: 'recommendation' | 'direct_sale';
  defaultCommissionType?: 'percentage' | 'fixed';
  defaultCommissionRate?: number;
  commissionRate?: number;
  homeDeliveryEnabled?: boolean;
  homeDeliveryPlaces?: string;
  homeDeliveryPrice?: number;
  homeDeliveryPriceType?: string;
  homeDeliveryZones?: any[];
  homeDeliveryBasePrice?: number;
  homeDeliveryPricePerKm?: number;
  homeDeliveryMinDistance?: number;
  homeDeliveryMaxDistance?: number;
  protectedMarginEnabled?: boolean;
  defaultProfitMargin?: number; // Target protected profit margin percentage across the store (e.g. 30%, max 50%)
  minProfitMargin?: number; // Minimum security profit margin floor (e.g. 15%, max 50%)
  defaultCeilingMarginPercent?: number; // Target margin percentage for calculating suggested ceiling price (e.g. 40%)
  marginCalculationMode?: 'margin' | 'markup'; // 'margin' = (Price - Cost) / Price, 'markup' = (Price - Cost) / Cost
  autoApplyProtectedPrice?: boolean;
  thermalPaperWidth?: '58mm' | '80mm';
  thermalFooterMessage?: string;
  thermalTaxId?: string;
}

export interface Store {
  id: string;
  name: string;
  slug: string; // unique identifier for URL
  description: string;
  logo?: string;
  banner?: string;
  storeImage?: string | null;
  ownerId: string;
  ownerName: string;
  ownerPhone: string;
  location: {
    province: string;
    municipality: string;
    locality: string;
    address?: string;
    coordinates?: { lat: number; lng: number };
  };
  commissionRate?: number; // override default if present
  active: boolean;
  launchedAt?: number | null;
  status?: 'active' | 'suspended' | 'disabled';
  suspensionReason?: string;
  statusUpdatedAt?: number;
  featured: boolean;
  isVerified?: boolean;
  isTrial?: boolean;
  trialEndsAt?: number;
  subscriptionPlan?: StoreSubscriptionPlan;
  subscriptionStatus?: StoreSubscriptionStatus;
  subscriptionCycle?: StoreSubscriptionCycle;
  subscriptionPriceCUP?: number;
  subscriptionPriceUSD?: number;
  subscriptionStartedAt?: number;
  subscriptionExpiresAt?: number;
  subscriptionPaymentPending?: StoreSubscriptionPendingPayment | null;
  subscriptionHistory?: StoreSubscriptionHistoryEntry[];
  planGraceUntil?: number | null;
  planGraceReason?: string;
  planDiscountPercent?: number;
  planConcessionNote?: string;
  founderLegacy?: boolean;
  founderEnrolledAt?: number;
  founderProBonusEndsAt?: number;
  lastExpiryAlertAt?: number;
  lastExpiryAlertChannel?: 'whatsapp' | 'sms';
  settledCommissionCUP?: number;
  settledCommissionMLC?: number;
  commissionWaivedCUP?: number;
  commissionGraceUntil?: number | null;
  commissionAgreementNote?: string;
  commissionMaxDays?: number | null; // per-store override for max days since last commission settlement
  commissionAlertThresholdCUP?: number | null; // per-store override for pending CUP threshold
  commissionPaymentPending?: StoreCommissionPendingPayment | null;
  commissionHistory?: StoreCommissionHistoryEntry[];
  lastCommissionAlertAt?: number;
  lastCommissionAlertChannel?: 'whatsapp' | 'sms';
  lastSettlementDate?: number;
  lastSettlementNotes?: string;
  promotedAt?: number;
  createdAt: number;
  updatedAt?: number;
  settings: StoreSettings;
  rating?: number;
  reviewCount?: number;
}

export interface StoreCoupon {
  id: string;
  storeId: string;
  code: string;
  discountType: 'percentage' | 'fixed_cup' | 'fixed_mlc';
  discountValue: number;
  description?: string;
  minPurchaseCUP?: number;
  minPurchaseMLC?: number;
  active: boolean;
  maxUses?: number;
  usedCount?: number;
  expiresAt?: number | null;
  createdAt: number;
}

export type Currency = 'CUP' | 'MLC' | 'USD' | 'EUR' | 'ZELLE';

export interface WholesaleTier {
  id: string;
  minPackages: number; // minimum number of packages (e.g., 1, 10, 30)
  pricePerUnit: number; // unit price for this volume level
}

export interface CartItem {
  productId: string;
  storeId: string;
  name: string;
  price: number;
  currency: Currency;
  quantity: number;
  optionId?: string;
  packagingName?: string;
  packagingQuantity?: number;
  image?: string;
  originalPrice?: number;
  promoPrice?: number;
  promoBadge?: string;
  promoType?: string;
  isTwoForOne?: boolean;
  isThreeForTwo?: boolean;
  wholesaleTiers?: WholesaleTier[];
  baseWholesaleTiers?: WholesaleTier[];
  allPackagingOptions?: PackagingOption[];
  appliedTierSource?: 'pack' | 'base' | 'none';
  selectedTierIndex?: number;
  effectiveUnitPrice?: number;
  wholesaleSavings?: number;
  activePackagingUnits?: number;
  bulkTierDiscountPercent?: number;
  affiliateCode?: string;
  totalProductUnitsInCart?: number;
  discountStepAmount?: number;
}

export interface PackagingOption {
  id: string;
  name: string; // e.g., "Caja"
  quantity: number; // units per package (e.g., 24) or units per parent package
  active: boolean;
  parentPackId?: string; // Optional: ID of another packaging this one is based on
  targetProfitMargin?: number; // percentage of the gap to keep as profit (e.g., 70)
  wholesaleTiers: WholesaleTier[];
}

export interface MasterCategory {
  id: string;
  code: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  suggestedKeywords: string[];
  sortOrder: number;
  isActive: boolean;
  itemCount?: number;
  createdAt?: number;
  updatedAt?: number;
}

export interface Category {
  id: string;
  storeId: string;
  name: string;
  description: string;
  createdAt: number;
  icon?: string;
  color?: string;
  isPlatformStandard?: boolean;
  platformCategoryId?: string;
  masterCategoryId?: string;
}

export interface Product {
  id: string;
  storeId: string;
  name: string;
  description: string;
  price: number; // base market/retail price per unit
  cost: number;  // unit cost
  currency: Currency;
  category: string;
  masterCategoryId?: string;
  stock: number; // total units in stock
  image?: string;
  imageUrl?: string;
  images?: string[];
  active: boolean;
  expiryDate?: string; // YYYY-MM-DD
  brand?: string;
  weightContent?: string;
  ingredients?: string;
  nutritionInfo?: string;
  sku?: string;
  createdAt: number;
  wholesaleTiers?: WholesaleTier[];
  packagingOptions?: PackagingOption[];
  rating?: number; // Average rating (e.g., 4.5)
  reviewCount?: number; // Total number of reviews
  affiliateCommissionType?: 'percentage' | 'fixed'; // custom override per product
  affiliateCommissionRate?: number; // percentage value or fixed CUP amount
  updatedAt?: number;
  stockType?: 'own' | 'consignment';
  supplierId?: string;
  supplierName?: string;
  consignmentAgreedCost?: number;
  consignmentPaidUnits?: number;
  consignmentSoldUnits?: number;
  lotNumber?: string;
  baseCost?: number;
  proratedFreight?: number;
  isSlowMover?: boolean;
  ceilingPrice?: number; // Propuesta de precio tope superior
  protectedMargin?: number; // Margen protegido de seguridad (hasta un 50%)
  targetProfitMargin?: number; // Custom profit margin % for this individual product
  minProfitMargin?: number; // Minimum floor margin % for this product
  customMarginEnabled?: boolean; // whether individual product override is active
  minDiscountStepPercent?: number; // Compatibilidad previa
  discountStepAmount?: number; // Salto personalizado de descuento entre escalas (rango de 1.00 a 5.00 en moneda)
  specialOffer?: {
    isActive: boolean;
    type: 'none' | 'slow_moving' | 'near_expiry' | 'clearance';
    targetMarginLevel?: 'conservative' | 'moderate' | 'near_floor' | 'exact_floor';
    offerPrice: number;
    offerMarginPercent: number;
    discountPercent: number;
    badgeLabel: string;
    badgeColor: 'amber' | 'rose' | 'purple' | 'emerald';
    expiryDate?: string;
    notes?: string;
  };
}

export interface InventoryLotItem {
  productId: string;
  productName: string;
  units: number;
  baseCostPerUnit: number;
  proratedFreightPerUnit: number;
  finalCostPerUnit: number;
  retailPrice: number;
  subtotalCost: number;
}

export interface InventoryLot {
  id: string;
  storeId: string;
  lotNumber: string;
  date: string;
  supplierId?: string;
  supplierName: string;
  stockType: 'own' | 'consignment';
  totalFreightCUP: number;
  notes?: string;
  items: InventoryLotItem[];
  totalUnits: number;
  totalPurchaseCostCUP: number;
  totalCostWithFreightCUP: number;
  paymentStatus: 'pending' | 'partially_paid' | 'paid';
  paidAmountCUP?: number;
  createdAt: number;
}

export interface ConsignmentSettlement {
  id: string;
  storeId: string;
  supplierId: string;
  supplierName: string;
  productId: string;
  productName: string;
  unitsSold: number;
  unitCostAgreed: number;
  totalToPayCUP: number;
  settlementDate: string;
  status: 'pending' | 'paid';
  paidAt?: number;
}

export interface SupplierPayable {
  id: string;
  storeId: string;
  supplierId: string;
  supplierName: string;
  lotId?: string;
  lotNumber?: string;
  stockType: 'own' | 'consignment';
  concept: string;
  totalDueCUP: number;
  paidAmountCUP: number;
  balanceDueCUP: number;
  dueDate?: string;
  status: 'pending' | 'partially_paid' | 'paid';
  createdAt: number;
}

export interface Review {
  id: string;
  productId: string;
  storeId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  rating: number; // 1 to 5
  comment: string;
  createdAt: number | any;
  verifiedPurchase?: boolean;
  storeResponse?: {
    comment: string;
    createdAt: number | any;
  };
}

export interface StoreReview {
  id: string;
  storeId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userAvatar?: string;
  rating: number; // 1 to 5
  comment: string;
  createdAt: number | any;
  verifiedPurchase?: boolean;
  tags?: string[];
  likes?: number;
  storeResponse?: {
    comment: string;
    createdAt: number | any;
  };
}

export interface Supplier {
  id: string;
  storeId: string;
  name: string;
  contactName?: string;
  phone: string;
  email?: string;
  address?: string;
  imageUrl?: string;
  categories?: string[]; // IDs of categories they supply
  notes?: string;
  active: boolean;
  createdAt: number;
  totalOrders?: number;
  totalSpentCUP?: number;
  totalSpentMLC?: number;
  lastPurchaseAt?: any;
  tier?: 'Bronce' | 'Plata' | 'Oro' | 'VIP';
}

export interface OrderItem {
  productId: string;
  storeId: string;
  name: string;
  price: number; // price per package unit
  currency: Currency;
  quantity: number; // quantity of packages
  packagingName?: string; // e.g., "Paquete x6"
  packagingQuantity?: number; // units per package (e.g. 6)
  category?: string;
  image?: string;
}

export type OrderStatus = 
  | 'pending' 
  | 'confirmed' 
  | 'shipped' 
  | 'delivered' 
  | 'cancelled'
  | 'pendiente'
  | 'preparando'
  | 'en_camino'
  | 'entregado'
  | 'cancelado';

export interface InventoryEntry {
  id: string;
  storeId: string;
  productId: string;
  productName: string;
  quantity: number; // quantity in format
  formatName: string; // e.g. "Caja"
  multiplier: number; // units per format
  totalUnits: number; // quantity * multiplier
  type: 'in' | 'out' | 'adjustment';
  notes?: string;
  createdAt: number;
  cost?: number;
  currency?: Currency;
  adjustmentDirection?: 'up' | 'down';
}

export interface PriceHistory {
  id: string;
  storeId: string;
  productId: string;
  oldPrice: number;
  newPrice: number;
  oldCost: number;
  newCost: number;
  currency: Currency;
  reason?: string;
  createdAt: any; // serverTimestamp
}

export interface Order {
  id: string;
  orderNumber?: string;
  storeId: string;
  storeName?: string;
  storeSlug?: string;
  userId?: string | null;
  userEmail?: string | null;
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  items: OrderItem[];
  subtotalCUP?: number;
  subtotalMLC?: number;
  discountCUP?: number;
  discountMLC?: number;
  couponCode?: string | null;
  totalCUP: number;
  totalMLC: number;
  total?: number;
  paymentCurrency?: Currency;
  convertedTotal?: number;
  appliedExchangeRate?: number;
  loyaltyPointsUsed?: number;
  loyaltyDiscountCUP?: number;
  loyaltyPointsEarned?: number;
  status: OrderStatus;
  trackingHistory?: { status: OrderStatus; timestamp: number; note?: string }[];
  createdAt: any;
  paymentMethod: string;
  notes?: string;
  commissionPaid?: boolean;
  commissionAmount?: number;
  deliveryMethod?: string;
  deliveryCost?: any;
  deliveryZoneName?: string | null;
  deliveryZoneId?: string | null;
  deliveryCostCurrency?: string;
  deliveryPricingMode?: string | null;
  deliveryDistanceKm?: number | null;
  deliveryBasePrice?: number | null;
  deliveryPricePerKm?: number | null;
  deliveryBreakdownText?: string | null;
  customerCoordinates?: { lat: number; lng: number } | null;
  managerName?: string;
  managerPhone?: string;
  referralCode?: string | null;
  affiliateMode?: string;
}

export interface CustomerProfile {
  name: string;
  phone: string;
  address: string;
  municipality?: string;
  province?: string;
  email?: string;
  updatedAt: number;
}

export interface Affiliate {
  id: string;
  storeId: string;
  name: string;
  code: string;
  phone: string;
  email?: string;
  type: 'recommendation' | 'direct_sale' | 'street_vendor';
  active: boolean;
  commissionType?: 'percentage' | 'fixed' | 'per_product';
  commissionRate?: number;
  totalSales: number;
  totalOrdersCount?: number;
  commissionEarned: number;
  commissionPaid?: number;
  balancePending?: number;
  paymentDetails?: string;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface AffiliatePayout {
  id: string;
  storeId: string;
  affiliateId: string;
  affiliateName: string;
  affiliateCode: string;
  amountCUP: number;
  amountMLC?: number;
  paymentMethod: 'transfermovil' | 'enzona' | 'cash' | 'store_credit';
  transactionReference?: string;
  notes?: string;
  createdAt: any;
  createdBy?: string;
}

export interface DailyClose {
  id: string;
  storeId: string;
  closedAt: any;
  closedBy: string;
  totalSalesCUP: number;
  totalSalesMLC: number;
  ordersCount: number;
  notes: string;
  cashCUP?: number;
  transferCUP?: number;
  salesUSD?: number;
  salesEUR?: number;
  salesZelle?: number;
  totalCostCUP?: number;
  grossMarginCUP?: number;
  commissionCUP?: number;
  netProfitCUP?: number;
  pendingPayablesCUP?: number;
  pendingOrdersCount?: number;
  completedOrdersCount?: number;
  cancelledOrdersCount?: number;
  shippedOrdersCount?: number;
  confirmedOrdersCount?: number;
  orderIdsClosed?: string[];
}

export interface CommissionPayment {
  id: string;
  storeId: string;
  amountCUP: number;
  amountMLC: number;
  recordedAt: any;
  recordedBy: string;
  notes: string;
}

export interface MediaAsset {
  id: string;
  storeId?: string;
  url: string;
  filename: string;
  category?: string; // e.g. "Productos", "Banners & Logos", "Ofertas", "General"
  tags?: string[];
  sizeBytes?: number;
  usageCount?: number;
  createdAt?: any;
  createdBy?: string;
  usedInProductsCount?: number;
}

export type PromotionType = 'percentage' | 'fixed_discount' | '2x1' | '3x2' | 'flash_sale';

export interface Promotion {
  id: string;
  storeId: string;
  name: string;
  type: PromotionType;
  value?: number; // e.g. 15 for 15% discount, or 50 for 50 CUP off
  description?: string;
  targetProductIds: string[]; // ['all'] or specific product IDs
  startDate: string; // YYYY-MM-DD or ISO
  endDate: string; // YYYY-MM-DD or ISO
  active: boolean;
  bannerText?: string;
  badgeColor?: 'amber' | 'emerald' | 'rose' | 'indigo' | 'cyan';
  minQuantity?: number;
  createdAt: any;
  updatedAt?: any;
}
