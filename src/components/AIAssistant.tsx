import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { MessageCircle, X, Send, Bot, User, Sparkles, Loader2, RotateCcw, CheckCheck, HelpCircle, ShoppingCart } from "lucide-react";
import { getAssistantResponse } from '../services/aiAssistantService';
import { Product } from '../types';
import { useCart } from '../hooks/useCart';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '../lib/utils';
import FormattedChatText from './FormattedChatText';

interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  time: string;
}

interface AIAssistantProps {
  products: Product[];
  storeInfo?: any;
  isAdmin?: boolean;
  position?: 'bottom-center' | 'bottom-right';
  docked?: boolean;
}

const CUSTOMER_QUICK_PROMPTS = [
  "Ármame un combo para comida de domingo para 4 personas",
  "Sugiéreme un paquete de aseo y despensa del mes",
  "¿Qué opciones de ahorro hay por comprar en empaques?",
  "¿Cuáles son los productos más populares?",
  "¿Qué formas de pago están aceptando?"
];

const ADMIN_QUICK_PROMPTS = [
  "¿Cómo configurar el margen protegido de ganancias?",
  "¿Cómo calcular escalas de mayoreo sin pérdidas?",
  "¿Cómo realizar el arqueo y cierre de caja diario?",
  "¿Cómo optimizar precios y rotación de stock?",
  "¿Dónde está el carrito y cómo se visualiza para el cliente?"
];

