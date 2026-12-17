import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MessageSquare, Send, MessageCircle, X, Store as StoreIcon, CheckCheck, ExternalLink } from 'lucide-react';
import { Store } from '../types';
import FormattedChatText from './FormattedChatText';
import { isDemoWhatsAppNumberOrStore, openWhatsAppOrDemoSimulator } from '../utils/whatsappOrder';
import { getStoreFromOfflineCache } from '../utils/offlineCache';

interface SellerChatProps {
  storeId: string;
  storeName: string;
  storeLogo?: string | null;
  whatsappNumber?: string | null;
  store?: Store | null;
}

interface ChatMessage {
  id: string;
  text: string;
  sender: 'user' | 'store';
  timestamp: number;
  showWhatsAppCTA?: boolean;
  policySlug?: string;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'Efectivo contra entrega',
  transfer: 'Transferencia bancaria (Transfermóvil / EnZona)',
  zelle: 'Zelle (USD)',
  card: 'Tarjeta bancaria / EnZona',
  mlc: 'Transferencia MLC',
  cup: 'Efectivo o transferencia en CUP',
};

function formatLocationText(store?: Store | null): string {
  if (!store) return '';
  const parts = [
    store.settings?.address || store.location?.address,
    store.location?.locality,
    store.location?.municipality,
    store.location?.province,
  ]
    .map((p) => (p || '').trim())
    .filter(Boolean);
  return Array.from(new Set(parts)).join(', ');
}

