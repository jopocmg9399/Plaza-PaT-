import React, { useState, useRef } from 'react';
import { Product, Currency, Category, PackagingOption, WholesaleTier } from '../types';
import { db } from '../firebase';
import { collection, addDoc, setDoc, doc } from 'firebase/firestore';
import { addProductToStoreCache } from '../utils/offlineCache';
import { 
  clampProtectedMargin, 
  calculatePackagingFinancialPricing, 
  buildPackagingOptionFromFinancialPricing, 
  calculateProtectedFloorPrice,
  validateProductFinancialPackaging,
  sanitizeAndDiversifyPackagingOptions,
  MAX_DISCOUNT_STEP_BETWEEN_TIERS,
  MIN_PRICE_STEP_BETWEEN_TIERS
} from '../utils/financialPricingAlgorithm';
import FinancialPricingEngineCard from './dashboard/FinancialPricingEngineCard';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { 
  PackagePlus, 
  Sparkles, 
  Image as ImageIcon, 
  Check, 
  Tag, 
  DollarSign, 
  Layers, 
  Box,
  Store,
  FlaskConical,
  Plus,
  Trash2,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  Calculator,
  RefreshCw,
  Upload
} from 'lucide-react';
import { processAndUploadImage } from '../utils/imageOptimizer';
import { toast } from 'sonner';

interface TrialStoreQuickProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  storeId?: string;
  storeName?: string;
  store?: any;
  existingCategories?: Category[];
  onProductCreated?: (product: Product) => void;
}

// Preset visual suggestions for quick addition in Cuba
const PRESET_IMAGES = [
  {
    name: 'Granos / Arroz',
    category: 'Víveres y Granos',
    url: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&q=80',
    defaultCost: 320,
    defaultPrice: 450
  },
  {
    name: 'Aceite Vegetal',
    category: 'Víveres y Granos',
    url: 'https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&q=80',
    defaultCost: 720,
    defaultPrice: 980
  },
  {
    name: 'Café Serrano / Cubano',
    category: 'Bebidas y Cafés',
    url: 'https://images.unsplash.com/photo-1559056199-641a0ac8b55e?w=600&q=80',
    defaultCost: 260,
    defaultPrice: 380
  },
  {
    name: 'Frijoles Negros',
    category: 'Víveres y Granos',
    url: '/frijoles_negros.jpg',
    defaultCost: 460,
    defaultPrice: 650
  },
  {
    name: 'Pollo / Cárnicos',
    category: 'Cárnicos y Congelados',
    url: 'https://images.unsplash.com/photo-1604503468506-a8da13d82791?w=600&q=80',
    defaultCost: 900,
    defaultPrice: 1250
  },
  {
    name: 'Aseo / Detergente',
    category: 'Aseo y Limpieza',
    url: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&q=80',
    defaultCost: 380,
    defaultPrice: 550
  },
  {
    name: 'Refrescos / Bebidas',
    category: 'Bebidas y Refrescos',
    url: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?w=600&q=80',
    defaultCost: 150,
    defaultPrice: 220
  },
  {
    name: 'Panadería / Dulces',
    category: 'Panadería y Confitería',
    url: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&q=80',
    defaultCost: 200,
    defaultPrice: 300
  }
];

