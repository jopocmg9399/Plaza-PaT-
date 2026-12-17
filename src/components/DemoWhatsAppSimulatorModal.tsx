import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  MessageCircle,
  CheckCheck,
  Copy,
  Check,
  Send,
  PackageSearch,
  ExternalLink,
  Info,
  Store as StoreIcon,
} from 'lucide-react';
import {
  DemoWhatsAppPayload,
  copyWhatsAppMessage,
  openWhatsAppWithOrder,
} from '../utils/whatsappOrder';
import { toast } from 'sonner';

interface SimChatBubble {
  id: string;
  sender: 'customer' | 'store';
  text: string;
  time: string;
}

function nowTime(): string {
  return new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
}

function buildInitialAutoReply(payload: DemoWhatsAppPayload): string {
  const isOrder = payload.kind === 'order' || Boolean(payload.orderNumber);
  if (isOrder) {
    const orderCode = payload.orderNumber || 'PATI-DEMO';
    const totalLine =
      payload.totalCUP && payload.totalCUP > 0
        ? ` por $${payload.totalCUP.toLocaleString()} CUP`
        : payload.totalMLC && payload.totalMLC > 0
        ? ` por $${payload.totalMLC.toLocaleString()} MLC`
        : '';
    const deliveryNote =
      payload.deliveryMethod === 'pickup'
        ? 'Prepararemos tu paquete para recogida en mostrador en unos 20 minutos.'
        : 'Confirmado para envío local (tiempo estimado: 25 - 40 min en Vedado / Plaza).';

    return (
      `¡Hola! Hemos recibido tu pedido de prueba #${orderCode}${totalLine} en ${payload.storeName}.\n\n` +
      `✅ Respuesta simulada automática (Demo):\n` +
      `• Stock verificado en catálogo.\n` +
      `• ${deliveryNote}\n` +
      `• Puedes abrir "Seguir pedido Demo" abajo para probar la pantalla de rastreo con el código #${orderCode}.`
    );
  }

  return (
    `¡Hola! Gracias por escribir a ${payload.storeName} (${payload.displayPhone || '+53 5234 5678'}).\n\n` +
    `✅ Respuesta simulada automática (Demo):\n` +
    `• Hoy tenemos entregas activas en La Habana y recogida en tienda.\n` +
    `• Todos los productos muestran sus escalas de ahorro en dinero según unidades o cajas.\n` +
    `• Escríbeme aquí debajo o elige una consulta rápida para probar el flujo.`
  );
}

function resolveInteractiveDemoReply(question: string, storeName: string): string {
  const q = question.toLowerCase();
  if (q.includes('entrega') || q.includes('domicilio') || q.includes('envio') || q.includes('envío')) {
    return (
      `[Demo ${storeName}] Realizamos entregas en Vedado ($200 CUP), Nuevo Vedado ($250 CUP), Centro Habana ($300 CUP) y Playa ($380 CUP). ` +
      `Envío gratis desde $7,500 CUP. En una tienda real, el mensajero recibe tu ubicación exacta.`
    );
  }
  if (q.includes('mayor') || q.includes('escala') || q.includes('descuento') || q.includes('caja')) {
    return (
      `[Demo ${storeName}] Al elegir Cajas o subir unidades en el catálogo o ficha, ves cuánto dinero ahorras por unidad y en total (ej. -25 CUP p/u en 10+ u. = $250 CUP de ahorro). ` +
      `El mismo precio por escala se mantiene exacto hasta el Checkout.`
    );
  }
  if (q.includes('pago') || q.includes('transfer') || q.includes('zelle') || q.includes('efectivo')) {
    return (
      `[Demo ${storeName}] Aceptamos Efectivo contra entrega, Transfermóvil / EnZona y Zelle. ` +
      `En una tienda real recibirías aquí el número de tarjeta o cuenta Zelle verificada del comercio.`
    );
  }
  return (
    `[Demo ${storeName}] Mensaje recibido en el simulador (+53 5234 5678). ` +
    `En una Tienda REAL, este chat ocurriría directamente en WhatsApp con el dueño o gestor del negocio.`
  );
}