function resolveStoreFAQ(questionText: string, storeName: string, store?: Store | null): {
  text: string;
  showWhatsAppCTA?: boolean;
  policySlug?: string;
} {
  const q = questionText.toLowerCase();
  const s = store?.settings;
  const currency = s?.mainCurrency || 'CUP';
  const locText = formatLocationText(store);
  const policySlug = store?.slug || store?.id;

  // 1. Contacto directo / ubicación / dirección
  if (
    q.includes('hablar') ||
    q.includes('vendedor') ||
    q.includes('contact') ||
    q.includes('ubica') ||
    q.includes('direc') ||
    q.includes('dónde') ||
    q.includes('donde') ||
    q.includes('teléf') ||
    q.includes('telef') ||
    q.includes('whatsapp') ||
    q.includes('telegram') ||
    q.includes('correo') ||
    q.includes('email')
  ) {
    const contactLines: string[] = [];
    if (locText) contactLines.push(`• Dirección: ${locText}`);
    const phoneDisplay = s?.whatsappNumber || s?.phone || store?.ownerPhone;
    if (phoneDisplay) contactLines.push(`• Teléfono / WhatsApp: ${phoneDisplay}`);
    if (s?.telegramUsername) contactLines.push(`• Telegram: @${s.telegramUsername.replace(/^@/, '')}`);
    if (s?.email) contactLines.push(`• Correo: ${s.email}`);
    if (s?.openingHours) contactLines.push(`• Horario: ${s.openingHours}`);

    const details =
      contactLines.length > 0
        ? contactLines.join('\n')
        : 'Puedes comunicarte directamente con nuestro equipo usando el botón de WhatsApp abajo.';

    return {
      text: `Datos de contacto y ubicación de **${storeName}**:\n\n${details}`,
      showWhatsAppCTA: true,
    };
  }

  // 2. Envíos y zonas de cobertura
  if (
    q.includes('envío') ||
    q.includes('envio') ||
    q.includes('domicilio') ||
    q.includes('entregan') ||
    q.includes('zona') ||
    q.includes('reparto') ||
    q.includes('gratis') ||
    q.includes('recogida')
  ) {
    if (s?.homeDeliveryEnabled === false) {
      const pickupInfo = locText ? ` en **${locText}**` : ' en tienda';
      return {
        text: `Actualmente **${storeName}** opera con recogida presencial${pickupInfo}. Si necesitas coordinar una entrega especial, escríbenos directo por WhatsApp.`,
        showWhatsAppCTA: true,
        policySlug,
      };
    }

    const lines: string[] = [];
    if (s?.homeDeliveryZones && s.homeDeliveryZones.length > 0) {
      lines.push(
        s.homeDeliveryZones
          .map(
            (z) =>
              `• ${z.name}: $${Number(z.price || 0).toLocaleString()} ${z.currency || currency}${
                z.estimatedTime ? ` (${z.estimatedTime})` : ''
              }`
          )
          .join('\n')
      );
    } else {
      if (s?.homeDeliveryPlaces) {
        lines.push(`• Zonas cubiertas: ${s.homeDeliveryPlaces}`);
      }
      const basePrice = s?.homeDeliveryBasePrice ?? s?.homeDeliveryPrice ?? s?.deliveryFee;
      const perKm = s?.homeDeliveryPricePerKm ?? s?.deliveryFeePerKm;
      if (typeof basePrice === 'number' && basePrice > 0) {
        lines.push(
          `• Tarifa base de envío: $${basePrice.toLocaleString()} ${currency}${
            typeof perKm === 'number' && perKm > 0 ? ` (+ $${perKm.toLocaleString()} ${currency}/km)` : ''
          }`
        );
      } else {
        lines.push('• Cobertura y tarifa calculadas según tu dirección al pasar por el Carrito.');
      }
    }

    if (s?.freeDeliveryThreshold && s.freeDeliveryThreshold > 0) {
      lines.push(`• Envío gratis en compras desde $${s.freeDeliveryThreshold.toLocaleString()} ${currency}.`);
    }
    if (s?.minOrderAmount && s.minOrderAmount > 0) {
      lines.push(`• Pedido mínimo para domicilio: $${s.minOrderAmount.toLocaleString()} ${currency}.`);
    }
    if (s?.policies?.shippingPolicy) {
      lines.push(`\n${s.policies.shippingPolicy}`);
    }

    return {
      text: `Información de entregas de **${storeName}**:\n\n${lines.join('\n')}\n\nAl confirmar tu compra en el Carrito podrás elegir recogida o entrega a domicilio.`,
      policySlug,
    };
  }

  // 3. Pagos: Transfermóvil, EnZona, Zelle, Efectivo, monedas y tasas
  if (
    q.includes('pago') ||
    q.includes('pagar') ||
    q.includes('transfermóvil') ||
    q.includes('transfermovil') ||
    q.includes('enzona') ||
    q.includes('zelle') ||
    q.includes('efectivo') ||
    q.includes('moneda') ||
    q.includes('tasa') ||
    q.includes('cup') ||
    q.includes('usd') ||
    q.includes('mlc') ||
    q.includes('eur')
  ) {
    const rawMethods = s?.activePaymentMethods && s.activePaymentMethods.length > 0 ? s.activePaymentMethods : [];
    const formattedMethods =
      rawMethods.length > 0
        ? rawMethods.map((m) => PAYMENT_METHOD_LABELS[m.toLowerCase()] || m).join(' · ')
        : 'Por confirmar directamente con la tienda';

    const notes: string[] = [`• Vías configuradas: ${formattedMethods}`];

    if (s?.enabledCurrencies && s.enabledCurrencies.length > 0) {
      notes.push(`• Monedas aceptadas: ${s.enabledCurrencies.join(', ')} (base: ${currency})`);
    }

    const rates = s?.exchangeRates || {};
    const rateList: string[] = [];
    if (rates.USD && rates.USD > 0) rateList.push(`1 USD = ${rates.USD} ${currency}`);
    if (rates.MLC && rates.MLC > 0) rateList.push(`1 MLC = ${rates.MLC} ${currency}`);
    if (rates.EUR && rates.EUR > 0) rateList.push(`1 EUR = ${rates.EUR} ${currency}`);
    if (rateList.length > 0) {
      notes.push(`• Tasas configuradas: ${rateList.join(' | ')}`);
    }

    if (s?.cashInstructions) notes.push(`• Efectivo: ${s.cashInstructions}`);
    if (s?.transferInstructions) notes.push(`• Transferencia: ${s.transferInstructions}`);
    if (s?.cupPaymentInstructions) notes.push(`• Pagos en CUP: ${s.cupPaymentInstructions}`);
    if (s?.mlcPaymentInstructions) notes.push(`• Pagos en MLC: ${s.mlcPaymentInstructions}`);
    if (s?.zelleAccount) {
      notes.push(`• Cuenta Zelle: ${s.zelleAccount}`);
    } else if (s?.zelleInstructions) {
      notes.push(`• Zelle: ${s.zelleInstructions}`);
    }

    return {
      text: `Métodos de pago configurados en **${storeName}**:\n\n${notes.join('\n')}\n\nEn el Checkout podrás elegir la moneda y forma de pago de tu preferencia.`,
    };
  }

  // 4. Horarios y tiempo de entrega
  if (
    q.includes('tiempo') ||
    q.includes('demora') ||
    q.includes('horario') ||
    q.includes('hora') ||
    q.includes('despacho') ||
    q.includes('abierto') ||
    q.includes('abre') ||
    q.includes('cierra') ||
    q.includes('entrega')
  ) {
    const etaList = (s?.homeDeliveryZones || [])
      .map((z) => z.estimatedTime)
      .filter(Boolean);
    const etaText =
      etaList.length > 0
        ? `Tiempo estimado de envío configurado según zona: **${Array.from(new Set(etaList)).slice(0, 3).join(' / ')}**.`
        : s?.homeDeliveryEnabled === false
        ? 'Actualmente las compras se coordinan para recogida en tienda.'
        : 'El tiempo exacto se confirma según tu zona al finalizar el pedido.';

    const hoursText = s?.openingHours
      ? `Nuestro horario de atención en **${storeName}** es: **${s.openingHours}**.`
      : `**${storeName}** aún no ha publicado un horario fijo en su ficha; puedes confirmar disponibilidad al instante por WhatsApp.`;

    return {
      text: `${hoursText}\n\n${etaText}\n\nAl enviar tu pedido recibirás un código de seguimiento (ej. PATI-...) para ver cada actualización.`,
      showWhatsAppCTA: !s?.openingHours,
    };
  }

  // 5. Devoluciones / políticas / seguimiento
  if (
    q.includes('devoluc') ||
    q.includes('garant') ||
    q.includes('política') ||
    q.includes('politica') ||
    q.includes('privacidad') ||
    q.includes('pedido') ||
    q.includes('seguir')
  ) {
    const policySnippets: string[] = [];
    if (s?.policies?.returnPolicy) policySnippets.push(`• Devoluciones: ${s.policies.returnPolicy}`);
    if (s?.policies?.shippingPolicy) policySnippets.push(`• Envíos: ${s.policies.shippingPolicy}`);

    const summaryText =
      policySnippets.length > 0
        ? `Políticas configuradas en **${storeName}**:\n\n${policySnippets.join('\n\n')}`
        : `Puedes revisar las políticas de envío, devoluciones y privacidad de **${storeName}** en el enlace de abajo o consultar tu compra en "Seguir mi Pedido".`;

    return {
      text: summaryText,
      policySlug,
    };
  }

  // 6. Fallback honesto: escalar directamente a WhatsApp con el dueño/vendedor real
  return {
    text: `Para darte una respuesta exacta y atención personalizada sobre "${questionText}", te recomendamos escribir directo al equipo de **${storeName}** por WhatsApp:`,
    showWhatsAppCTA: true,
  };
}