export default function TrialStoreQuickProductModal({
  isOpen,
  onClose,
  storeId,
  storeName,
  store,
  existingCategories = [],
  onProductCreated
}: TrialStoreQuickProductModalProps) {
  const effectiveStoreId = storeId || store?.id || '';
  const effectiveStoreName = storeName || store?.name || 'Tienda de Prueba';

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [cost, setCost] = useState<number>(320);
  const [protectedMargin, setProtectedMargin] = useState<number>(20);
  const [ceilingPrice, setCeilingPrice] = useState<number>(450);
  const [price, setPrice] = useState<number>(450);
  const [currency, setCurrency] = useState<Currency>('CUP');
  const [category, setCategory] = useState('Víveres y Granos');
  const [customCategory, setCustomCategory] = useState('');
  const [stock, setStock] = useState<number>(50);
  const [image, setImage] = useState(PRESET_IMAGES[0].url);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Grouping / Packaging Options (Cajas, Bultos, Paquetes)
  const [packagingOptions, setPackagingOptions] = useState<PackagingOption[]>([]);
  const [showPackaging, setShowPackaging] = useState(false);

  // Strategic Special Offer
  const [specialOffer, setSpecialOffer] = useState<{
    isActive: boolean;
    type: 'none' | 'slow_moving' | 'near_expiry' | 'clearance';
    targetMarginLevel?: 'conservative' | 'moderate' | 'near_floor' | 'exact_floor';
    offerPrice: number;
    offerMarginPercent: number;
    discountPercent: number;
    badgeLabel: string;
    badgeColor: 'amber' | 'rose' | 'purple' | 'emerald';
    expiryDate?: string;
  }>({
    isActive: false,
    type: 'none',
    offerPrice: 450,
    offerMarginPercent: 28,
    discountPercent: 0,
    badgeLabel: '',
    badgeColor: 'amber'
  });

  const addPackagingPreset = (packName: string, units: number) => {
    const packUnits = Math.max(1, Math.round(Number(units) || 1));
    const trimmedName = packName.trim();
    const normName = trimmedName.toLowerCase();

    // Prohibir empaques repetidos
    const hasSameName = packagingOptions.some(p => (p.name || '').trim().toLowerCase() === normName);
    if (hasSameName) {
      toast.error(`Ya existe un empaque con el nombre "${trimmedName}". No se permiten empaques repetidos.`);
      return;
    }

    const hasSameQty = packagingOptions.some(p => Math.max(1, Math.round(Number(p.quantity) || 1)) === packUnits);
    if (hasSameQty) {
      toast.error(`Ya existe un empaque con ${packUnits} unidades. No se permiten empaques con la misma cantidad.`);
      return;
    }

    const effCost = Math.max(0, Number(cost) || 0);
    const effMargin = clampProtectedMargin(protectedMargin || 20);
    const effCeiling = ceilingPrice > 0 ? ceilingPrice : (price > 0 ? price : 100);
    const newPack = buildPackagingOptionFromFinancialPricing(
      trimmedName,
      packUnits,
      effCost,
      effMargin,
      effCeiling
    );
    setPackagingOptions((prev) => sanitizeAndDiversifyPackagingOptions(
      [...prev, newPack],
      effCost,
      effMargin,
      effCeiling,
      3.00
    ));
    setShowPackaging(true);
    toast.success(`Empaque ${trimmedName} (${packUnits} u.) añadido y armonizado sin precios repetidos.`);
  };

  const removePackagingOption = (index: number) => {
    setPackagingOptions((prev) => prev.filter((_, i) => i !== index));
  };

  const updatePackagingOption = (index: number, field: keyof PackagingOption, val: any) => {
    setPackagingOptions((prev) => {
      const copy = [...prev];
      if (field === 'name') {
        const normVal = String(val).trim().toLowerCase();
        const duplicate = copy.some((p, i) => i !== index && (p.name || '').trim().toLowerCase() === normVal);
        if (duplicate) {
          toast.error(`Ya existe otro empaque con el nombre "${val}". No se permiten empaques repetidos.`);
          return prev;
        }
      }
      if (field === 'quantity') {
        const numQty = Math.max(1, Math.round(Number(val) || 1));
        const duplicate = copy.some((p, i) => i !== index && Math.max(1, Math.round(Number(p.quantity) || 1)) === numQty);
        if (duplicate) {
          toast.error(`Ya existe otro empaque con ${numQty} unidades. No se permiten empaques repetidos.`);
          return prev;
        }
      }
      copy[index] = { ...copy[index], [field]: val };
      return copy;
    });
  };

  const handleOptimizePackagingInModal = () => {
    const effCost = Math.max(0, Number(cost) || 0);
    const effMargin = clampProtectedMargin(protectedMargin || 20);
    const effCeiling = ceilingPrice > 0 ? ceilingPrice : (price > 0 ? price : 100);
    const sanitized = sanitizeAndDiversifyPackagingOptions(
      packagingOptions,
      effCost,
      effMargin,
      effCeiling
    );
    setPackagingOptions(sanitized);
    toast.success('¡Empaques optimizados! Se eliminaron repeticiones y se ajustaron los saltos a máx. $5.00.');
  };

  const recalculatePack = (packIndex: number) => {
    setPackagingOptions((prev) => {
      const copy = prev.map((p) => ({ ...p }));
      const pack = copy[packIndex];
      if (!pack) return prev;
      const units = Math.max(1, Number(pack.quantity) || 1);
      const effCost = Math.max(0, Number(cost) || 0);
      const effMargin = clampProtectedMargin(protectedMargin || 20);
      const effCeiling = ceilingPrice > 0 ? ceilingPrice : (price > 0 ? price : 100);
      const calculated = calculatePackagingFinancialPricing(effCost, effMargin, effCeiling, units, pack.name);
      copy[packIndex] = {
        ...pack,
        wholesaleTiers: calculated.tiers.map((t, idx) => ({
          id: `wt-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          minPackages: t.minPackages,
          pricePerUnit: t.pricePerUnit
        }))
      };
      const harmonized = sanitizeAndDiversifyPackagingOptions(
        copy,
        effCost,
        effMargin,
        effCeiling,
        3.00
      );
      toast.success(`Escalas financieras recalculadas y armonizadas para ${pack.name} (${units} u.) sin repetidos`);
      return harmonized;
    });
  };

  const addWholesaleTierToPack = (packIndex: number) => {
    setPackagingOptions((prev) => {
      const copy = [...prev];
      const pack = copy[packIndex];
      const effCeiling = ceilingPrice > 0 ? ceilingPrice : (price > 0 ? price : 100);
      const floor = calculateProtectedFloorPrice(cost, protectedMargin);

      const existingMinPacks = (pack.wholesaleTiers || []).map(t => Number(t.minPackages) || 1);
      const maxExisting = existingMinPacks.length > 0 ? Math.max(...existingMinPacks) : 0;
      const nextMin = maxExisting > 0 ? maxExisting + Math.max(2, Math.round(maxExisting * 0.5)) : 2;

      const lastPrice = pack.wholesaleTiers?.length 
        ? pack.wholesaleTiers[pack.wholesaleTiers.length - 1].pricePerUnit 
        : effCeiling;
      
      const availableStep = Math.max(0, lastPrice - floor);
      if (availableStep <= 0) {
        toast.info(`El último nivel ya está en el precio piso ($${floor}). No se pueden añadir más niveles.`);
        return prev;
      }

      const discountStep = Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.round(availableStep * 0.35));
      const nextPrice = Math.max(floor, lastPrice - discountStep);

      if (nextPrice === lastPrice || (pack.wholesaleTiers || []).some(t => t.pricePerUnit === nextPrice)) {
        toast.info('No se pueden añadir más escalas sin repetir precio o perforar el piso.');
        return prev;
      }

      copy[packIndex] = {
        ...pack,
        wholesaleTiers: [
          ...(pack.wholesaleTiers || []),
          {
            id: `wt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
            minPackages: nextMin,
            pricePerUnit: nextPrice,
          },
        ],
      };
      return copy;
    });
  };

  const removeWholesaleTierFromPack = (packIndex: number, tierIndex: number) => {
    setPackagingOptions((prev) => {
      const copy = [...prev];
      copy[packIndex] = {
        ...copy[packIndex],
        wholesaleTiers: copy[packIndex].wholesaleTiers.filter((_, i) => i !== tierIndex),
      };
      return copy;
    });
  };

  const updateWholesaleTierInPack = (packIndex: number, tierIndex: number, field: keyof WholesaleTier, val: any) => {
    setPackagingOptions((prev) => {
      const copy = [...prev];
      const tiers = [...copy[packIndex].wholesaleTiers];
      tiers[tierIndex] = { ...tiers[tierIndex], [field]: val };
      copy[packIndex] = { ...copy[packIndex], wholesaleTiers: tiers };
      return copy;
    });
  };

  const handleSelectPreset = (preset: typeof PRESET_IMAGES[0]) => {
    setImage(preset.url);
    if (!name) {
      setName(preset.name);
    }
    setCost(preset.defaultCost);
    setCeilingPrice(preset.defaultPrice);
    setPrice(preset.defaultPrice);
    setCategory(preset.category);
  };

  const handleQuickProductImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      toast.loading('Redimensionando foto a formato cuadrado 1:1 (800x800 px)...', { id: 'quick-img-upload' });
      const { finalUrl } = await processAndUploadImage(file, 'product', effectiveStoreId || 'quick');
      setImage(finalUrl);
      toast.success('¡Foto de producto optimizada y lista para catálogo!', { id: 'quick-img-upload' });
    } catch (err: any) {
      console.error('Error optimizando foto:', err);
      toast.error(err?.message || 'Error al procesar la foto.', { id: 'quick-img-upload' });
    } finally {
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Bloqueo síncrono inmediato para prevenir multi-clics
    if (isSubmitting || isSubmittingRef.current) return;

    if (!name.trim()) {
      toast.error('Por favor escribe el nombre del producto');
      return;
    }

    const costNum = Math.max(0, Number(cost) || 0);
    const protMarginNum = clampProtectedMargin(protectedMargin || 20);
    const ceilingNum = Number(ceilingPrice) || Number(price) || 0;
    const floorPrice = calculateProtectedFloorPrice(costNum, protMarginNum);

    if (costNum <= 0) {
      toast.error('Ingresa un precio de costo mayor a 0');
      return;
    }

    if (ceilingNum < floorPrice) {
      toast.error(`El precio tope ($${ceilingNum}) no puede ser menor al piso protegido ($${floorPrice}). Perfora tu margen.`);
      return;
    }

    // Validación financiera actuarial de empaques y precios
    const valReport = validateProductFinancialPackaging(
      packagingOptions,
      costNum,
      protMarginNum,
      ceilingNum,
      []
    );
    if (!valReport.isValid) {
      toast.error(valReport.allErrors[0] || 'Corrige los errores en empaques o precios antes de guardar.');
      return;
    }

    let effectiveSellingPrice = ceilingNum;
    if (specialOffer?.isActive && specialOffer.offerPrice > 0) {
      effectiveSellingPrice = Number(specialOffer.offerPrice);
    }

    const finalCategory = category === '__custom__' 
      ? (customCategory.trim() || 'General') 
      : category;

    // Deshabilitar botón inmediatamente en el momento exacto del clic
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const now = Date.now();
    const newProduct: Product = {
      id: `prod-${effectiveStoreId}-${now}-${Math.random().toString(36).substring(2, 6)}`,
      storeId: effectiveStoreId,
      name: name.trim(),
      description: description.trim() || `${name.trim()} disponible en el catálogo de ${effectiveStoreName}.`,
      price: effectiveSellingPrice,
      cost: costNum,
      ceilingPrice: ceilingNum,
      protectedMargin: protMarginNum,
      targetProfitMargin: protMarginNum,
      minProfitMargin: protMarginNum,
      customMarginEnabled: true,
      currency,
      category: finalCategory,
      stock: Number(stock) || 1,
      image: image.trim() || PRESET_IMAGES[0].url,
      imageUrl: image.trim() || PRESET_IMAGES[0].url,
      packagingOptions: sanitizeAndDiversifyPackagingOptions(
        packagingOptions,
        costNum,
        protMarginNum,
        ceilingNum,
        3.00
      ),
      wholesaleTiers: [],
      active: true,
      isSlowMover: specialOffer?.type === 'slow_moving',
      expiryDate: specialOffer?.expiryDate,
      specialOffer: specialOffer?.isActive ? specialOffer : undefined,
      rating: 5.0,
      reviewCount: 1,
      createdAt: now,
      updatedAt: now
    };

    try {
      // 1. Guardar de forma inmediata en caché local (Local-First: 0ms de espera)
      addProductToStoreCache(effectiveStoreId, newProduct);

      // 2. Notificar callback de reactividad
      if (onProductCreated) {
        onProductCreated(newProduct);
      }

      // 3. Sincronizar con Firestore con setDoc y doc ID consistente (timeout tolerante no bloqueante)
      try {
        const remoteTimeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), 1500));
        await Promise.race([
          setDoc(doc(db, 'products', newProduct.id), newProduct, { merge: true }),
          remoteTimeout
        ]);
      } catch (remoteErr) {
        console.warn('Persistencia remota en cola local:', remoteErr);
      }

      toast.success(`¡"${newProduct.name}" agregado con éxito a tu catálogo! 🎉`);

      // Reset form
      setName('');
      setDescription('');
      setCost(320);
      setCeilingPrice(450);
      setPrice(450);
      setStock(50);
      setCustomCategory('');
      onClose();
    } catch (err) {
      console.error('Error al crear producto:', err);
      toast.error('Ocurrió un error al guardar el producto');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-full sm:max-w-xl p-4 sm:p-6 bg-slate-950 text-white border-2 border-amber-500/30 rounded-3xl sm:rounded-[2.5rem] max-h-[90dvh] overflow-y-auto overflow-x-hidden">
        <DialogHeader className="space-y-2 text-left pr-8">
          <div className="flex items-center gap-2">
            <div className="h-10 w-10 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center shrink-0">
              <PackagePlus className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30 text-[9px] font-black uppercase tracking-widest px-2 py-0.5">
                  🧪 Tienda de Prueba
                </Badge>
                <span className="text-[10px] text-slate-400 font-bold truncate max-w-[200px]">
                  {effectiveStoreName}
                </span>
              </div>
              <DialogTitle className="text-lg sm:text-xl font-black uppercase tracking-tight text-white mt-1">
                Crear Producto para el Catálogo
              </DialogTitle>
            </div>
          </div>
          <DialogDescription className="text-xs text-slate-300">
            Agrega productos a tu catálogo de prueba para verificar cómo se presentan los precios, fotos y pedidos por WhatsApp.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 my-2">
          {/* Nombre del Producto */}
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-slate-200">Nombre del Producto *</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Arroz Criollo Extra (1 kg), Aceite Vegetal, Café Serrano..."
              className="bg-slate-900 border-slate-800 text-white rounded-xl h-11 text-sm focus:border-amber-500 font-medium"
              required
            />
          </div>

          {/* MOTOR DE PRICING FINANCIERO Y OFERTAS ESPECIALES */}
          <div className="pt-1">
            <FinancialPricingEngineCard
              cost={cost}
              protectedMargin={protectedMargin}
              ceilingPrice={ceilingPrice}
              currency={currency}
              storeDefaultCeilingMarginPercent={store?.settings?.defaultCeilingMarginPercent || 40}
              onCostChange={(newCost) => setCost(newCost)}
              onProtectedMarginChange={(newMargin) => setProtectedMargin(clampProtectedMargin(newMargin))}
              onCeilingPriceChange={(newCeiling) => {
                setCeilingPrice(newCeiling);
                if (!specialOffer?.isActive) setPrice(newCeiling);
              }}
              packagingOptions={packagingOptions}
              onPackagingOptionsChange={(newPacks) => setPackagingOptions(newPacks)}
              specialOffer={specialOffer}
              onSpecialOfferChange={(newOffer) => {
                setSpecialOffer(newOffer);
                if (newOffer?.isActive && newOffer.offerPrice > 0) {
                  setPrice(newOffer.offerPrice);
                } else {
                  setPrice(ceilingPrice);
                }
              }}
              onEffectivePriceChange={(effPrice) => setPrice(effPrice)}
            />
          </div>

          {/* Moneda, Categoría y Stock */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-200">Moneda</Label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full bg-slate-900 border border-slate-800 text-amber-300 font-black rounded-xl h-11 px-3 text-xs focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="CUP">CUP (Pesos Cubanos)</option>
                <option value="MLC">MLC</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-200">Categoría</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-900 border border-slate-800 text-slate-100 rounded-xl h-11 px-3 text-xs font-medium focus:outline-none focus:border-amber-500 cursor-pointer"
              >
                <option value="Víveres y Granos">Víveres y Granos</option>
                <option value="Aseo y Limpieza">Aseo y Limpieza</option>
                <option value="Cárnicos y Congelados">Cárnicos y Congelados</option>
                <option value="Bebidas y Refrescos">Bebidas y Refrescos</option>
                <option value="Bebidas y Cafés">Bebidas y Cafés</option>
                <option value="Panadería y Confitería">Panadería y Confitería</option>
                <option value="Ropa y Calzado">Ropa y Calzado</option>
                {existingCategories.map((c) => (
                  <option key={c.id} value={c.name}>{c.name}</option>
                ))}
                <option value="__custom__">+ Otra categoría personalizada...</option>
              </select>

              {category === '__custom__' && (
                <Input
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Escribe la categoría nueva..."
                  className="mt-1.5 bg-slate-900 border-slate-800 text-white rounded-xl h-10 text-xs focus:border-amber-500"
                  required
                />
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-200">Stock Total (Unid.)</Label>
              <Input
                type="number"
                min="0"
                value={stock}
                onChange={(e) => setStock(Number(e.target.value))}
                placeholder="50"
                className="bg-slate-900 border-slate-800 text-white rounded-xl h-11 text-sm focus:border-amber-500 font-bold"
              />
            </div>
          </div>

          {/* Plantillas Rápidas de Imágenes (Selección a 1 clic) */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span>Foto de Muestra (Elige una o pon tu URL)</span>
              </Label>
              <span className="text-[10px] text-amber-400/80 font-bold">1 clic para elegir</span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
              {PRESET_IMAGES.map((preset, idx) => {
                const isSelected = image === preset.url;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`group relative rounded-xl overflow-hidden aspect-square border-2 transition-all p-0.5 ${
                      isSelected 
                        ? 'border-amber-400 shadow-md shadow-amber-500/20 scale-105 ring-2 ring-amber-500/30' 
                        : 'border-slate-800 hover:border-slate-600 opacity-70 hover:opacity-100'
                    }`}
                    title={`${preset.name} (${preset.category})`}
                  >
                    <img 
                      src={preset.url} 
                      alt={preset.name} 
                      className="w-full h-full object-cover rounded-lg"
                      loading="lazy"
                    />
                    {isSelected && (
                      <div className="absolute inset-0 bg-amber-500/20 flex items-center justify-center">
                        <Check className="h-4 w-4 text-white drop-shadow-md" />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Carga desde archivo o URL manual */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-2 pt-1 border-t border-slate-800">
              <div>
                <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-700 bg-slate-900/60 hover:bg-slate-800 cursor-pointer transition-colors text-xs font-bold text-amber-300">
                  <Upload className="h-3.5 w-3.5 text-amber-400" />
                  <span>Subir foto desde dispositivo (1:1)</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleQuickProductImageUpload}
                  />
                </label>
              </div>
              <div className="flex gap-2 items-center">
                <Input
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="O pegar URL: https://..."
                  className="bg-slate-900 border-slate-800 text-white rounded-xl h-9 text-xs focus:border-amber-500"
                />
                {image && (
                  <div className="h-9 w-9 rounded-xl overflow-hidden border border-slate-700 shrink-0 aspect-square">
                    <img src={image} alt="Vista previa" className="h-full w-full object-cover" />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Precios por Agrupación y Empaques (Cajas, Bultos, Paquetes) */}
          <div className="space-y-2.5 p-3.5 rounded-2xl bg-slate-900/90 border border-amber-500/30">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Box className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-black text-amber-300 uppercase tracking-wide">
                  Precios por Agrupación ({packagingOptions.length})
                </span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPackaging(!showPackaging)}
                className="h-7 text-xs font-bold text-slate-300 hover:text-white px-2 rounded-lg"
              >
                {showPackaging ? (
                  <span className="flex items-center gap-1 text-[11px]">Ocultar <ChevronUp className="w-3.5 h-3.5" /></span>
                ) : (
                  <span className="flex items-center gap-1 text-[11px]">
                    {packagingOptions.length > 0 ? 'Ver detalles' : 'Configurar empaques'} <ChevronDown className="w-3.5 h-3.5" />
                  </span>
                )}
              </Button>
            </div>

            <p className="text-[11px] text-slate-400 leading-tight">
              Añade presentaciones agrupadas (Cajas o Bultos) para habilitar venta mayorista con escalas de precios.
            </p>

            {/* Presets rápidos con prevención de duplicados */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-bold text-slate-400">Añadir rápido:</span>
                {[
                  { name: 'Estuche', qty: 6, label: '+ Estuche (6 u)' },
                  { name: 'Paquete', qty: 12, label: '+ Paquete (12 u)' },
                  { name: 'Caja', qty: 24, label: '+ Caja (24 u)' },
                  { name: 'Bulto', qty: 50, label: '+ Bulto (50 u)' },
                ].map((preset) => {
                  const isAlreadyAdded = packagingOptions.some(
                    (p) => (p.name || '').trim().toLowerCase() === preset.name.toLowerCase() ||
                           Math.round(Number(p.quantity) || 1) === preset.qty
                  );

                  return (
                    <Button
                      key={preset.name}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isAlreadyAdded}
                      onClick={() => addPackagingPreset(preset.name, preset.qty)}
                      className={`h-6 text-[10px] font-bold rounded-lg px-2 transition-all ${
                        isAlreadyAdded
                          ? 'opacity-40 cursor-not-allowed bg-slate-900 border-slate-800 text-slate-500'
                          : 'bg-slate-800/80 border-slate-700 text-slate-200 hover:bg-amber-500/20 hover:text-amber-300 hover:border-amber-500/40'
                      }`}
                      title={isAlreadyAdded ? `Ya existe el empaque ${preset.name} (${preset.qty} u). No se permiten empaques repetidos.` : `Añadir ${preset.name}`}
                    >
                      {isAlreadyAdded ? `✓ ${preset.name} (${preset.qty} u)` : preset.label}
                    </Button>
                  );
                })}
              </div>

              {packagingOptions.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={handleOptimizePackagingInModal}
                  className="h-6 text-[10px] font-bold text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 px-2 rounded-lg gap-1"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Optimizar (≤ $5.00)</span>
                </Button>
              )}
            </div>

            {/* Lista de empaques configurados */}
            {(showPackaging || packagingOptions.length > 0) && (
              <div className="space-y-3 pt-2">
                {packagingOptions.map((pack, pIdx) => {
                  const packUnits = Math.max(1, pack.quantity || 1);
                  const effCeiling = ceilingPrice > 0 ? ceilingPrice : (price > 0 ? price : 100);
                  const floor = calculateProtectedFloorPrice(cost, protectedMargin);
                  const tier1 = pack.wholesaleTiers?.find(t => Number(t.minPackages) === 1) || pack.wholesaleTiers?.[0];
                  const regularUnitPrice = (tier1 && Number(tier1.pricePerUnit) > 0)
                    ? Number(tier1.pricePerUnit)
                    : Math.max(floor, effCeiling - Math.max(MIN_PRICE_STEP_BETWEEN_TIERS, Math.round(Math.max(0, effCeiling - floor) * 0.22)));
                  const basePackTotal = Math.round((packUnits * regularUnitPrice + Number.EPSILON) * 100) / 100;

                  return (
                    <div
                      key={pack.id}
                      className="p-3.5 bg-slate-950 border border-slate-800 rounded-2xl space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-slate-850">
                        <div className="grid grid-cols-2 gap-2 flex-1 max-w-xs">
                          <div>
                            <label className="text-[9px] font-bold text-slate-400 uppercase">Nombre Empaque</label>
                            <Input
                              value={pack.name}
                              onChange={(e) => updatePackagingOption(pIdx, 'name', e.target.value)}
                              className="h-8 text-xs font-bold bg-slate-900 border-slate-700 text-white rounded-lg mt-0.5"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-slate-400 uppercase">Unidades / Empaque</label>
                            <Input
                              type="number"
                              min="1"
                              value={pack.quantity}
                              onChange={(e) => updatePackagingOption(pIdx, 'quantity', Math.max(1, Number(e.target.value)))}
                              className="h-8 text-xs font-bold bg-slate-900 border-slate-700 text-white rounded-lg mt-0.5"
                            />
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <div className="text-right">
                            <span className="text-xs font-black text-amber-300 block">
                              ${basePackTotal.toLocaleString()} {currency}
                            </span>
                            <span className="text-[9px] text-slate-400">
                              {pack.name} ({packUnits} u.) • ${regularUnitPrice} p/u
                            </span>
                          </div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => recalculatePack(pIdx)}
                            className="h-8 text-[10px] font-bold border-indigo-500/40 text-indigo-300 hover:bg-indigo-500/20 rounded-lg px-2 gap-1"
                            title="Recalcula los descuentos por cantidad para este empaque"
                          >
                            <Calculator className="w-3.5 h-3.5 text-indigo-400" />
                            <span>Recalcular</span>
                          </Button>
                          <button
                            type="button"
                            onClick={() => removePackagingOption(pIdx)}
                            className="text-slate-500 hover:text-rose-400 p-1.5"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {/* Escalas mayoristas dentro del empaque */}
                      <div className="space-y-2 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-slate-300 flex items-center gap-1.5">
                            <TrendingDown className="w-3.5 h-3.5 text-emerald-400" />
                            Escalas de Mayoreo por Cantidad de {pack.name}s:
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => addWholesaleTierToPack(pIdx)}
                            className="h-6 text-[10px] font-bold text-amber-400 hover:text-amber-300 hover:bg-amber-500/10 px-2 rounded-lg"
                          >
                            + Añadir Nivel
                          </Button>
                        </div>

                        {(!pack.wholesaleTiers || pack.wholesaleTiers.length === 0) ? (
                          <p className="text-[10px] text-slate-400 italic bg-slate-900/40 p-2 rounded-xl border border-slate-800">
                            ✨ Presiona "+ Añadir Nivel" o "Recalcular" para asignar escalas de mayoreo que protejan tu margen.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {pack.wholesaleTiers.map((tier, tIdx) => {
                              const tierPackTotal = Math.round(((Number(tier.pricePerUnit) || 0) * packUnits + Number.EPSILON) * 100) / 100;
                              const isUnderFloor = cost > 0 && tier.pricePerUnit < floor;
                              const totalOrderPrice = Math.round(tier.minPackages * tierPackTotal);

                              const isDuplicatePrice = (pack.wholesaleTiers || []).some(
                                (other, otIdx) => otIdx !== tIdx && Number(other.pricePerUnit) === Number(tier.pricePerUnit)
                              );
                              const prevTier = tIdx > 0 ? pack.wholesaleTiers[tIdx - 1] : null;
                              const discountStep = prevTier ? Number(prevTier.pricePerUnit) - Number(tier.pricePerUnit) : 0;
                              const isExcessiveStep = discountStep > MAX_DISCOUNT_STEP_BETWEEN_TIERS;

                              return (
                                <div
                                  key={`modal-pack-${pIdx}-tier-${tier.id || tIdx}-${tIdx}`}
                                  className={`p-2.5 rounded-xl border space-y-1.5 ${
                                    isUnderFloor 
                                      ? 'bg-rose-950/30 border-rose-500/50' 
                                      : isDuplicatePrice 
                                        ? 'bg-amber-950/30 border-amber-500/50' 
                                        : 'bg-slate-900/60 border-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[10px]">
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="font-bold text-slate-300">
                                        Escala #{tIdx + 1}: Desde {tier.minPackages} {pack.name}{tier.minPackages > 1 ? 's' : ''} ({tier.minPackages * packUnits} u.)
                                      </span>
                                      {isDuplicatePrice && (
                                        <Badge className="bg-amber-500 text-white text-[8px] font-black uppercase py-0 px-1">
                                          ⚠️ Precio repetido
                                        </Badge>
                                      )}
                                      {discountStep > 0 && !isUnderFloor && (
                                        <span className="text-[8px] text-emerald-400 font-bold">
                                          -${discountStep.toLocaleString()} p/u
                                        </span>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => removeWholesaleTierFromPack(pIdx, tIdx)}
                                      className="text-slate-500 hover:text-rose-400 p-0.5"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  <div className="grid grid-cols-3 gap-1.5 text-xs">
                                    <div>
                                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Mín. {pack.name}s</label>
                                      <Input
                                        type="number"
                                        min="1"
                                        value={tier.minPackages}
                                        onChange={(e) => updateWholesaleTierInPack(pIdx, tIdx, 'minPackages', Math.max(1, Number(e.target.value)))}
                                        className="h-7 text-xs font-bold bg-slate-950 border-slate-700 text-white rounded-lg mt-0.5"
                                      />
                                    </div>
                                    <div>
                                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Precio Unit. ({currency})</label>
                                      <Input
                                        type="number"
                                        min="0"
                                        step="any"
                                        value={tier.pricePerUnit}
                                        onChange={(e) => updateWholesaleTierInPack(pIdx, tIdx, 'pricePerUnit', Math.max(0, Number(e.target.value)))}
                                        className={`h-7 text-xs font-bold bg-slate-950 border-slate-700 rounded-lg mt-0.5 ${
                                          isUnderFloor ? 'text-rose-400 font-black' : 'text-emerald-400 font-bold'
                                        }`}
                                      />
                                    </div>
                                    <div>
                                      <label className="text-[8px] font-bold text-slate-400 uppercase block">Precio {pack.name} ({currency})</label>
                                      <Input
                                        type="number"
                                        min="0"
                                        step="any"
                                        value={tierPackTotal}
                                        onChange={(e) => {
                                          const newPackPrice = Math.max(0, Number(e.target.value));
                                          const newUnitPrice = packUnits > 0 ? Math.round((newPackPrice / packUnits) * 100) / 100 : newPackPrice;
                                          updateWholesaleTierInPack(pIdx, tIdx, 'pricePerUnit', newUnitPrice);
                                        }}
                                        className={`h-7 text-xs font-bold bg-slate-950 border-slate-700 rounded-lg mt-0.5 ${
                                          isUnderFloor ? 'text-rose-400 font-black' : 'text-amber-300 font-black'
                                        }`}
                                      />
                                    </div>
                                  </div>

                                  <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-slate-800/60">
                                    <span>Pedido Total: ${totalOrderPrice.toLocaleString()} {currency}</span>
                                    {isUnderFloor ? (
                                      <button
                                        type="button"
                                        onClick={() => updateWholesaleTierInPack(pIdx, tIdx, 'pricePerUnit', floor)}
                                        className="text-amber-400 hover:underline font-black text-[9px]"
                                      >
                                        Ajustar al Piso (${floor})
                                      </button>
                                    ) : (
                                      <span className="text-emerald-400 font-bold">
                                        +${Math.round((tier.pricePerUnit - cost) * (tier.minPackages * packUnits)).toLocaleString()} ganancia
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Descripción */}
          <div className="space-y-1.5">
            <Label className="text-xs font-bold text-slate-200">Descripción o Presentación</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Detalles sobre el producto, peso, empaque, etc."
              rows={2}
              className="bg-slate-900 border-slate-800 text-white rounded-xl text-xs focus:border-amber-500 resize-none"
            />
          </div>

          {/* Acciones */}
          <div className="flex flex-col-reverse sm:flex-row flex-wrap gap-2.5 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 min-h-11 h-auto py-2 rounded-2xl text-xs font-black uppercase tracking-wider border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 min-h-11 h-auto py-2 px-4 rounded-2xl text-xs font-black uppercase tracking-wider bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 shadow-lg shadow-amber-500/20 font-extrabold gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none transition-all duration-150 whitespace-normal text-center"
            >
              <PackagePlus className="h-4 w-4 shrink-0" />
              <span>{isSubmitting ? 'Creando producto...' : 'Agregar al Catálogo'}</span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
