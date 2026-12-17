import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase';
import { Card, CardContent } from '@/components/ui/card';
import { Users, Phone, MapPin } from 'lucide-react';

export default function ClientManager({ storeId }: { storeId?: string }) {
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadClients() {
      if (!storeId) return;
      try {
        setLoading(true);
        const q = query(collection(db, 'orders'), where('storeId', '==', storeId));
        const snap = await getDocs(q);
        const map = new Map<string, any>();
        snap.forEach((d) => {
          const ord = d.data();
          const phone = ord.customerPhone || 'Sin teléfono';
          if (!map.has(phone)) {
            map.set(phone, {
              name: ord.customerName || 'Cliente',
              phone: phone,
              address: ord.customerAddress || 'No especificada',
              ordersCount: 1,
              totalSpent: ord.total || ord.totalCUP || 0,
            });
          } else {
            const existing = map.get(phone);
            existing.ordersCount += 1;
            existing.totalSpent += (ord.total || ord.totalCUP || 0);
          }
        });
        setClients(Array.from(map.values()));
      } catch (e) {
        console.error(e);
      } finally {
        setLoading(false);
      }
    }
    loadClients();
  }, [storeId]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Directorio de Clientes</h1>
        <p className="text-sm text-muted-foreground mt-1">Historial y datos de contacto de compradores frecuentes.</p>
      </div>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando clientes...</p>
        ) : clients.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <Users className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">Aún no hay clientes registrados</p>
          </div>
        ) : (
          clients.map((c, i) => (
            <Card key={i} className="p-4 border border-border">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="font-bold text-foreground text-sm">{c.name}</h4>
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Phone className="w-3.5 h-3.5 text-emerald-600" /> {c.phone}
                  </p>
                  <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground" /> {c.address}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-xs font-bold text-muted-foreground block">{c.ordersCount} pedidos</span>
                  <span className="text-sm font-black text-emerald-600">${c.totalSpent.toLocaleString()} CUP</span>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