export default function SellerChat({
  storeId,
  storeName,
  storeLogo,
  whatsappNumber,
  store,
}: SellerChatProps) {
  const effectiveStore = useMemo(
    () => store || (storeId ? getStoreFromOfflineCache(storeId) : null),
    [store, storeId]
  );
  const resolvedStoreName = storeName || effectiveStore?.settings?.name || effectiveStore?.name || 'Tienda';
  const resolvedLogo = storeLogo || effectiveStore?.logo || effectiveStore?.settings?.logo;

  const [isOpen, setIsOpen] = useState(false);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: `welcome-${storeId || 'default'}`,
      text: `¡Hola! Bienvenido a **${resolvedStoreName}**. Respondo automáticamente según la configuración real de esta tienda (envíos, pagos, horarios, ubicación) o te conecto por WhatsApp.`,
      sender: 'store',
      timestamp: Date.now(),
    },
  ]);

  useEffect(() => {
    setMessages([
      {
        id: `welcome-${storeId || 'default'}`,
        text: `¡Hola! Bienvenido a **${resolvedStoreName}**. Respondo automáticamente según la configuración real de esta tienda (envíos, pagos, horarios, ubicación) o te conecto por WhatsApp.`,
        sender: 'store',
        timestamp: Date.now(),
      },
    ]);
    setInputText('');
  }, [storeId, resolvedStoreName]);

  const effectivePhone =
    whatsappNumber ||
    effectiveStore?.settings?.whatsappNumber ||
    effectiveStore?.ownerPhone ||
    effectiveStore?.settings?.phone ||
    '';
  const cleanPhone = effectivePhone ? effectivePhone.replace(/[^0-9]/g, '') : null;
  const normalizedPhone = cleanPhone
    ? (cleanPhone.startsWith('53') || cleanPhone.length > 10 ? cleanPhone : `53${cleanPhone}`)
    : null;
  const inquiryMessage = `Hola ${resolvedStoreName}, te contacto desde la plataforma PaTí.`;
  const whatsappUrl = normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(inquiryMessage)}`
    : null;
  const isDemoWhatsApp = isDemoWhatsAppNumberOrStore(normalizedPhone, effectiveStore);

  const handleOpenWhatsApp = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isDemoWhatsApp && normalizedPhone) {
      e.preventDefault();
      setIsOpen(false);
      openWhatsAppOrDemoSimulator({
        phone: normalizedPhone,
        message: inquiryMessage,
        store: effectiveStore,
        storeName: resolvedStoreName,
        kind: 'inquiry',
      });
    }
  };

  const processUserQuery = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      text: trimmed,
      sender: 'user',
      timestamp: Date.now(),
    };
    const reply = resolveStoreFAQ(trimmed, resolvedStoreName, effectiveStore);
    const botMsg: ChatMessage = {
      id: `s-${Date.now() + 1}`,
      text: reply.text,
      sender: 'store',
      timestamp: Date.now() + 10,
      showWhatsAppCTA: reply.showWhatsAppCTA,
      policySlug: reply.policySlug,
    };
    setMessages((prev) => [...prev, userMsg, botMsg]);
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    const txt = inputText.trim();
    setInputText('');
    processUserQuery(txt);
  };

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setIsOpen(true)}
        className="gap-2 rounded-full h-9 px-3 text-xs font-bold border-emerald-500/30 hover:bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
        title={`Preguntas frecuentes y contacto directo con ${resolvedStoreName}`}
      >
        <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
        <span className="hidden md:inline">Ayuda / Tienda</span>
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          showCloseButton={false}
          className="w-[95vw] sm:max-w-lg p-0 overflow-hidden flex flex-col h-[560px] max-h-[90dvh]"
        >
          <DialogHeader className="p-3.5 border-b-2 border-border bg-slate-900 text-white flex flex-row items-center justify-between gap-2 space-y-0 shrink-0 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="w-10 h-10 aspect-square rounded-2xl bg-card text-foreground border-2 border-emerald-400 flex items-center justify-center font-bold text-sm overflow-hidden shrink-0 shadow-sm p-1">
                {resolvedLogo ? (
                  <img src={resolvedLogo} alt={resolvedStoreName} className="w-full h-full object-contain" />
                ) : (
                  <StoreIcon className="w-5 h-5 stroke-[2.5]" />
                )}
              </div>
              <div className="text-left min-w-0 flex-1">
                <DialogTitle className="text-sm font-black text-white leading-tight break-words">
                  {resolvedStoreName}
                </DialogTitle>
                <DialogDescription className="text-[11px] text-emerald-400 font-bold flex items-center gap-1.5 mt-0.5 leading-tight">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse inline-block shrink-0" />
                  <span>Asistente de tienda</span>
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={handleOpenWhatsApp}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors shadow-sm border border-emerald-400 whitespace-nowrap"
                  title={isDemoWhatsApp ? 'Abrir simulador WhatsApp Demo' : 'Hablar directo por WhatsApp'}
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="hidden sm:inline">{isDemoWhatsApp ? 'WhatsApp Demo' : 'WhatsApp'}</span>
                </a>
              )}

              <Button
                id="btn-sellerchat-exit"
                type="button"
                size="sm"
                onClick={() => setIsOpen(false)}
                className="h-8 px-2.5 rounded-xl bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black text-xs shadow-md border-2 border-red-400 flex items-center gap-1 transition-all whitespace-nowrap"
                title="Cerrar ventana"
              >
                <X className="w-3.5 h-3.5 stroke-[3]" />
                <span>Salir</span>
              </Button>
            </div>
          </DialogHeader>

          {/* Messages */}
          <div className="flex-1 p-3.5 sm:p-4 overflow-y-auto space-y-3.5 bg-slate-100/70 dark:bg-slate-950/70">
            {messages.map((m) => {
              const isUser = m.sender === 'user';
              return (
                <div
                  key={m.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`w-full max-w-[90%] sm:max-w-[85%] p-3.5 rounded-2xl shadow-md border-2 transition-all ${
                      isUser
                        ? 'bg-blue-600 text-white border-blue-700 dark:border-blue-400 rounded-tr-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-950 dark:text-slate-100 border-slate-300 dark:border-slate-700 rounded-tl-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-black/10 dark:border-white/10 text-[10px] font-black uppercase tracking-wider">
                      <span className={isUser ? "text-blue-100" : "text-emerald-600 dark:text-emerald-400 font-black"}>
                        {isUser ? "Tú" : resolvedStoreName}
                      </span>
                      <span className={`opacity-80 flex items-center gap-1 font-bold ${isUser ? "text-blue-100" : "text-slate-500 dark:text-slate-400"}`}>
                        {new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        {isUser && <CheckCheck className="w-3 h-3 stroke-[3] text-emerald-300" />}
                      </span>
                    </div>

                    <div className={`text-xs sm:text-sm leading-relaxed font-medium ${
                      isUser ? 'text-white font-semibold whitespace-pre-wrap' : 'text-slate-900 dark:text-slate-100'
                    }`}>
                      {isUser ? m.text : <FormattedChatText text={m.text} />}
                    </div>

                    {!isUser && (m.showWhatsAppCTA || m.policySlug) && (
                      <div className="mt-3 pt-2 border-t border-border/60 flex flex-wrap gap-2">
                        {m.showWhatsAppCTA && whatsappUrl && (
                          <a
                            href={whatsappUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={handleOpenWhatsApp}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black shadow-xs transition-colors"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>{isDemoWhatsApp ? 'Probar WhatsApp Demo' : 'Escribir por WhatsApp'}</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                        {m.policySlug && (
                          <Link
                            to={`/store/${m.policySlug}/politicas/envios`}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-bold border border-border"
                          >
                            <span>Ver políticas completas</span>
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick FAQs - wrapped so every button shows its full label without clipping */}
          <div className="px-3 py-2.5 border-t-2 border-slate-300 dark:border-slate-800 bg-slate-200/60 dark:bg-slate-900/60 flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => processUserQuery('¿Tienen entrega a domicilio hoy y qué zonas cubren?')}
              className="text-[11px] leading-snug px-2.5 py-1.5 rounded-xl bg-background border-2 border-border hover:border-emerald-500 text-foreground transition-colors font-bold shadow-xs"
            >
              🚚 Envíos y zonas
            </button>
            <button
              type="button"
              onClick={() => processUserQuery('¿Qué métodos de pago y monedas aceptan?')}
              className="text-[11px] leading-snug px-2.5 py-1.5 rounded-xl bg-background border-2 border-border hover:border-emerald-500 text-foreground transition-colors font-bold shadow-xs"
            >
              💳 Métodos de pago
            </button>
            <button
              type="button"
              onClick={() => processUserQuery('¿Cuál es el horario y tiempo de entrega?')}
              className="text-[11px] leading-snug px-2.5 py-1.5 rounded-xl bg-background border-2 border-border hover:border-emerald-500 text-foreground transition-colors font-bold shadow-xs"
            >
              ⏱️ Horarios y entrega
            </button>
            <button
              type="button"
              onClick={() => processUserQuery('¿Cuál es la ubicación y contacto de la tienda?')}
              className="text-[11px] leading-snug px-2.5 py-1.5 rounded-xl bg-background border-2 border-border hover:border-emerald-500 text-foreground transition-colors font-bold shadow-xs"
            >
              📍 Ubicación y contacto
            </button>
            <button
              type="button"
              onClick={() => processUserQuery('Quiero hablar por WhatsApp con el vendedor')}
              className="text-[11px] leading-snug px-2.5 py-1.5 rounded-xl bg-background border-2 border-border hover:border-emerald-500 text-foreground transition-colors font-bold shadow-xs"
            >
              💬 Hablar por WhatsApp
            </button>
          </div>

          {/* Input */}
          <form onSubmit={handleSendMessage} className="p-3 border-t-2 border-border flex gap-2 bg-background shrink-0">
            <Input
              id="input-sellerchat-message"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Escribe tu consulta aquí..."
              className="rounded-2xl border-2 border-slate-400 dark:border-slate-600 bg-white dark:bg-slate-950 text-slate-950 dark:text-white font-bold text-xs sm:text-sm h-11 px-3.5 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/30 shadow-inner placeholder:text-slate-500 placeholder:font-normal flex-1 min-w-0"
            />
            <Button
              id="btn-sellerchat-send"
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-black text-xs uppercase tracking-wider rounded-2xl h-11 px-4 shrink-0 shadow-md gap-1.5 transition-all"
              disabled={!inputText.trim()}
            >
              <span>Enviar</span>
              <Send className="w-4 h-4" />
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
