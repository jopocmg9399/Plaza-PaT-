import React, { useState } from 'react';
import { Phone, MessageCircle, X } from 'lucide-react';
import { Store } from '../types';
import {
  isDemoWhatsAppNumberOrStore,
  openWhatsAppOrDemoSimulator,
} from '../utils/whatsappOrder';

interface FloatingQuickContactProps {
  store: Store | null;
  docked?: boolean;
  className?: string;
}

export default function FloatingQuickContact({ store, docked = false, className = '' }: FloatingQuickContactProps) {
  const [isOpen, setIsOpen] = useState(false);

  if (!store) return null;

  const phone = store.settings?.whatsappNumber || store.settings?.phone || store.ownerPhone;
  const cleanPhone = phone ? phone.replace(/[^0-9]/g, '') : null;
  const inquiryMessage = `Hola ${store.name}, tengo una consulta sobre sus productos en PaTí.`;
  const normalizedPhone = cleanPhone
    ? (cleanPhone.startsWith('53') || cleanPhone.length > 10 ? cleanPhone : `53${cleanPhone}`)
    : null;
  const whatsappUrl = normalizedPhone
    ? `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(inquiryMessage)}`
    : null;
  const isDemo = isDemoWhatsAppNumberOrStore(normalizedPhone, store);

  if (!phone) return null;

  const handleWhatsAppClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (isDemo && normalizedPhone) {
      e.preventDefault();
      setIsOpen(false);
      openWhatsAppOrDemoSimulator({
        phone: normalizedPhone,
        message: inquiryMessage,
        store,
        storeName: store.settings?.name || store.name,
        kind: 'inquiry',
      });
    }
  };

  return (
    <div 
      className={
        docked
          ? `relative flex flex-col items-start gap-2 pointer-events-auto shrink-0 ${className}`
          : `fixed bottom-5 left-4 sm:bottom-7 sm:left-7 z-50 flex flex-col items-start gap-2 ${className}`
      }
    >
      {isOpen && (
        <div className="absolute bottom-full mb-3 left-0 z-50 bg-card text-card-foreground border-2 border-border rounded-2xl p-3.5 shadow-2xl space-y-2.5 w-60 sm:w-64 max-w-[calc(100vw-1.5rem)] animate-in slide-in-from-bottom-3 duration-200 pointer-events-auto">
          <div className="flex items-center justify-between border-b border-border pb-2">
            <div className="min-w-0 pr-2">
              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 block">
                {isDemo ? 'Contacto Demo' : 'Contacto Directo'}
              </span>
              <span className="text-xs font-bold text-foreground truncate block">{store.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-muted transition-colors cursor-pointer"
              title="Cerrar opciones de contacto"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-col gap-2">
            {whatsappUrl && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noreferrer"
                onClick={handleWhatsAppClick}
                className="flex items-center gap-2.5 p-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition-all shadow-md active:scale-95"
              >
                <div className="w-6 h-6 rounded-full bg-white text-emerald-600 flex items-center justify-center shrink-0">
                  <MessageCircle className="w-3.5 h-3.5 fill-current" />
                </div>
                <span>{isDemo ? 'Probar WhatsApp Demo' : 'Escribir por WhatsApp'}</span>
              </a>
            )}

            <a
              href={`tel:${phone}`}
              className="flex items-center gap-2.5 p-2.5 rounded-xl bg-muted hover:bg-muted/80 text-foreground text-xs font-bold transition-all border border-border"
            >
              <Phone className="w-4 h-4 text-primary shrink-0" />
              <span className="truncate">Llamar ({phone})</span>
            </a>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-1.5 sm:gap-2 h-10 sm:h-12 px-2.5 sm:px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider shadow-xl shadow-emerald-900/25 border-2 border-white/20 active:scale-95 transition-all cursor-pointer pointer-events-auto"
        title="Contactar a la tienda por WhatsApp o llamada"
        aria-label="Abrir contacto WhatsApp con la tienda"
      >
        <div className="w-6 h-6 rounded-full bg-white text-emerald-600 flex items-center justify-center shrink-0">
          <MessageCircle className="w-3.5 h-3.5 fill-current" />
        </div>
        <span className="font-black text-xs tracking-tight">
          {isOpen ? (
            'Cerrar'
          ) : (
            <>
              <span className="inline">WhatsApp</span>
              <span className="hidden md:inline"> Tienda</span>
            </>
          )}
        </span>
      </button>
    </div>
  );
}
