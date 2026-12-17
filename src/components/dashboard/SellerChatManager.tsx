import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { MessageSquare, Send, User } from 'lucide-react';

interface SellerChatManagerProps {
  storeId: string;
  storeName: string;
}

export default function SellerChatManager({ storeId, storeName }: SellerChatManagerProps) {
  const [messages, setMessages] = useState<any[]>([
    { id: '1', sender: 'Cliente (Carlos)', text: 'Buenas tardes, ¿tienen disponibilidad de entrega hoy?', time: '14:32' },
    { id: '2', sender: storeName, text: 'Hola Carlos, sí, estamos despachando pedidos hasta las 18:00.', time: '14:35', isMine: true },
  ]);
  const [inputText, setInputText] = useState('');

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;
    setMessages((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        sender: storeName,
        text: inputText,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isMine: true,
      },
    ]);
    setInputText('');
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Mensajería y Chat en Vivo</h1>
        <p className="text-sm text-muted-foreground mt-1">Atiende consultas directas de compradores en tu tienda.</p>
      </div>

      <Card className="border-border overflow-hidden flex flex-col h-[480px]">
        <div className="p-3 border-b border-border bg-muted/30 flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-emerald-600" />
          <span className="font-bold text-xs text-foreground">Canal de Ventas en Vivo</span>
        </div>

        <div className="flex-1 p-4 overflow-y-auto space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.isMine ? 'items-end' : 'items-start'}`}
            >
              <span className="text-[10px] text-muted-foreground mb-1">{m.sender} • {m.time}</span>
              <div
                className={`max-w-[75%] px-3.5 py-2 rounded-2xl text-xs font-medium ${
                  m.isMine
                    ? 'bg-emerald-600 text-white rounded-tr-xs'
                    : 'bg-muted text-foreground rounded-tl-xs'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleSend} className="p-3 border-t border-border flex gap-2 bg-card">
          <Input
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Escribe tu mensaje..."
            className="rounded-xl flex-1 text-xs"
          />
          <Button type="submit" size="icon" className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl">
            <Send className="w-4 h-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}
