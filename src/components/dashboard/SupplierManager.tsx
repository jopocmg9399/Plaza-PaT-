import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, addDoc, doc, deleteDoc } from 'firebase/firestore';
import { db, auth } from '../../firebase';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Truck, Plus, Trash2, Phone } from 'lucide-react';
import { toast } from 'sonner';

export default function SupplierManager({ storeId }: { storeId?: string }) {
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [newSupplier, setNewSupplier] = useState({ name: '', phone: '', category: '' });

  const loadSuppliers = async () => {
    if (!storeId) return;
    try {
      setLoading(true);
      const q = query(collection(db, 'suppliers'), where('storeId', '==', storeId));
      const snap = await getDocs(q);
      const list: any[] = [];
      snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
      setSuppliers(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSuppliers();
  }, [storeId]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!storeId || !newSupplier.name) return;
    try {
      await addDoc(collection(db, 'suppliers'), {
        ...newSupplier,
        storeId,
        storeOwnerId: auth.currentUser?.uid || '',
        createdAt: Date.now(),
      });
      toast.success('Proveedor registrado');
      setNewSupplier({ name: '', phone: '', category: '' });
      loadSuppliers();
    } catch (e) {
      toast.error('Error al guardar proveedor');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'suppliers', id));
      toast.success('Proveedor eliminado');
      setSuppliers((prev) => prev.filter((s) => s.id !== id));
    } catch (e) {
      toast.error('Error al eliminar');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Directorio de Proveedores</h1>
        <p className="text-sm text-muted-foreground mt-1">Registra y organiza contactos de abastecimiento y mayoristas.</p>
      </div>

      <Card className="p-4 border-border">
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
          <Input
            required
            placeholder="Nombre del Proveedor / MIPYME"
            value={newSupplier.name}
            onChange={(e) => setNewSupplier({ ...newSupplier, name: e.target.value })}
            className="rounded-xl flex-1"
          />
          <Input
            placeholder="Teléfono / WhatsApp"
            value={newSupplier.phone}
            onChange={(e) => setNewSupplier({ ...newSupplier, phone: e.target.value })}
            className="rounded-xl flex-1"
          />
          <Input
            placeholder="Rubro (ej: Granos, Enlatados)"
            value={newSupplier.category}
            onChange={(e) => setNewSupplier({ ...newSupplier, category: e.target.value })}
            className="rounded-xl flex-1"
          />
          <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl gap-1">
            <Plus className="w-4 h-4" /> Agregar
          </Button>
        </form>
      </Card>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando proveedores...</p>
        ) : suppliers.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <Truck className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">No tienes proveedores registrados</p>
          </div>
        ) : (
          suppliers.map((s) => (
            <Card key={s.id} className="p-4 border border-border">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-bold text-foreground text-sm">{s.name}</h4>
                  <p className="text-xs text-muted-foreground">{s.category || 'General'} • Tel: {s.phone || 'N/A'}</p>
                </div>
                <Button variant="ghost" size="icon" onClick={() => handleDelete(s.id)}>
                  <Trash2 className="w-4 h-4 text-muted-foreground hover:text-destructive" />
                </Button>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