export default function DemoWhatsAppSimulatorModal() {
  const navigate = useNavigate();
  const [payload, setPayload] = useState<DemoWhatsAppPayload | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<SimChatBubble[]>([]);
  const [isTyping, setIsTyping] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let replyTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOpen = (e: Event) => {
      const detail = (e as CustomEvent<DemoWhatsAppPayload>)?.detail;
      if (!detail) return;
      if (replyTimer) clearTimeout(replyTimer);

      setPayload(detail);
      setIsOpen(true);
      setCopied(false);
      setFollowUpInput('');
      setMessages([
        {
          id: `cust-${Date.now()}`,
          sender: 'customer',
          text: detail.message,
          time: nowTime(),
        },
      ]);
      setIsTyping(true);

      replyTimer = setTimeout(() => {
        setIsTyping(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `store-${Date.now()}`,
            sender: 'store',
            text: buildInitialAutoReply(detail),
            time: nowTime(),
          },
        ]);
      }, 450);
    };

    window.addEventListener('pati_open_demo_whatsapp', handleOpen);
    return () => {
      window.removeEventListener('pati_open_demo_whatsapp', handleOpen);
      if (replyTimer) clearTimeout(replyTimer);
    };
  }, []);

  const handleSendFollowUp = (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || !payload) return;
    setFollowUpInput('');
    setMessages((prev) => [
      ...prev,
      { id: `cust-${Date.now()}`, sender: 'customer', text: clean, time: nowTime() },
    ]);
    setIsTyping(true);
    setTimeout(() => {
      setIsTyping(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `store-${Date.now()}`,
          sender: 'store',
          text: resolveInteractiveDemoReply(clean, payload.storeName),
          time: nowTime(),
        },
      ]);
    }, 350);
  };

  const handleCopy = async () => {
    if (!payload) return;
    const ok = await copyWhatsAppMessage(payload.message);
    if (ok) {
      setCopied(true);
      toast.success('Mensaje de pedido copiado al portapapeles');
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleTrackDemoOrder = () => {
    if (!payload?.orderNumber) return;
    setIsOpen(false);
    navigate(`/seguir-pedido?order=${encodeURIComponent(payload.orderNumber)}`);
  };

  if (!payload) return null;

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="w-[95vw] sm:max-w-lg p-0 overflow-hidden flex flex-col max-h-[90dvh] border-border bg-card">
        <DialogHeader className="p-3.5 sm:p-4 pr-10 bg-[#075E54] text-white shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-10 w-10 rounded-full bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <MessageCircle className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0 flex-1 text-left">
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle className="text-sm sm:text-base font-black text-white truncate">
                  {payload.storeName} · WhatsApp Demo
                </DialogTitle>
                <Badge className="bg-amber-400 text-slate-950 border-none text-[9px] font-black uppercase px-1.5 py-0">
                  Simulador
                </Badge>
              </div>
              <DialogDescription className="text-[11px] text-emerald-100 font-semibold mt-0.5 truncate">
                {payload.displayPhone || '+53 5234 5678'} · Respuesta demostrativa en vivo
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Chat Simulation Area */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3 bg-[#ECE5DD] dark:bg-slate-950/90 min-h-[220px]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.sender === 'customer' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs shadow-sm whitespace-pre-wrap break-words leading-relaxed ${
                  m.sender === 'customer'
                    ? 'bg-[#DCF8C6] dark:bg-emerald-900/80 text-slate-900 dark:text-emerald-50 rounded-tr-xs border border-emerald-500/20'
                    : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-tl-xs border border-border'
                }`}
              >
                {m.sender === 'store' && (
                  <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1 mb-1">
                    <StoreIcon className="h-3 w-3" />
                    {payload.storeName} ({payload.displayPhone || '+53 5234 5678'})
                  </span>
                )}
                <p>{m.text}</p>
                <div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-65">
                  <span>{m.time}</span>
                  {m.sender === 'customer' && (
                    <CheckCheck className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                  )}
                </div>
              </div>
            </div>
          ))}

          {isTyping && (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-tl-xs bg-white dark:bg-slate-900 border border-border px-3.5 py-2 text-[11px] font-semibold text-muted-foreground animate-pulse">
                {payload.storeName} está respondiendo...
              </div>
            </div>
          )}
        </div>

        {/* Quick Interactive Demo Replies */}
        <div className="px-3.5 py-2 bg-muted/60 border-t border-border flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          <button
            type="button"
            onClick={() => handleSendFollowUp('¿Hacen entrega hoy en Vedado?')}
            className="text-[11px] font-bold whitespace-nowrap px-2.5 py-1 rounded-xl bg-background border border-border hover:border-emerald-500 transition-colors cursor-pointer"
          >
            🚚 ¿Entregan hoy?
          </button>
          <button
            type="button"
            onClick={() => handleSendFollowUp('¿Cómo funcionan las escalas por mayor?')}
            className="text-[11px] font-bold whitespace-nowrap px-2.5 py-1 rounded-xl bg-background border border-border hover:border-emerald-500 transition-colors cursor-pointer"
          >
            💰 ¿Precios por mayor?
          </button>
          <button
            type="button"
            onClick={() => handleSendFollowUp('¿Qué formas de pago aceptan?')}
            className="text-[11px] font-bold whitespace-nowrap px-2.5 py-1 rounded-xl bg-background border border-border hover:border-emerald-500 transition-colors cursor-pointer"
          >
            💳 ¿Formas de pago?
          </button>
        </div>

        {/* Follow-up Demo Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendFollowUp(followUpInput);
          }}
          className="px-3.5 py-2 bg-background border-t border-border flex items-center gap-2 shrink-0"
        >
          <Input
            value={followUpInput}
            onChange={(e) => setFollowUpInput(e.target.value)}
            placeholder="Escribe una consulta rápida de prueba..."
            className="h-9 rounded-xl text-xs flex-1"
          />
          <Button
            type="submit"
            size="sm"
            disabled={!followUpInput.trim()}
            className="h-9 px-3 rounded-xl bg-[#25D366] hover:bg-[#20BD5A] text-white font-bold gap-1 shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Probar</span>
          </Button>
        </form>

        {/* Demo vs Real Explanation */}
        <div className="px-3.5 py-2.5 bg-amber-500/10 border-t border-amber-500/25 text-[11px] text-amber-950 dark:text-amber-200 leading-relaxed flex items-start gap-2 shrink-0">
          <Info className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong>Demo vs. Tienda REAL:</strong> En este Demo el número{' '}
            <span className="font-mono font-bold">{payload.displayPhone || '+53 5234 5678'}</span> es
            ficticio y responde aquí mismo sin cobrar ni enviar mensajes reales.{' '}
            <strong>En tu Tienda REAL:</strong> el botón abre WhatsApp directo al teléfono del dueño,
            descuenta inventario, guarda el pedido en tu Panel y activa el rastreo en tiempo real.
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-3 bg-card border-t border-border flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopy}
              className="rounded-xl text-xs font-bold gap-1.5 h-9"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copiado' : 'Copiar mensaje'}</span>
            </Button>

            {payload.orderNumber && (
              <Button
                type="button"
                size="sm"
                onClick={handleTrackDemoOrder}
                className="rounded-xl text-xs font-black gap-1.5 h-9 bg-primary text-primary-foreground"
              >
                <PackageSearch className="h-3.5 w-3.5" />
                <span>Seguir pedido Demo</span>
              </Button>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => openWhatsAppWithOrder(payload.phone, payload.message)}
            className="rounded-xl text-[11px] font-bold text-muted-foreground hover:text-foreground gap-1 h-9"
            title="Abrir enlace wa.me estándar por si deseas probarlo en la app de WhatsApp"
          >
            <ExternalLink className="h-3 w-3" />
            <span>Probar enlace wa.me</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