export default function AIAssistant({ 
  products, 
  storeInfo, 
  isAdmin = false,
  position = 'bottom-center',
  docked = false
}: AIAssistantProps) {
  const { addToCart } = useCart();
  const [isOpen, setIsOpen] = useState(false);
  const quickPrompts = isAdmin ? ADMIN_QUICK_PROMPTS : CUSTOMER_QUICK_PROMPTS;
  
  const welcomeText = isAdmin
    ? '¡Hola, Administrador! Soy PaTí, su asistente de gestión de tienda. Le asisto con gusto en configuración de catálogo, protección de margen de ganancias, escalas de mayoreo, cierre de caja y control financiero. ¿En qué le puedo colaborar?'
    : '¡Hola! Soy PaTí, su asistente virtual oficial de la tienda. Con gusto le oriento en productos, precios, opciones de compra por cantidad, el Carrito PaTí (botón flotante arriba a la derecha, debajo del menú), pagos o envíos. ¿En qué le puedo servir hoy?';

  const [messages, setMessages] = useState<Message[]>([
    { 
      id: 'welcome',
      role: 'model', 
      text: welcomeText,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const scrollAreaRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]');
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight;
      }
    }
  }, [messages, isOpen, isLoading]);

  const sendMessageText = async (textToSend: string) => {
    if (!textToSend.trim() || isLoading) return;

    const userMessage = textToSend.trim();
    const currentTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    setInput('');
    setMessages(prev => [
      ...prev, 
      { id: 'user-' + Date.now(), role: 'user', text: userMessage, time: currentTime }
    ]);
    setIsLoading(true);

    // Prepare history for Gemini: strictly ensure alternating turns starting with user turn
    const rawHistory = messages
      .filter(msg => msg.id !== 'welcome' && !msg.id.startsWith('welcome-') && !msg.id.startsWith('model-err-'))
      .map(msg => ({
        role: msg.role,
        parts: [{ text: msg.text }]
      }));
    const firstUserIdx = rawHistory.findIndex(m => m.role === 'user');
    const chatHistory = firstUserIdx >= 0 ? rawHistory.slice(firstUserIdx) : [];

    try {
      const response = await getAssistantResponse(userMessage, products, chatHistory, storeInfo, isAdmin);
      setMessages(prev => [
        ...prev, 
        { 
          id: 'model-' + Date.now(), 
          role: 'model', 
          text: response, 
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) 
        }
      ]);
    } catch (err) {
      setMessages(prev => [
        ...prev, 
        { 
          id: 'model-err-' + Date.now(), 
          role: 'model', 
          text: 'Lo siento, tuve un inconveniente al consultar la información. Por favor vuelve a preguntar o contacta directamente a la tienda.', 
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) 
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    sendMessageText(input);
  };

  const handleResetChat = () => {
    setMessages([
      { 
        id: 'welcome-' + Date.now(),
        role: 'model', 
        text: '¡Conversación reiniciada! Soy PaTí. ¿En qué puedo ayudarte hoy?',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      }
    ]);
    setInput('');
  };

  const isCenter = position === 'bottom-center';

  return (
    <div 
      className={cn(
        docked
          ? "relative flex items-center justify-center pointer-events-auto shrink-0"
          : cn(
              "fixed z-[85] flex flex-col pointer-events-none",
              isCenter 
                ? "bottom-5 sm:bottom-7 left-1/2 -translate-x-1/2 items-center max-w-[calc(100vw-1rem)]" 
                : "bottom-4 right-4 sm:bottom-6 sm:right-6 items-end max-w-[calc(100vw-1.5rem)]"
            )
      )}
    >
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {isOpen && (
            <>
              {/* Backdrop para cerrar al tocar fuera: comienza estrictamente debajo de la barra superior (top-16 sm:top-20) para que el header z-50 nunca se tape */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setIsOpen(false)}
                className="fixed inset-x-0 bottom-0 top-16 sm:top-20 bg-slate-950/70 backdrop-blur-xs z-40 pointer-events-auto"
                aria-label="Cerrar asistente"
              />

              {/* Modal Window: Anclado estrictamente debajo de la barra superior y contenido dentro de los límites del viewport */}
              <div className="fixed inset-x-0 bottom-0 top-16 sm:top-20 z-45 flex items-end justify-center sm:justify-end p-2 sm:p-4 pointer-events-none">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 16 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: 16 }}
                  transition={{ duration: 0.18 }}
                  className="w-full sm:w-[420px] max-w-[calc(100vw-1rem)] pointer-events-auto flex flex-col h-[min(540px,calc(100dvh-5.5rem))]"
                >
                  <Card className="shadow-2xl border border-slate-300 dark:border-slate-800 rounded-2xl sm:rounded-3xl overflow-hidden bg-background text-foreground flex flex-col h-full w-full min-h-0">
                    
                    {/* Header Limpio, Compacto y sin Exceso de Información */}
                    <CardHeader className="bg-slate-950 text-white px-4 py-3 border-b border-border/40 flex flex-row items-center justify-between space-y-0 shrink-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-amber-500 text-slate-950 flex items-center justify-center font-black shadow-sm shrink-0">
                          <Bot className="h-4 w-4 stroke-[2.5]" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <CardTitle className="text-sm font-black tracking-tight text-white truncate">
                              Asistente PaTí
                            </CardTitle>
                            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="En línea" />
                          </div>
                          <p className="text-[10px] text-slate-400 truncate">
                            Asesoría en productos, precios y pedidos
                          </p>
                        </div>
                      </div>

                      {/* Única Opción de Salida + Reiniciar Conversación */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button 
                          id="btn-assistant-restart"
                          type="button" 
                          onClick={handleResetChat}
                          title="Reiniciar chat"
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
                          aria-label="Reiniciar conversación"
                        >
                          <RotateCcw className="h-4 w-4" />
                        </button>

                        <button 
                          id="btn-assistant-exit"
                          type="button" 
                          onClick={() => setIsOpen(false)}
                          className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
                          title="Cerrar ventana del asistente"
                          aria-label="Cerrar ventana del asistente"
                        >
                          <X className="h-5 w-5 stroke-[2.5]" />
                        </button>
                      </div>
                    </CardHeader>

                    {/* Área de Mensajes */}
                    <CardContent className="p-0 flex-1 overflow-hidden bg-slate-50 dark:bg-slate-950/70">
                      <ScrollArea className="h-full p-3 sm:p-4" ref={scrollAreaRef}>
                        <div className="space-y-3 pb-2">
                          {messages.map((msg) => {
                            const isUser = msg.role === 'user';
                            const bundleMatch = !isUser ? msg.text.match(/\[ADD_BUNDLE:([^\]]+)\]/i) : null;
                            const cleanText = bundleMatch ? msg.text.replace(bundleMatch[0], '').trim() : msg.text;
                            const parsedBundleItems = bundleMatch
                              ? bundleMatch[1]
                                  .split(',')
                                  .map((pair) => {
                                    const [prodId, qtyStr] = pair.split(':').map((s) => s.trim());
                                    const foundProd = products.find((p) => p.id === prodId);
                                    const qty = Math.max(1, parseInt(qtyStr || '1', 10) || 1);
                                    return foundProd ? { product: foundProd, qty } : null;
                                  })
                                  .filter(Boolean) as { product: Product; qty: number }[]
                              : [];

                            return (
                              <div 
                                key={msg.id} 
                                className={cn("flex flex-col", isUser ? "items-end" : "items-start")}
                              >
                                <div
                                  className={cn(
                                    "max-w-[88%] sm:max-w-[85%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed shadow-xs transition-all",
                                    isUser
                                      ? "bg-amber-500 text-slate-950 font-medium rounded-tr-xs whitespace-pre-wrap break-words"
                                      : "bg-card text-card-foreground border border-border/80 rounded-tl-xs break-words"
                                  )}
                                >
                                  {isUser ? (
                                    <div>{cleanText}</div>
                                  ) : (
                                    <FormattedChatText text={cleanText} />
                                  )}
                                  {parsedBundleItems.length > 0 && (
                                    <div className="mt-3 pt-2.5 border-t border-border/70">
                                      <Button
                                        type="button"
                                        size="sm"
                                        onClick={() => {
                                          parsedBundleItems.forEach(({ product, qty }) => {
                                            addToCart(product, undefined, qty);
                                          });
                                          toast.success(`¡${parsedBundleItems.length} productos sugeridos añadidos al carrito!`);
                                        }}
                                        className="w-full rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs h-9 gap-1.5 shadow-sm"
                                      >
                                        <ShoppingCart className="h-3.5 w-3.5" />
                                        <span>Añadir selección al carrito ({parsedBundleItems.reduce((a, b) => a + b.qty, 0)} u.)</span>
                                      </Button>
                                    </div>
                                  )}
                                  <div className={cn(
                                    "text-[9px] mt-1 text-right font-medium opacity-70",
                                    isUser ? "text-slate-950/80" : "text-muted-foreground"
                                  )}>
                                    {msg.time}
                                  </div>
                                </div>
                              </div>
                            );
                          })}

                          {/* Estado de Carga / Consultando */}
                          {isLoading && (
                            <div className="flex justify-start">
                              <div className="rounded-2xl rounded-tl-xs px-3.5 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-300 text-xs flex items-center gap-2">
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600 dark:text-amber-400" />
                                <span className="font-semibold">Consultando catálogo y opciones...</span>
                              </div>
                            </div>
                          )}
                        </div>
                      </ScrollArea>
                    </CardContent>

                    {/* Preguntas Sugeridas */}
                    <div className="px-3 py-1.5 bg-muted/40 border-t border-border/60 overflow-x-auto no-scrollbar flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground shrink-0 flex items-center gap-1">
                        <HelpCircle className="h-3 w-3" /> Sugerencias:
                      </span>
                      {quickPrompts.map((prompt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => sendMessageText(prompt)}
                          disabled={isLoading}
                          className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-background border border-border hover:border-amber-500 text-foreground font-medium text-[11px] shadow-2xs active:scale-95 transition-all shrink-0 cursor-pointer"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>

                    {/* Footer con Entrada de Mensaje */}
                    <CardFooter className="p-2.5 sm:p-3 bg-card border-t border-border flex flex-col gap-1.5 shrink-0">
                      <form 
                        onSubmit={handleSend}
                        className="flex w-full items-center gap-2"
                      >
                        <Input 
                          id="input-assistant-message"
                          placeholder="Escribe tu consulta aquí..." 
                          className="rounded-xl border border-input bg-background text-foreground text-xs sm:text-sm h-10 px-3.5 focus-visible:ring-1 focus-visible:ring-amber-500 shadow-2xs placeholder:text-muted-foreground"
                          value={input}
                          onChange={(e) => setInput(e.target.value)}
                          disabled={isLoading}
                          autoComplete="off"
                        />
                        <Button 
                          id="btn-assistant-send"
                          type="submit" 
                          size="sm"
                          className="rounded-xl h-10 px-3.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shrink-0 shadow-xs active:scale-95 transition-all gap-1 cursor-pointer"
                          disabled={isLoading || !input.trim()}
                        >
                          <span className="hidden sm:inline">Enviar</span>
                          <Send className="h-3.5 w-3.5" />
                        </Button>
                      </form>
                    </CardFooter>
                  </Card>
                </motion.div>
              </div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Botón Flotante para Abrir el Asistente con Máxima Claridad y Presencia */}
      <motion.div className={cn("relative flex items-center pointer-events-auto shrink-0", isCenter ? "justify-center" : "justify-end")}>
        <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.95 }}>
          <Button 
            id="btn-open-assistant"
            onClick={() => setIsOpen(!isOpen)}
            className="h-10 sm:h-12 px-2.5 sm:px-4 rounded-full shadow-2xl shadow-amber-950/30 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs tracking-wide flex items-center gap-1.5 sm:gap-2 border-2 border-slate-950/25 active:scale-95 transition-all cursor-pointer"
            title={isOpen ? "Cerrar asistente" : "Abrir Asistente Virtual PaTí"}
            aria-label="Abrir Asistente Virtual PaTí"
          >
            {isOpen ? (
              <>
                <X className="h-4 w-4 stroke-[3]" />
                <span className="font-black text-xs">Cerrar</span>
              </>
            ) : (
              <>
                <div className="w-6 h-6 rounded-full bg-slate-950 text-amber-400 flex items-center justify-center shrink-0">
                  <Bot className="h-3.5 w-3.5 sm:h-4 sm:w-4 stroke-[2.5]" />
                </div>
                <span className="font-black text-xs tracking-tight">
                  <span className="inline">Asistente</span>
                  <span className="hidden sm:inline"> PaTí</span>
                </span>
                <span className="bg-slate-950 text-amber-400 text-[9px] px-1.5 py-0.5 rounded-full font-black">
                  IA
                </span>
              </>
            )}
          </Button>
        </motion.div>
      </motion.div>
    </div>
  );
}

