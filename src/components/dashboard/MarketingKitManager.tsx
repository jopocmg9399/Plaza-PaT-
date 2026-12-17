import React, { useState, useEffect } from 'react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { 
  Share2, QrCode, Download, Copy, Sparkles, MessageCircle, 
  Send, Megaphone, Flame, CheckCircle2, RefreshCw, AlertCircle,
  Box, TrendingDown, Users, Zap, ArrowRight, Target, ShoppingBag
} from 'lucide-react';
import { toast } from 'sonner';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Product } from '../../types';
import { 
  generateSlowMoversVolumeCopy, 
  detectSlowMovers, 
  extractVolumeSavingsContext,
  SlowMoversVolumeCopyResult 
} from '../../services/marketingAiService';

interface MarketingKitManagerProps {
  platformMode?: boolean;
  storeId?: string;
  storeName?: string;
  storeSlug?: string;
  canUseAi?: boolean;
}

export default function MarketingKitManager({
  platformMode = false,
  storeId,
  storeName = 'Mi Negocio',
  storeSlug = '',
  canUseAi = true,
}: MarketingKitManagerProps) {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [generatorMode, setGeneratorMode] = useState<'volume_savings' | 'standard'>('volume_savings');
  const [channel, setChannel] = useState<'whatsapp' | 'facebook' | 'telegram' | 'instagram'>('whatsapp');
  const [tone, setTone] = useState<'cuban_promo' | 'combo_ahorro' | 'liquidacion_flash' | 'mayoreo'>('cuban_promo');
  
  // Volume Savings specific options
  const [targetAudience, setTargetAudience] = useState<'familias' | 'revendedores' | 'negocios_cafeterias' | 'compra_colectiva'>('familias');
  const [urgencyLevel, setUrgencyLevel] = useState<'alta' | 'moderada' | 'relampago'>('alta');
  const [customBenefitNote, setCustomBenefitNote] = useState('');
  
  const [isGenerating, setIsGenerating] = useState(false);
  
  // Results
  const [volumeResult, setVolumeResult] = useState<SlowMoversVolumeCopyResult | null>(null);
  const [marketingResult, setMarketingResult] = useState<{
    headline?: string;
    copyText?: string;
    suggestedDiscount?: string;
    comboProposal?: string;
    callToAction?: string;
    recommendedHashtags?: string[];
  } | null>(null);

  const [activeChannelTab, setActiveChannelTab] = useState<'whatsapp' | 'facebook' | 'telegram' | 'instagram'>('whatsapp');

  const storeUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/store/${storeSlug || storeId || ''}`
    : `https://pati.cu/store/${storeSlug || storeId || ''}`;

  useEffect(() => {
    if (!storeId) return;
    const fetchProds = async () => {
      try {
        const q = query(collection(db, 'products'), where('storeId', '==', storeId));
        const snap = await getDocs(q);
        const list: Product[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() } as Product));
        setProducts(list);

        // Auto-select slow movers if in volume_savings mode
        const slow = detectSlowMovers(list);
        if (slow.length > 0) {
          setSelectedProductIds(slow.slice(0, 3).map((p) => p.id));
        }
      } catch (err) {
        console.error(err);
      }
    };
    fetchProds();
  }, [storeId]);

  const copyStoreUrl = () => {
    navigator.clipboard.writeText(storeUrl);
    toast.success('Enlace oficial de la tienda copiado');
  };

  const handleToggleProduct = (id: string) => {
    setSelectedProductIds((prev) => 
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    );
  };

  const handleAutoSelectSlowMovers = () => {
    const slow = detectSlowMovers(products);
    if (slow.length === 0) {
      toast.info('No se encontraron productos lentos marcados o con alto stock.');
      return;
    }
    const ids = slow.map((p) => p.id);
    setSelectedProductIds(ids);
    toast.success(`🎯 Detectados y seleccionados ${ids.length} productos con potencial de ahorro por volumen.`);
  };

  const handleGenerateVolumeCopy = async () => {
    if (!canUseAi && !platformMode) {
      toast.error('El Asistente IA de Marketing está incluido en Plan Pro + IA, Plan Diáspora y Plan Fundador. Actualiza tu plan en Configuración → Suscripción.');
      return;
    }
    const selectedProds = products.filter((p) => selectedProductIds.includes(p.id));
    if (selectedProds.length === 0) {
      toast.error('Selecciona al menos un producto para redactar la campaña de ahorro por volumen');
      return;
    }

    try {
      setIsGenerating(true);
      const result = await generateSlowMoversVolumeCopy({
        slowMovers: selectedProds,
        storeInfo: {
          id: storeId,
          name: storeName,
          url: storeUrl,
          ownerPhone: 'WhatsApp de la tienda',
          currency: selectedProds[0]?.currency || 'CUP',
        },
        channel,
        targetAudience,
        urgencyLevel,
        customBenefitNote: customBenefitNote.trim() || undefined,
      });

      setVolumeResult(result);
      setActiveChannelTab(channel);
      toast.success('¡Textos persuasivos con foco en ahorro por volumen generados con éxito!');
    } catch (err: any) {
      toast.error(err.message || 'No se pudo generar el texto de marketing');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateStandardMarketing = async () => {
    if (!canUseAi && !platformMode) {
      toast.error('El Asistente IA de Marketing está incluido en Plan Pro + IA, Plan Diáspora y Plan Fundador. Actualiza tu plan en Configuración → Suscripción.');
      return;
    }
    const selectedProds = products.filter((p) => selectedProductIds.includes(p.id));
    if (selectedProds.length === 0) {
      toast.error('Selecciona al menos un producto para redactar el anuncio');
      return;
    }

    try {
      setIsGenerating(true);
      const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const res = await fetch('/api/gemini/marketing-generator', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          storeId,
          products: selectedProds,
          channel,
          tone,
          storeInfo: {
            id: storeId,
            name: storeName,
            url: storeUrl,
          }
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson?.error || 'Error en el servicio de redacción comercial');
      }

      const data = await res.json();
      setMarketingResult(data);
      toast.success('¡Texto de marketing redactado con éxito!');
    } catch (err: any) {
      toast.error(err.message || 'No se pudo generar el texto de marketing');
    } finally {
      setIsGenerating(false);
    }
  };

  const copyTextToClipboard = (text: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    toast.success('¡Texto copiado al portapapeles! Listo para pegar en redes.');
  };

  const shareTextWhatsApp = (text: string) => {
    if (!text) return;
    const textEncoded = encodeURIComponent(text);
    window.open(`https://api.whatsapp.com/send?text=${textEncoded}`, '_blank');
  };

  // Selected products savings highlights
  const selectedProducts = products.filter((p) => selectedProductIds.includes(p.id));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground flex items-center gap-2">
          <span>{platformMode ? 'Kit de Marketing de la Plaza' : `Kit de Marketing de ${storeName}`}</span>
          <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-xs font-bold">
            Promoción & Redes
          </Badge>
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Estrategias comerciales, enlaces oficiales y generador con IA para rotar inventario lento mediante <strong>ahorro por volumen</strong>.
        </p>
      </div>

      {/* Mode Selector Header Banner */}
      <div className="p-4 rounded-2xl bg-gradient-to-r from-emerald-500/15 via-emerald-500/5 to-transparent border border-emerald-500/30 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Box className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-foreground flex items-center gap-2">
              <span>Estrategia: Rotación de Productos Lentos por Volumen</span>
              <Badge className="bg-emerald-600 text-white text-[10px] uppercase font-black">
                Alta Conversión
              </Badge>
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5 max-w-2xl leading-relaxed">
              En lugar de rebajar precios al menudeo, ofrece <strong>cajas, bultos y compras en grupo (vaquitas)</strong>. La IA redacta textos que destacan cuánto dinero ahorra el comprador al llevar cantidad.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 bg-muted/60 p-1 rounded-xl border border-border shrink-0">
          <Button
            size="sm"
            variant={generatorMode === 'volume_savings' ? 'default' : 'ghost'}
            onClick={() => setGeneratorMode('volume_savings')}
            className={`rounded-lg text-xs font-black gap-1.5 h-8 ${
              generatorMode === 'volume_savings' ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm' : 'text-muted-foreground'
            }`}
          >
            <Box className="w-3.5 h-3.5" />
            <span>Ahorro por Volumen (Lentos)</span>
          </Button>
          <Button
            size="sm"
            variant={generatorMode === 'standard' ? 'default' : 'ghost'}
            onClick={() => setGeneratorMode('standard')}
            className={`rounded-lg text-xs font-black gap-1.5 h-8 ${
              generatorMode === 'standard' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Promo General</span>
          </Button>
        </div>
      </div>

      {/* Basic Links & QR */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <Share2 className="w-5 h-5 text-emerald-600" />
              Enlace Directo a tu Catálogo
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Comparte este enlace con tus clientes por WhatsApp o ponlo en la biografía de tus redes.
            </p>
            <div className="p-2.5 rounded-xl bg-muted text-xs font-mono text-foreground truncate select-all">
              {storeUrl}
            </div>
            <Button onClick={copyStoreUrl} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-2 font-bold text-xs">
              <Copy className="w-4 h-4" /> Copiar Enlace
            </Button>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <QrCode className="w-5 h-5 text-blue-600" />
              Código QR de la Tienda
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Imprime este código QR para colocarlo en tu mostrador o vitrina física.
            </p>
            <div className="flex justify-center p-2.5 bg-white rounded-xl border w-fit mx-auto">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(storeUrl)}`}
                alt="QR Code"
                className="w-24 h-24"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* AI MARKETING GENERATOR: VOLUME SAVINGS FOR SLOW MOVERS */}
      {generatorMode === 'volume_savings' && (
        <Card className="border-2 border-emerald-500/30 bg-card overflow-hidden shadow-sm">
          <CardHeader className="bg-gradient-to-r from-emerald-500/10 via-background to-emerald-500/5 pb-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                  <TrendingDown className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-base font-black text-foreground flex items-center gap-2">
                    <span>Generador de Textos para Redes: Ahorro por Volumen</span>
                    <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase">
                      Lento Movimiento
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Convierte productos de lenta rotación en ofertas irresistibles por caja o bulto para WhatsApp, Facebook, Instagram y Telegram.
                  </CardDescription>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAutoSelectSlowMovers}
                className="text-xs font-bold border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 rounded-xl gap-1.5 shrink-0"
              >
                <Target className="w-3.5 h-3.5 text-emerald-600" />
                <span>Auto-Detectar Lento Movimiento</span>
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-5 space-y-5">
            {/* Step 1: Select Products */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <span>1. Selecciona los productos a rotar:</span>
                  <span className="text-[11px] font-normal lowercase text-muted-foreground">
                    (Marcados o con alto stock y empaques)
                  </span>
                </label>
                <span className="text-xs text-muted-foreground font-bold">
                  {selectedProductIds.length} seleccionados
                </span>
              </div>

              {products.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hay productos registrados en la tienda.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 max-h-56 overflow-y-auto pr-1">
                  {products.map((prod) => {
                    const isSelected = selectedProductIds.includes(prod.id);
                    const isExplicitSlow = prod.isSlowMover === true;
                    const savingsContext = extractVolumeSavingsContext(prod);
                    const bestPack = savingsContext.packagingSummaries[0];

                    return (
                      <div
                        key={prod.id}
                        onClick={() => handleToggleProduct(prod.id)}
                        className={`p-3 rounded-xl border text-xs cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                          isSelected 
                            ? 'border-emerald-500 bg-emerald-500/10 text-foreground font-bold shadow-sm' 
                            : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="truncate text-foreground font-bold text-xs">{prod.name}</p>
                              {isExplicitSlow && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-400 font-black">
                                  Hueso
                                </span>
                              )}
                            </div>
                            <span className="text-[11px] font-mono text-foreground/80 block mt-0.5">
                              Unidad: ${prod.price} {prod.currency || 'CUP'} • Stock: {prod.stock}
                            </span>
                          </div>

                          <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border mt-0.5 ${
                            isSelected ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-muted-foreground/30'
                          }`}>
                            {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                          </div>
                        </div>

                        {bestPack ? (
                          <div className="p-1.5 rounded-lg bg-background/80 border border-emerald-500/20 text-[10px] space-y-0.5">
                            <div className="flex items-center justify-between font-bold text-emerald-700 dark:text-emerald-300">
                              <span>{bestPack.name} (x{bestPack.quantity})</span>
                              <span>-${bestPack.discountPercent}%</span>
                            </div>
                            <div className="text-muted-foreground text-[9px] flex items-center justify-between">
                              <span>${bestPack.pricePerUnitInPack} c/u</span>
                              <span>Ahorra ${bestPack.totalSavingsPerPack}</span>
                            </div>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground italic">
                            Sin empaques registrados (se sugerirá mayoreo estándar)
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Context Savings Highlight Preview if selected */}
            {selectedProducts.length > 0 && (
              <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5 text-emerald-600" />
                  Resumen de Ahorro que la IA destacará en las redes:
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {selectedProducts.map((p) => {
                    const ctx = extractVolumeSavingsContext(p);
                    const best = ctx.packagingSummaries[0];
                    return (
                      <div key={p.id} className="p-2 rounded-lg bg-card border border-border text-[11px]">
                        <p className="font-bold text-foreground truncate">{p.name}</p>
                        <p className="text-muted-foreground text-[10px]">
                          Unidad: <span className="font-semibold text-foreground">${ctx.unitPrice} {ctx.currency}</span>
                        </p>
                        {best ? (
                          <p className="text-emerald-600 dark:text-emerald-400 font-black text-[10px] mt-0.5">
                            En {best.name}: ${best.pricePerUnitInPack} c/u (Ahorra ${best.totalSavingsPerPack} {ctx.currency})
                          </p>
                        ) : (
                          <p className="text-amber-600 text-[10px]">Descuento por volumen sugerido: 10% - 15%</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 2: Target Audience & Urgency */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-border">
              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  2. Público Objetivo:
                </label>
                <select
                  value={targetAudience}
                  onChange={(e: any) => setTargetAudience(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="familias">👨‍👩‍👧 Familias y Hogares (Ahorro mensual)</option>
                  <option value="compra_colectiva">🤝 Compra Colectiva ("Vaquita" entre vecinos)</option>
                  <option value="revendedores">💼 Revendedores y Emprendedores (Margen)</option>
                  <option value="negocios_cafeterias">☕ Negocios y Cafeterías Locales</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  3. Nivel de Urgencia Comercial:
                </label>
                <select
                  value={urgencyLevel}
                  onChange={(e: any) => setUrgencyLevel(e.target.value)}
                  className="w-full h-9 px-3 rounded-xl bg-background border border-border text-xs font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
                >
                  <option value="alta">🔥 Alta (Hasta agotar existencia en almacén)</option>
                  <option value="relampago">⚡ Relámpago (Oferta de 24 a 48 horas)</option>
                  <option value="moderada">📦 Permanente (Precio preferencial por bulto)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  4. Beneficio Adicional (Opcional):
                </label>
                <Input
                  placeholder="Ej: Envío gratis a partir de 2 cajas"
                  value={customBenefitNote}
                  onChange={(e) => setCustomBenefitNote(e.target.value)}
                  className="h-9 rounded-xl text-xs"
                />
              </div>
            </div>

            {/* Step 3: Social Media Channels */}
            <div className="space-y-1.5 pt-2 border-t border-border">
              <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                5. Canal Principal Preferido:
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Button
                  type="button"
                  variant={channel === 'whatsapp' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setChannel('whatsapp')}
                  className={`rounded-xl text-xs font-bold gap-1.5 justify-start ${
                    channel === 'whatsapp' ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : ''
                  }`}
                >
                  <MessageCircle className="w-4 h-4 text-emerald-500" />
                  WhatsApp
                </Button>
                <Button
                  type="button"
                  variant={channel === 'facebook' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setChannel('facebook')}
                  className={`rounded-xl text-xs font-bold gap-1.5 justify-start ${
                    channel === 'facebook' ? 'bg-blue-600 hover:bg-blue-700 text-white' : ''
                  }`}
                >
                  <Share2 className="w-4 h-4 text-blue-500" />
                  Facebook
                </Button>
                <Button
                  type="button"
                  variant={channel === 'telegram' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setChannel('telegram')}
                  className={`rounded-xl text-xs font-bold gap-1.5 justify-start ${
                    channel === 'telegram' ? 'bg-sky-600 hover:bg-sky-700 text-white' : ''
                  }`}
                >
                  <Send className="w-4 h-4 text-sky-500" />
                  Telegram
                </Button>
                <Button
                  type="button"
                  variant={channel === 'instagram' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setChannel('instagram')}
                  className={`rounded-xl text-xs font-bold gap-1.5 justify-start ${
                    channel === 'instagram' ? 'bg-pink-600 hover:bg-pink-700 text-white' : ''
                  }`}
                >
                  <Flame className="w-4 h-4 text-pink-500" />
                  Instagram
                </Button>
              </div>
            </div>

            <Button
              onClick={handleGenerateVolumeCopy}
              disabled={isGenerating || selectedProductIds.length === 0}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase tracking-wider h-11 rounded-xl shadow-md gap-2 shadow-emerald-600/20"
            >
              <TrendingDown className="w-4 h-4" />
              {isGenerating
                ? 'Calculando Ahorro y Generando Textos con IA...'
                : canUseAi || platformMode
                ? 'Generar Textos Persuasivos de Ahorro por Volumen'
                : 'Generar Textos IA (Requiere Plan Pro + IA)'}
            </Button>

            {/* Generated Volume Savings Result Display */}
            {volumeResult && (
              <div className="mt-5 p-5 rounded-2xl bg-muted/40 border border-emerald-500/30 space-y-4 animate-fade-in">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
                  <div>
                    <h4 className="font-black text-base text-foreground flex items-center gap-2">
                      <span>{volumeResult.headline}</span>
                    </h4>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {volumeResult.hook}
                    </p>
                  </div>
                  
                  {/* Channel Tabs */}
                  <div className="flex items-center gap-1 bg-card p-1 rounded-xl border border-border shrink-0">
                    {(['whatsapp', 'facebook', 'telegram', 'instagram'] as const).map((ch) => (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setActiveChannelTab(ch)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold capitalize transition-all ${
                          activeChannelTab === ch 
                            ? 'bg-emerald-600 text-white shadow-sm' 
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Volume Savings Highlights Cards */}
                {volumeResult.volumeSavingsHighlights && volumeResult.volumeSavingsHighlights.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                      Desglose de Ahorro Calculado:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {volumeResult.volumeSavingsHighlights.map((hl, idx) => (
                        <div key={idx} className="p-3 rounded-xl bg-card border border-emerald-500/20 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-foreground truncate">{hl.productName}</span>
                            <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20 text-[10px] font-black">
                              -{hl.savingsPercent}%
                            </Badge>
                          </div>
                          <div className="text-[11px] text-muted-foreground space-y-0.5">
                            <div>Unidad regular: <span className="font-semibold text-foreground">{hl.unitPrice}</span></div>
                            <div>En {hl.presentation}: <span className="font-bold text-emerald-600">{hl.volumePrice}</span></div>
                            <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                              Ahorro: {hl.savingsAmount}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Channel text preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                      Texto Optimizado para {activeChannelTab.toUpperCase()}:
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => copyTextToClipboard(volumeResult.channelCopies[activeChannelTab] || volumeResult.copyText)}
                        className="rounded-xl text-xs font-bold gap-1 h-8"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar Texto
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => shareTextWhatsApp(volumeResult.channelCopies[activeChannelTab] || volumeResult.copyText)}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1 h-8"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Compartir en WhatsApp
                      </Button>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-card border border-border text-xs whitespace-pre-wrap font-sans leading-relaxed text-foreground select-all max-h-80 overflow-y-auto">
                    {volumeResult.channelCopies[activeChannelTab] || volumeResult.copyText}
                  </div>
                </div>

                {/* Call to action & social tips */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-border">
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 block mb-1">
                      📢 Cierre / Llamado a la Acción:
                    </span>
                    <p className="text-muted-foreground">{volumeResult.callToAction}</p>
                  </div>

                  {volumeResult.socialTips && volumeResult.socialTips.length > 0 && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs">
                      <span className="font-bold text-amber-700 dark:text-amber-300 block mb-1">
                        💡 Tips de Venta para Redes:
                      </span>
                      <ul className="list-disc list-inside text-muted-foreground space-y-0.5">
                        {volumeResult.socialTips.map((tip, idx) => (
                          <li key={idx}>{tip}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                {volumeResult.hashtags && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {volumeResult.hashtags.map((tag, idx) => (
                      <Badge key={idx} variant="outline" className="text-[10px] text-muted-foreground font-mono">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* STANDARD AI MARKETING GENERATOR */}
      {generatorMode === 'standard' && (
        <Card className="border-2 border-primary/20 bg-card overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-primary/10 via-background to-primary/5 pb-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <CardTitle className="text-base font-black text-foreground flex items-center gap-2">
                    <span>Generador de Textos Comerciales con IA</span>
                    <Badge className="bg-amber-500 text-slate-950 text-[10px] font-black uppercase">
                      Especial Cuba
                    </Badge>
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Redacta publicaciones para promociones de tienda, combos y ofertas del día.
                  </CardDescription>
                </div>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-5 space-y-5">
            {/* Step 1: Select Products */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  1. Selecciona los productos a promocionar:
                </label>
                <span className="text-xs text-muted-foreground font-bold">
                  {selectedProductIds.length} seleccionados
                </span>
              </div>

              {products.length === 0 ? (
                <p className="text-xs text-muted-foreground">No hay productos registrados en la tienda.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                  {products.map((prod) => {
                    const isSelected = selectedProductIds.includes(prod.id);
                    return (
                      <div
                        key={prod.id}
                        onClick={() => handleToggleProduct(prod.id)}
                        className={`p-2.5 rounded-xl border text-xs cursor-pointer transition-all flex items-center justify-between ${
                          isSelected 
                            ? 'border-primary bg-primary/10 text-foreground font-bold' 
                            : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate text-foreground font-semibold">{prod.name}</p>
                          <span className="text-[10px] font-mono">${prod.price} {prod.currency || 'CUP'} • Stock: {prod.stock}</span>
                        </div>
                        <div className={`w-4 h-4 rounded flex items-center justify-center shrink-0 border ${isSelected ? 'bg-primary border-primary text-primary-foreground' : 'border-muted-foreground/30'}`}>
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Step 2: Channel & Tone */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-border">
              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  2. Canal de Publicación:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={channel === 'whatsapp' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setChannel('whatsapp')}
                    className="rounded-xl text-xs font-bold gap-1.5 justify-start"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-500" />
                    WhatsApp
                  </Button>
                  <Button
                    type="button"
                    variant={channel === 'facebook' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setChannel('facebook')}
                    className="rounded-xl text-xs font-bold gap-1.5 justify-start"
                  >
                    <Share2 className="w-4 h-4 text-blue-500" />
                    Facebook
                  </Button>
                  <Button
                    type="button"
                    variant={channel === 'telegram' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setChannel('telegram')}
                    className="rounded-xl text-xs font-bold gap-1.5 justify-start"
                  >
                    <Send className="w-4 h-4 text-sky-500" />
                    Telegram
                  </Button>
                  <Button
                    type="button"
                    variant={channel === 'instagram' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setChannel('instagram')}
                    className="rounded-xl text-xs font-bold gap-1.5 justify-start"
                  >
                    <Flame className="w-4 h-4 text-pink-500" />
                    Instagram
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-muted-foreground">
                  3. Enfoque o Estilo de Venta:
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={tone === 'cuban_promo' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTone('cuban_promo')}
                    className="rounded-xl text-xs font-bold justify-start truncate"
                  >
                    🇨🇺 Comercial Criollo
                  </Button>
                  <Button
                    type="button"
                    variant={tone === 'combo_ahorro' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTone('combo_ahorro')}
                    className="rounded-xl text-xs font-bold justify-start truncate"
                  >
                    🛒 Combo Ahorro
                  </Button>
                  <Button
                    type="button"
                    variant={tone === 'liquidacion_flash' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTone('liquidacion_flash')}
                    className="rounded-xl text-xs font-bold justify-start truncate"
                  >
                    ⚡ Oferta Relámpago
                  </Button>
                  <Button
                    type="button"
                    variant={tone === 'mayoreo' ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => setTone('mayoreo')}
                    className="rounded-xl text-xs font-bold justify-start truncate"
                  >
                    📦 Mayoreo / Bulto
                  </Button>
                </div>
              </div>
            </div>

            <Button
              onClick={handleGenerateStandardMarketing}
              disabled={isGenerating || selectedProductIds.length === 0}
              className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-black text-xs uppercase tracking-wider h-11 rounded-xl shadow-md gap-2"
            >
              <Sparkles className="w-4 h-4" />
              {isGenerating ? 'Generando Anuncio con IA Criolla...' : 'Redactar Anuncio Publicitario'}
            </Button>

            {/* Generated Standard Result Display */}
            {marketingResult && (
              <div className="mt-4 p-4 rounded-2xl bg-muted/40 border border-border space-y-3 animate-fade-in">
                <div className="flex items-center justify-between border-b border-border pb-2">
                  <div>
                    <h4 className="font-bold text-sm text-foreground">{marketingResult.headline}</h4>
                    <span className="text-[10px] text-muted-foreground uppercase font-bold">
                      Canal optimizado: {channel.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyTextToClipboard(marketingResult.copyText || '')}
                      className="rounded-xl text-xs font-bold gap-1 h-8"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Copiar
                    </Button>
                    {channel === 'whatsapp' && (
                      <Button
                        size="sm"
                        onClick={() => shareTextWhatsApp(marketingResult.copyText || '')}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold gap-1 h-8"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Enviar por WhatsApp
                      </Button>
                    )}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-card border border-border text-xs whitespace-pre-wrap font-sans leading-relaxed text-foreground select-all">
                  {marketingResult.copyText}
                </div>

                {marketingResult.suggestedDiscount && (
                  <div className="flex items-center gap-2 text-xs text-amber-600 dark:text-amber-400 bg-amber-500/10 p-2.5 rounded-xl">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span><strong>Tip de Venta:</strong> {marketingResult.suggestedDiscount}</span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
