import React, { useEffect, useState } from 'react';
import { collection, query, where, getDocs, limit, orderBy } from 'firebase/firestore';
import { db } from '../../firebase';
import { Card } from '@/components/ui/card';
import { Shield, Clock } from 'lucide-react';

export default function AuditLogManager({ storeId }: { storeId?: string }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadLogs() {
      try {
        setLoading(true);
        let q = storeId
          ? query(collection(db, 'audit_logs'), where('storeId', '==', storeId), limit(30))
          : query(collection(db, 'audit_logs'), limit(30));
        const snap = await getDocs(q);
        const list: any[] = [];
        snap.forEach((d) => list.push({ id: d.id, ...d.data() }));
        setLogs(list);
      } catch (e) {
        console.warn(e);
      } finally {
        setLoading(false);
      }
    }
    loadLogs();
  }, [storeId]);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Registro de Auditoría y Seguridad</h1>
        <p className="text-sm text-muted-foreground mt-1">Trazabilidad de cambios de precio, ajustes de stock y accesos.</p>
      </div>

      <div className="space-y-3">
        {loading ? (
          <p className="text-sm text-muted-foreground py-8 text-center">Cargando registros...</p>
        ) : logs.length === 0 ? (
          <div className="text-center py-12 bg-muted/20 border border-dashed rounded-2xl">
            <Shield className="w-10 h-10 text-muted-foreground/50 mx-auto mb-2" />
            <p className="text-sm font-semibold text-foreground">No hay registros de auditoría recientes</p>
          </div>
        ) : (
          logs.map((log) => (
            <Card key={log.id} className="p-3 border-border">
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-xs text-foreground">{log.action || 'Operación'}</span>
                  <p className="text-[10px] text-muted-foreground">{log.details || 'Sin detalles adicionales'}</p>
                </div>
                <span className="text-[10px] font-mono text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {log.timestamp ? new Date(log.timestamp).toLocaleDateString() : 'Reciente'}
                </span>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
}
