import React, { useMemo } from 'react';
import { 
  DollarSign, ShieldCheck, TrendingUp, AlertTriangle, Sparkles, 
  Percent, ArrowRight, CheckCircle2, Zap, Clock, Flame, Tag, 
  HelpCircle, RefreshCw, Layers, Calculator, Lock, EyeOff
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { 
  analyzeFinancialPricing, 
  clampProtectedMargin, 
  calculateProtectedFloorPrice, 
  calculatePackagingFinancialPricing, 
  calculateSpecialOfferPricing,
  sanitizeAndDiversifyPackagingOptions,
  harmonizeProductPricingStructure,
  MAX_DISCOUNT_STEP_BETWEEN_TIERS,
  SpecialOfferType,
  OfferAggressiveness,
  FinancialAnalysisResult
} from '../../utils/financialPricingAlgorithm';
import { PackagingOption, WholesaleTier } from '../../types';

interface FinancialPricingEngineCardProps {
  cost: number;
  protectedMargin: number;
  ceilingPrice: number;
  currency: string;
  onCostChange: (cost: number) => void;
  onProtectedMarginChange: (margin: number) => void;
  onCeilingPriceChange: (price: number) => void;
  packagingOptions: PackagingOption[];
  onPackagingOptionsChange: (options: PackagingOption[]) => void;
  wholesaleTiers?: WholesaleTier[];
  onWholesaleTiersChange?: (tiers: WholesaleTier[]) => void;
  discountStep?: number;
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
  onSpecialOfferChange: (offer: any) => void;
  onEffectivePriceChange?: (price: number) => void;
  storeDefaultCeilingMarginPercent?: number;
}

export default function FinancialPricingEngineCard({
  cost,
  protectedMargin,
  ceilingPrice,
  currency = 'CUP',
  onCostChange,
  onProtectedMarginChange,
  onCeilingPriceChange,
  packagingOptions,
  onPackagingOptionsChange,
  wholesaleTiers,
  onWholesaleTiersChange,
  discountStep = 3.00,
  specialOffer,
  onSpecialOfferChange,
  onEffectivePriceChange,
  storeDefaultCeilingMarginPercent
}: FinancialPricingEngineCardProps) {

  // Análisis en tiempo real del modelo financiero
  const analysis: FinancialAnalysisResult = useMemo(() => {
    return analyzeFinancialPricing({
      cost,
      protectedMarginPercent: protectedMargin,
      ceilingPrice,
      targetCeilingMarginPercent: storeDefaultCeilingMarginPercent
    });
  }, [cost, protectedMargin, ceilingPrice, storeDefaultCeilingMarginPercent]);

  // Cálculo en tiempo real de la oferta especial (si está activa o para simulación)
  const currentOfferType: SpecialOfferType = specialOffer?.type || 'none';
  const currentAggressiveness: OfferAggressiveness = specialOffer?.targetMarginLevel || 'moderate';

  const offerPreview = useMemo(() => {
    return calculateSpecialOfferPricing(
      cost,
      protectedMargin,
      ceilingPrice,
      currentOfferType === 'none' ? 'slow_moving' : currentOfferType,
      currentAggressiveness
    );
  }, [cost, protectedMargin, ceilingPrice, currentOfferType, currentAggressiveness]);

  // Manejo de margen protegido (limitado hasta 50%)
  const handleMarginInput = (val: number) => {
    const clamped = clampProtectedMargin(val);
    onProtectedMarginChange(clamped);
    syncPackagingOptions(cost, clamped, ceilingPrice, specialOffer);
  };

  // Sincronizar automáticamente empaques y escalas sueltas existentes con los parámetros financieros
  const syncPackagingOptions = (c: number, m: number, ceil: number, offer?: any) => {
    const hasPacks = packagingOptions && packagingOptions.length > 0;
    const hasLoose = wholesaleTiers && wholesaleTiers.length > 0;
    if (!hasPacks && !hasLoose) return;

    const effectiveBase = (offer?.isActive && offer.offerPrice > 0) 
      ? offer.offerPrice 
      : (ceil > 0 ? ceil : Math.max(1, c * 1.3));

    const safeStep = (Number(discountStep) >= 1 && Number(discountStep) <= 5) ? Number(discountStep) : 3.00;

    if (onWholesaleTiersChange) {
      const harmonized = harmonizeProductPricingStructure({
        packagingOptions: packagingOptions || [],
        wholesaleTiers: wholesaleTiers || [],
        cost: c,
        protectedMarginPercent: m,
        ceilingPrice: effectiveBase,
        discountStep: safeStep
      });
      onPackagingOptionsChange(harmonized.packagingOptions);
      onWholesaleTiersChange(harmonized.wholesaleTiers);
    } else if (hasPacks) {
      const sanitized = sanitizeAndDiversifyPackagingOptions(
        packagingOptions,
        c,
        m,
        effectiveBase,
        safeStep,
        wholesaleTiers || []
      );
      onPackagingOptionsChange(sanitized);
    }
  };

  // Auto-ajustar precio tope al valor sugerido
  const handleAutoFixCeiling = () => {
    if (analysis.suggestedCeilingPrice > 0) {
      onCeilingPriceChange(analysis.suggestedCeilingPrice);
      if (onEffectivePriceChange && (!specialOffer || !specialOffer.isActive)) {
        onEffectivePriceChange(analysis.suggestedCeilingPrice);
      }
      syncPackagingOptions(cost, protectedMargin, analysis.suggestedCeilingPrice, specialOffer);
    }
  };

  // Auto-ajustar precio tope al piso exacto
  const handleSetCeilingToFloor = () => {
    if (analysis.floorPrice > 0) {
      onCeilingPriceChange(analysis.floorPrice);
      if (onEffectivePriceChange && (!specialOffer || !specialOffer.isActive)) {
        onEffectivePriceChange(analysis.floorPrice);
      }
      syncPackagingOptions(cost, protectedMargin, analysis.floorPrice, specialOffer);
    }
  };

  // Recalcular y sincronizar matemáticamente todos los empaques existentes
  const handleRecalculateAllPackaging = () => {
    if (packagingOptions.length === 0) return;
    syncPackagingOptions(cost, protectedMargin, ceilingPrice, specialOffer);
  };

  // Toggle de oferta especial
  const toggleSpecialOffer = (active: boolean) => {
    if (!active) {
      onSpecialOfferChange({
        isActive: false,
        type: 'none',
        offerPrice: ceilingPrice,
        offerMarginPercent: analysis.ceilingMarginPercent,
        discountPercent: 0,
        badgeLabel: '',
        badgeColor: 'emerald'
      });
      if (onEffectivePriceChange) {
        onEffectivePriceChange(ceilingPrice);
      }
    } else {
      const selectedType = specialOffer?.type && specialOffer.type !== 'none' 
        ? specialOffer.type 
        : 'slow_moving';
      const calc = calculateSpecialOfferPricing(
        cost,
        protectedMargin,
        ceilingPrice,
        selectedType,
        currentAggressiveness
      );

      onSpecialOfferChange({
        isActive: true,
        type: selectedType,
        targetMarginLevel: currentAggressiveness,
        offerPrice: calc.offerUnitPrice,
        offerMarginPercent: calc.offerMarginPercent,
        discountPercent: calc.discountPercent,
        badgeLabel: calc.badgeLabel,
        badgeColor: calc.badgeColor,
        expiryDate: specialOffer?.expiryDate || ''
      });
      if (onEffectivePriceChange) {
        onEffectivePriceChange(calc.offerUnitPrice);
      }
    }
  };

  // Cambio de estrategia de oferta
  const handleOfferTypeChange = (type: SpecialOfferType) => {
    const calc = calculateSpecialOfferPricing(
      cost,
      protectedMargin,
      ceilingPrice,
      type,
      currentAggressiveness
    );

    onSpecialOfferChange({
      ...(specialOffer || {}),
      isActive: true,
      type,
      offerPrice: calc.offerUnitPrice,
      offerMarginPercent: calc.offerMarginPercent,
      discountPercent: calc.discountPercent,
      badgeLabel: calc.badgeLabel,
      badgeColor: calc.badgeColor
    });
    if (onEffectivePriceChange) {
      onEffectivePriceChange(calc.offerUnitPrice);
    }
  };

  // Cambio de nivel de agresividad
  const handleAggressivenessChange = (level: OfferAggressiveness) => {
    const calc = calculateSpecialOfferPricing(
      cost,
      protectedMargin,
      ceilingPrice,
      specialOffer?.type || 'slow_moving',
      level
    );

    onSpecialOfferChange({
      ...(specialOffer || {}),
      targetMarginLevel: level,
      offerPrice: calc.offerUnitPrice,
      offerMarginPercent: calc.offerMarginPercent,
      discountPercent: calc.discountPercent,
      badgeLabel: calc.badgeLabel,
      badgeColor: calc.badgeColor
    });
    if (onEffectivePriceChange) {
      onEffectivePriceChange(calc.offerUnitPrice);
    }
  };

  return (
    <div className="space-y-4">
      {/* HEADER CARD DEL ALGORITMO FINANCIERO */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-5 rounded-2xl border border-indigo-500/30 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-indigo-500/20 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-black">
              <Calculator className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                  Motor de Pricing y Protección Financiera
                </h3>
                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/40 text-[9px] font-black uppercase">
                  Piso Actuarial
                </Badge>
              </div>
              <p className="text-[11px] text-indigo-200">
                Garantiza que ningún precio unitario, empaque o mayoreo perfore el margen protegido de tu negocio.
              </p>
            </div>
          </div>

          {packagingOptions.length > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRecalculateAllPackaging}
              className="rounded-xl text-xs font-bold gap-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-200 border-indigo-400/30 h-8 self-start sm:self-auto"
              title="Sincroniza y recalcula matemáticamente los precios de todos los empaques"
            >
              <RefreshCw className="h-3.5 w-3.5 text-indigo-300" />
              <span>Sincronizar Empaques ({packagingOptions.length})</span>
            </Button>
          )}
        </div>

        {/* LOS 3 ELEMENTOS CARDINALES */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 pt-4">
          {/* 1. PRECIO DE COSTO */}
          <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-1.5 focus-within:border-amber-400/60 transition-colors">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-black uppercase tracking-wider text-indigo-200 flex items-center gap-1">
                <span>1. Precio de Costo (C)</span>
                <span className="text-rose-400">*</span>
              </label>
              <span className="text-[10px] text-slate-400">Tu desembolso</span>
            </div>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <Input
                type="number"
                min={0}
                step="any"
                value={cost || ''}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value));
                  onCostChange(val);
                  syncPackagingOptions(val, protectedMargin, ceilingPrice, specialOffer);
                }}
                placeholder="0"
                className="h-10 pl-9 font-black text-base bg-black/40 border-white/15 text-white rounded-xl focus:ring-amber-500"
              />
            </div>
            <p className="text-[10px] text-indigo-300/80">
              Costo unitario de adquisición o producción.
            </p>
          </div>

          {/* 2. MARGEN PROTEGIDO (HASTA 50%) */}
          <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-1.5 focus-within:border-emerald-400/60 transition-colors">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-black uppercase tracking-wider text-indigo-200 flex items-center gap-1">
                <span>2. Margen Protegido</span>
                <Badge className="bg-amber-500/20 text-amber-300 border-none text-[9px] py-0 px-1 font-bold">
                  Máx 50%
                </Badge>
              </label>
              <span className="text-[10px] text-emerald-400 font-bold">Piso de seguridad</span>
            </div>
            <div className="relative">
              <Percent className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-400" />
              <Input
                type="number"
                min={1}
                max={50}
                step={0.5}
                value={protectedMargin || 15}
                onChange={(e) => handleMarginInput(Number(e.target.value))}
                className="h-10 pl-9 font-black text-base bg-black/40 border-white/15 text-white rounded-xl focus:ring-emerald-500"
              />
            </div>
            {/* Quick Margin Presets */}
            <div className="flex items-center gap-1.5 pt-0.5">
              {[15, 20, 30, 50].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleMarginInput(preset)}
                  className={`text-[9px] font-black px-2 py-0.5 rounded-md transition-colors ${
                    protectedMargin === preset 
                      ? 'bg-emerald-500 text-slate-950 font-black' 
                      : 'bg-white/10 text-indigo-200 hover:bg-white/20'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>

          {/* 3. PROPUESTA DE PRECIO TOPE SUPERIOR */}
          <div className="bg-white/5 border border-white/10 rounded-xl p-3.5 space-y-1.5 focus-within:border-indigo-400/60 transition-colors">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-black uppercase tracking-wider text-indigo-200 flex items-center gap-1">
                <span>3. Propuesta Precio Tope</span>
                <span className="text-rose-400">*</span>
              </label>
              <span className="text-[10px] text-indigo-300">Minorista tope</span>
            </div>
            <div className="relative">
              <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-indigo-400" />
              <Input
                type="number"
                min={0}
                step="any"
                value={ceilingPrice || ''}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value));
                  onCeilingPriceChange(val);
                  if (onEffectivePriceChange && (!specialOffer || !specialOffer.isActive)) {
                    onEffectivePriceChange(val);
                  }
                  syncPackagingOptions(cost, protectedMargin, val, specialOffer);
                }}
                placeholder={analysis.suggestedCeilingPrice.toString()}
                className="h-10 pl-9 font-black text-base bg-black/40 border-white/15 text-white rounded-xl focus:ring-indigo-500"
              />
            </div>
            <div className="flex items-center justify-between text-[10px] text-indigo-300/80 pt-0.5">
              <span>Margen al tope: <strong>{analysis.ceilingMarginPercent}%</strong></span>
              {analysis.suggestedCeilingPrice > 0 && ceilingPrice !== analysis.suggestedCeilingPrice && (
                <button
                  type="button"
                  onClick={handleAutoFixCeiling}
                  className="text-amber-400 hover:underline font-bold"
                >
                  Sugerir: ${analysis.suggestedCeilingPrice.toLocaleString()}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* MÉTRICAS FINANCIERAS EN TIEMPO REAL */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-4 border-t border-indigo-500/20 mt-4">
          <div className="bg-black/30 rounded-xl p-2.5 border border-white/5">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Precio Piso Protegido</span>
            <span className="text-base font-black text-emerald-400">
              ${analysis.floorPrice.toLocaleString()} {currency}
            </span>
            <span className="text-[9px] text-slate-400 block mt-0.5">Límite mínimo inviolable</span>
          </div>

          <div className="bg-black/30 rounded-xl p-2.5 border border-white/5">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Ganancia Protegida</span>
            <span className="text-base font-black text-emerald-400">
              +${analysis.profitAtFloor.toLocaleString()} {currency}
            </span>
            <span className="text-[9px] text-slate-400 block mt-0.5">Garantizada por unidad</span>
          </div>

          <div className="bg-black/30 rounded-xl p-2.5 border border-white/5">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Colchón de Descuento</span>
            <span className="text-base font-black text-amber-400">
              ${analysis.marginGap.toLocaleString()} {currency}
            </span>
            <span className="text-[9px] text-slate-400 block mt-0.5">Para empaques y mayoreo</span>
          </div>

          <div className="bg-black/30 rounded-xl p-2.5 border border-white/5">
            <span className="text-[10px] font-bold text-slate-400 uppercase block">Ganancia al Tope</span>
            <span className="text-base font-black text-indigo-300">
              +${analysis.profitAtCeiling.toLocaleString()} {currency}
            </span>
            <span className="text-[9px] text-slate-400 block mt-0.5">Margen bruto: {analysis.ceilingMarginPercent}%</span>
          </div>
        </div>

        {/* REGLAS FINANCIERAS ACTIVAS */}
        <div className="mt-3 p-2.5 rounded-xl bg-white/5 border border-white/10 text-[11px] text-indigo-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold text-amber-300">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>Reglas Financieras de Élite Activas:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-300">
            <span className="bg-black/40 px-2 py-0.5 rounded-md border border-white/10">✓ Sin empaques repetidos</span>
            <span className="bg-black/40 px-2 py-0.5 rounded-md border border-white/10">✓ Precios únicos por cantidad</span>
            <span className="bg-black/40 px-2 py-0.5 rounded-md border border-white/10">✓ Ahorro real con margen protegido</span>
          </div>
        </div>

        {/* ALERTAS O VALIDACIONES DE PERFORACIÓN DE MARGEN */}
        {!analysis.isCeilingValid && cost > 0 && (
          <div className="mt-3 p-3 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
              <span>
                <strong>¡Alerta de Rentabilidad!</strong> El precio tope (${ceilingPrice}) perfora el margen protegido mínimo (${analysis.floorPrice}).
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={handleSetCeilingToFloor}
                className="bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold h-7"
              >
                Ajustar al Piso (${analysis.floorPrice})
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleAutoFixCeiling}
                className="bg-amber-500 hover:bg-amber-600 text-slate-950 rounded-lg text-xs font-black h-7"
              >
                Sugerir Tope (${analysis.suggestedCeilingPrice})
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* MÓDULO DE OFERTAS ESPECIALES (LENTO MOVIMIENTO, PRÓXIMO A VENCIMIENTO, LIQUIDACIÓN) */}
      <div className="bg-card border-2 border-amber-500/30 rounded-2xl p-4 sm:p-5 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center font-black">
              <Flame className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-black uppercase text-foreground">
                  Ofertas Especiales Estratégicas
                </h4>
                <Badge variant="outline" className="text-[9px] font-bold border-amber-500/40 text-amber-700 dark:text-amber-400">
                  Lento Movimiento / Próximo a Vencer
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Permite acercarse controladamente al margen protegido para acelerar rotación o salvar costo sin perder dinero.
              </p>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer select-none">
            <input
              type="checkbox"
              className="sr-only peer"
              checked={Boolean(specialOffer?.isActive)}
              onChange={(e) => toggleSpecialOffer(e.target.checked)}
            />
            <div className="w-11 h-6 bg-slate-200 dark:bg-slate-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
            <span className="ml-2.5 text-xs font-bold text-foreground">
              {specialOffer?.isActive ? 'Oferta Activa' : 'Activar Oferta'}
            </span>
          </label>
        </div>

        {specialOffer?.isActive && (
          <div className="space-y-4 animate-in fade-in">
            {/* SELECTOR DE TIPO DE OFERTA */}
            <div>
              <label className="text-[11px] font-bold uppercase text-muted-foreground block mb-1.5">
                Tipo de Oferta Estratégica
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleOfferTypeChange('slow_moving')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    currentOfferType === 'slow_moving'
                      ? 'border-amber-500 bg-amber-500/10 text-foreground ring-2 ring-amber-500/20'
                      : 'border-border bg-background hover:bg-muted/50 text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center gap-2 font-black text-xs text-amber-600 dark:text-amber-400">
                    <Zap className="h-4 w-4" />
                    <span>Lento Movimiento</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                    Inventario estacionado. Libera capital retenido sin pérdidas.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleOfferTypeChange('near_expiry')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    currentOfferType === 'near_expiry'
                      ? 'border-rose-500 bg-rose-500/10 text-foreground ring-2 ring-rose-500/20'
                      : 'border-border bg-background hover:bg-muted/50 text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center gap-2 font-black text-xs text-rose-600 dark:text-rose-400">
                    <Clock className="h-4 w-4" />
                    <span>Próximo a Vencimiento</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                    Remate preventivo antes de caducar. Rescata el costo invertido.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleOfferTypeChange('clearance')}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    currentOfferType === 'clearance'
                      ? 'border-purple-500 bg-purple-500/10 text-foreground ring-2 ring-purple-500/20'
                      : 'border-border bg-background hover:bg-muted/50 text-muted-foreground'
                  }`}
                >
                  <div className="flex items-center gap-2 font-black text-xs text-purple-600 dark:text-purple-400">
                    <Flame className="h-4 w-4" />
                    <span>Liquidación / Flash</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1 leading-snug">
                    Rebaja especial por volumen o fin de lote comercial.
                  </p>
                </button>
              </div>
            </div>

            {/* SI ES PRÓXIMO A VENCIMIENTO, PEDIR FECHA */}
            {currentOfferType === 'near_expiry' && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl space-y-1">
                <label className="text-[11px] font-bold text-rose-700 dark:text-rose-300 uppercase flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Fecha de Vencimiento del Producto</span>
                </label>
                <Input
                  type="date"
                  value={specialOffer?.expiryDate || ''}
                  onChange={(e) => onSpecialOfferChange({
                    ...(specialOffer || {}),
                    expiryDate: e.target.value
                  })}
                  className="h-8 text-xs font-bold rounded-lg bg-background border-rose-300 dark:border-rose-800"
                />
              </div>
            )}

            {/* GRADO DE ACERCAMIENTO AL MARGEN PROTEGIDO */}
            <div>
              <label className="text-[11px] font-bold uppercase text-muted-foreground block mb-1.5">
                Nivel de Descuento (Acercamiento al Margen Protegido)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: 'conservative', label: 'Conservador', desc: '50% del colchón' },
                  { id: 'moderate', label: 'Moderado', desc: '65% del colchón' },
                  { id: 'near_floor', label: 'Cerca del Piso', desc: '88% del colchón' },
                  { id: 'exact_floor', label: 'Al Piso Protegido', desc: 'Margen piso exacto' },
                ].map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => handleAggressivenessChange(lvl.id as OfferAggressiveness)}
                    className={`p-2 rounded-xl text-center border text-xs font-bold transition-all ${
                      currentAggressiveness === lvl.id
                        ? 'border-amber-500 bg-amber-500/15 text-foreground ring-1 ring-amber-500/30 font-black'
                        : 'border-border bg-background text-muted-foreground hover:bg-muted/40'
                    }`}
                  >
                    <div>{lvl.label}</div>
                    <div className="text-[9px] text-muted-foreground font-normal">{lvl.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* RESULTADO FINANCIERO DE LA OFERTA ESPECIAL */}
            <div className="bg-muted/40 rounded-xl p-3.5 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge className={`${
                    specialOffer?.badgeColor === 'rose' ? 'bg-rose-500 text-white' :
                    specialOffer?.badgeColor === 'purple' ? 'bg-purple-600 text-white' :
                    'bg-amber-500 text-slate-950'
                  } text-[10px] font-black uppercase`}>
                    {offerPreview.badgeLabel}
                  </Badge>
                  <span className="text-xs text-muted-foreground font-bold">
                    Descuento: -{offerPreview.discountPercent}%
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {offerPreview.reasoning}
                </p>
              </div>

              <div className="text-right shrink-0 bg-background p-2.5 rounded-xl border border-border">
                <span className="text-[10px] text-slate-400 line-through block font-bold">
                  Precio Regular: ${ceilingPrice.toLocaleString()} {currency}
                </span>
                <span className="text-lg font-black text-amber-600 dark:text-amber-400 block leading-tight">
                  ${offerPreview.offerUnitPrice.toLocaleString()} {currency}
                </span>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-extrabold block">
                  Margen: {offerPreview.offerMarginPercent}% (+$ {offerPreview.profitPerUnit.toLocaleString()} neta)
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
