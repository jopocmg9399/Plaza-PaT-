import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, addDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Users, Plus, Share2, Copy } from 'lucide-react';
import { toast } from 'sonner';

export default function AffiliateManager({ storeId }: { storeId?: string }) {
  const [affiliates, setAffiliates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  const loadAffiliates = async () => {
    if (!storeId) return;
    try {
      setLoading(true);
      const q = query(collection(db, 'affiliates'), where('storeId', '==', storeId));
      const snap = await getDocs(q);
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      setAffiliates(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAffiliates();
  }, [storeId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !name) return;
    try {
      const code = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) + Math.floor(Math.random() * 100);
      await addDoc(collection(db, 'affiliates'), {
        storeId,
        storeOwnerId: auth.currentUser?.uid || '',
        name,
        phone,
        code,
        commissionRate: 5,
        totalSales: 0,
        createdAt: Date.now(),
      });
      toast.success('Afiliado registrado');
      setName('');
      setPhone('');
      loadAffiliates();
    } catch (e) {
      toast.error('Error al registrar afiliado');
    }
  };

  const copyLink = (code: string) => {
    const url = `${window.location.origin}/store/${storeId}?ref=${code}`;
    navigator.clipboard.writeText(url);
    toast.success('Enlace copiado al portapapeles');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Red de Afiliados y Promotores</h1>
        <p className="text-sm text-muted-foreground mt-1">Gana más ventas recompensando a promotores con comisiones por enlace.</p>
      </div>

      <Card className="p-4 border-border">
        <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-3">
          <Input
            required
            placeholder="Nombre del Afiliado"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="rounded-xl flex-1"
          />
          <Input
            placeholder="Teléfono / WhatsApp"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="rounded-xl flex-1"
          />
          <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl gap-1">
            <Plus className="w-4 h-4" /> Crear Afiliado
          </Button>
        </form>
      </Card>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando afiliados...</p>
        ) : affiliates.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <Users className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">No tienes afiliados registrados</p>
          </div>
        ) : (
          affiliates.map((af) => (
            <Card key={af.id} className="p-4 border border-border">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-foreground text-sm">{af.name}</h4>
                  <p className="text-xs text-muted-foreground">Código: <span className="font-mono font-bold text-foreground">{af.code}</span> • Comisión: {af.commissionRate}%</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => copyLink(af.code)} className="gap-1 text-xs">
                  <Copy className="w-3.5 h-3.5" /> Copiar Link
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
