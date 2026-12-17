import React, { useEffect, useState, useMemo } from 'react';
import { collection, getDocs, doc, setDoc } from 'firebase/firestore';
import { db, getAuthHeaders } from '../../firebase';
import { Store } from '../../types';
import { getAllStoresFromOfflineCache, getLocalUserStores, saveStoreToOfflineCache } from '../../utils/offlineCache';
import { exportStoresAndCommissionsCSV } from '../../utils/csvExporter';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { 
  Percent, Download, Save, RefreshCw, Search, CheckCircle2, 
  Store as StoreIcon, ExternalLink, Sparkles, AlertCircle, 
  MapPin, Phone, Building2, HelpCircle
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';

export default function StoreCommissionManager() {
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trial' | 'inactive'>('all');
  
  // Local state for edited rates: { [storeId]: rateNumber }
  const [ratesState, setRatesState] = useState<Record<string, number>>({});
  // Saving states per store: { [storeId]: boolean }
  const [savingMap, setSavingMap] = useState<Record<string, boolean>>({});
  const [isBulkSaving, setIsBulkSaving] = useState(false);

  const loadStores = async () => {
    try {
      setLoading(true);
      let list: Store[] = [];

      // 1. Fetch from Firestore
      try {
        const snap = await getDocs(collection(db, 'stores'));
        snap.forEach((d) => {
          list.push({ id: d.id, ...(d.data() as any) });
        });
      } catch (err) {
        console.warn('Aviso leyendo tiendas en Firestore:', err);
      }

      // 2. Combine with offline cache and server data to ensure 100% store visibility
      const offlineStores = getAllStoresFromOfflineCache();
      const localUserStores = getLocalUserStores();
      const mergedMap = new Map<string, Store>();

      list.forEach((s) => { if (s?.id) mergedMap.set(s.id, s); });
      offlineStores.forEach((s) => { if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s); });
      localUserStores.forEach((s) => { if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s); });

      // Fetch express server stores as additional fallback
      try {
        const sRes = await fetch('/api/stores');
        if (sRes.ok) {
          const serverList: Store[] = await sRes.json();
          if (Array.isArray(serverList)) {
            serverList.forEach((s) => {
              if (s?.id && !mergedMap.has(s.id)) mergedMap.set(s.id, s);
            });
          }
        }
      } catch {}

      const finalList = Array.from(mergedMap.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setStores(finalList);

      // Initialize rate state from store's current values
      const initialRates: Record<string, number> = {};
      finalList.forEach((s) => {
        initialRates[s.id] = s.commissionRate ?? s.settings?.commissionRate ?? 5;
      });
      setRatesState(initialRates);
    } catch (e) {
      console.error('Error cargando tiendas para comisiones:', e);
      toast.error('Error al cargar la lista de tiendas');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStores();
  }, []);

  const handleRateChange = (storeId: string, val: string) => {
    const num = parseFloat(val);
    setRatesState((prev) => ({
      ...prev,
      [storeId]: isNaN(num) ? 0 : Math.max(0, Math.min(50, num))
    }));
  };

  const handleQuickPreset = (storeId: string, preset: number) => {
    setRatesState((prev) => ({
      ...prev,
      [storeId]: preset
    }));
  };

  // Save single store commission directly to Firestore
  const handleSaveStoreCommission = async (store: Store) => {
    const newRate = ratesState[store.id] ?? 5;
    setSavingMap((prev) => ({ ...prev, [store.id]: true }));

    try {
      // 1. Guardar en Firestore con setDoc merge: true
      await setDoc(
        doc(db, 'stores', store.id),
        {
          commissionRate: newRate,
          'settings.commissionRate': newRate,
          updatedAt: Date.now()
        },
        { merge: true }
      );

      // 2. Actualizar memoria caché offline
      const updatedStore: Store = {
        ...store,
        commissionRate: newRate,
        settings: {
          ...(store.settings || {}),
          commissionRate: newRate
        }
      };
      saveStoreToOfflineCache(store.id, updatedStore);
      if (store.slug) {
        saveStoreToOfflineCache(store.slug, updatedStore);
      }

      // 3. Sincronizar en servidor Express
      try {
        const headers = await getAuthHeaders({ 'Content-Type': 'application/json' });
        await fetch('/api/stores', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            id: store.id,
            commissionRate: newRate,
            settings: { commissionRate: newRate }
          })
        });
      } catch {}

      // Actualizar estado de tiendas
      setStores((prev) =>
        prev.map((s) =>
          s.id === store.id ? { ...s, commissionRate: newRate } : s
        )
      );

      toast.success(`Comisión para "${store.name}" guardada en Firestore al ${newRate}%`, {
        icon: '✅'
      });
    } catch (err: any) {
      console.error('Error al guardar comisión:', err);
      toast.error(`Error al guardar comisión para "${store.name}".`);
    } finally {
      setSavingMap((prev) => ({ ...prev, [store.id]: false }));
    }
  };

  // Bulk save all stores with unsaved changes
  const handleSaveAllModified = async () => {
    const modifiedStores = stores.filter((s) => {
      const original = s.commissionRate ?? s.settings?.commissionRate ?? 5;
      const current = ratesState[s.id] ?? 5;
      return original !== current;
    });

    if (modifiedStores.length === 0) {
      toast.info('No hay cambios pendientes de comisiones para guardar');
      return;
    }

    setIsBulkSaving(true);
    let successCount = 0;

    for (const store of modifiedStores) {
      const newRate = ratesState[store.id] ?? 5;
      try {
        await setDoc(
          doc(db, 'stores', store.id),
          {
            commissionRate: newRate,
            'settings.commissionRate': newRate,
            updatedAt: Date.now()
          },
          { merge: true }
        );

        const updatedStore = {
          ...store,
          commissionRate: newRate,
          settings: { ...(store.settings || {}), commissionRate: newRate }
        };
        saveStoreToOfflineCache(store.id, updatedStore);
        if (store.slug) saveStoreToOfflineCache(store.slug, updatedStore);

        successCount++;
      } catch (e) {
        console.error(`Error guardando ${store.name}:`, e);
      }
    }

    // Refresh state
    setStores((prev) =>
      prev.map((s) => ({
        ...s,
        commissionRate: ratesState[s.id] ?? s.commissionRate ?? 5
      }))
    );

    setIsBulkSaving(false);
    toast.success(`Se guardaron exitosamente ${successCount} tiendas en Firestore.`);
  };

  // Export to CSV
  const handleExportCSV = () => {
    if (stores.length === 0) {
      toast.error('No hay tiendas disponibles para exportar');
      return;
    }
    // Update stores with any unsaved current rates for the export
    const storesWithCurrentRates = stores.map((s) => ({
      ...s,
      commissionRate: ratesState[s.id] ?? s.commissionRate ?? 5
    }));
    exportStoresAndCommissionsCSV(storesWithCurrentRates);
    toast.success('Lista de tiendas y comisiones exportada a CSV exitosamente', {
      icon: '📊'
    });
  };

  // Filtering
  const filteredStores = useMemo(() => {
    return stores.filter((store) => {
      const q = searchTerm.toLowerCase().trim();
      const nameMatches = (store.name || '').toLowerCase().includes(q);
      const slugMatches = (store.slug || '').toLowerCase().includes(q);
      const locationMatches = (store.location?.address || store.location?.municipality || '').toLowerCase().includes(q);
      const matchesSearch = !q || nameMatches || slugMatches || locationMatches;

      if (!matchesSearch) return false;

      if (statusFilter === 'active') return store.active && !store.isTrial;
      if (statusFilter === 'trial') return store.isTrial;
      if (statusFilter === 'inactive') return !store.active;
      return true;
    });
  }, [stores, searchTerm, statusFilter]);

  // Statistics
  const avgRate = useMemo(() => {
    if (stores.length === 0) return 5;
    const sum = stores.reduce((acc, s) => acc + (ratesState[s.id] ?? s.commissionRate ?? 5), 0);
    return (sum / stores.length).toFixed(1);
  }, [stores, ratesState]);

  const modifiedCount = useMemo(() => {
    return stores.filter((s) => {
      const original = s.commissionRate ?? s.settings?.commissionRate ?? 5;
      const current = ratesState[s.id] ?? 5;
      return original !== current;
    }).length;
  }, [stores, ratesState]);

  return (
    <div className="space-y-6 max-w-7xl pb-16 animate-fade-in">
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-2xl bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center font-bold">
              <Percent className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl md:text-2xl font-black tracking-tight text-slate-900 dark:text-white uppercase">
                  Gestión de Comisiones por Tienda
                </h1>
                <Badge variant="outline" className="bg-purple-50 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800 font-bold text-xs uppercase">
                  Persistencia Firestore
                </Badge>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tabla editable de comisiones pactadas por negocio. Los cambios se guardan directamente en Firestore.
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="outline"
            onClick={loadStores}
            disabled={loading}
            className="rounded-2xl h-11 text-xs font-bold gap-2 border-slate-200 dark:border-slate-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Refrescar</span>
          </Button>

          {modifiedCount > 0 && (
            <Button
              onClick={handleSaveAllModified}
              disabled={isBulkSaving}
              className="rounded-2xl h-11 text-xs font-black gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20 animate-pulse"
            >
              <Save className="h-4 w-4" />
              <span>Guardar Todos ({modifiedCount})</span>
            </Button>
          )}

          <Button
            onClick={handleExportCSV}
            className="rounded-2xl h-11 text-xs font-black gap-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-md shadow-purple-600/20"
            title="Exportar todas las tiendas y sus comisiones a archivo CSV para Excel"
          >
            <Download className="h-4 w-4" />
            <span>Exportar a CSV</span>
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Total Tiendas</span>
          <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">{stores.length}</p>
          <span className="text-[10px] text-slate-400">Registradas en plataforma</span>
        </Card>

        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Tasa Promedio</span>
          <p className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">{avgRate}%</p>
          <span className="text-[10px] text-slate-400">Comisión media de la plaza</span>
        </Card>

        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Comisión Estándar (5%)</span>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {stores.filter((s) => (ratesState[s.id] ?? s.commissionRate ?? 5) === 5).length}
          </p>
          <span className="text-[10px] text-slate-400">Negocios con tasa base</span>
        </Card>

        <Card className="rounded-2xl border-slate-200 dark:border-slate-800 p-4">
          <span className="text-[11px] font-bold text-slate-500 uppercase">Modificadas Sin Guardar</span>
          <p className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{modifiedCount}</p>
          <span className="text-[10px] text-slate-400">Listas para sincronizar</span>
        </Card>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shadow-sm">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar tienda por nombre, slug o municipio..."
            className="pl-10 rounded-xl h-10 text-xs bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          <Button
            variant={statusFilter === 'all' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatusFilter('all')}
            className="rounded-xl text-xs font-bold h-9"
          >
            Todas ({stores.length})
          </Button>
          <Button
            variant={statusFilter === 'active' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatusFilter('active')}
            className="rounded-xl text-xs font-bold h-9"
          >
            Activas ({stores.filter(s => s.active && !s.isTrial).length})
          </Button>
          <Button
            variant={statusFilter === 'trial' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setStatusFilter('trial')}
            className="rounded-xl text-xs font-bold h-9"
          >
            Prueba ({stores.filter(s => s.isTrial).length})
          </Button>
        </div>
      </div>

      {/* Main Stores & Commission Table */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 text-[11px] font-black uppercase text-slate-500 dark:text-slate-400">
                <th className="py-3.5 px-4">Tienda</th>
                <th className="py-3.5 px-4">Ubicación / Contacto</th>
                <th className="py-3.5 px-4 text-center">Estado</th>
                <th className="py-3.5 px-4 min-w-[260px]">Porcentaje Comisión (%)</th>
                <th className="py-3.5 px-4 min-w-[170px]">Desglose ($1,000 CUP)</th>
                <th className="py-3.5 px-4 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredStores.map((store) => {
                const currentRate = ratesState[store.id] ?? store.commissionRate ?? 5;
                const originalRate = store.commissionRate ?? store.settings?.commissionRate ?? 5;
                const isModified = currentRate !== originalRate;
                const isSavingThis = Boolean(savingMap[store.id]);

                const sampleGross = 1000;
                const sampleFee = Math.round((sampleGross * currentRate) / 100);
                const sampleNet = sampleGross - sampleFee;

                return (
                  <tr 
                    key={store.id} 
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                      isModified ? 'bg-purple-50/30 dark:bg-purple-950/10' : ''
                    }`}
                  >
                    {/* Store Column */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center font-bold shrink-0 border border-amber-500/20 overflow-hidden">
                          {store.logo || store.settings?.logo ? (
                            <img 
                              src={store.logo || store.settings?.logo} 
                              alt={store.name} 
                              className="h-full w-full object-cover" 
                            />
                          ) : (
                            <StoreIcon className="h-5 w-5" />
                          )}
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-black text-slate-900 dark:text-white text-sm">
                              {store.name}
                            </span>
                            {isModified && (
                              <Badge className="bg-amber-500 text-slate-950 text-[9px] font-black uppercase py-0 px-1.5">
                                Modificado
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                            <span className="font-mono">ID: {store.id}</span>
                            <span>•</span>
                            <Link
                              to={`/store/${store.slug || store.id}`}
                              className="text-purple-600 dark:text-purple-400 hover:underline flex items-center gap-0.5 font-bold"
                            >
                              <span>/{store.slug || store.id}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </Link>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Location & Contact */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[160px]">
                            {store.location?.municipality || store.location?.address || 'La Habana, Cuba'}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                          <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{store.ownerPhone || store.settings?.phone || 'Sin teléfono'}</span>
                        </div>
                      </div>
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center">
                      {store.isTrial ? (
                        <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 text-[10px] font-bold">
                          Prueba 14d
                        </Badge>
                      ) : store.active ? (
                        <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 text-[10px] font-bold">
                          Activa
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="bg-slate-100 text-slate-500 border-slate-200 text-[10px] font-bold">
                          Inactiva
                        </Badge>
                      )}
                    </td>

                    {/* Editable Commission Input */}
                    <td className="py-3.5 px-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <div className="relative w-28">
                            <Input
                              type="number"
                              min={0}
                              max={50}
                              step={0.5}
                              value={currentRate}
                              onChange={(e) => handleRateChange(store.id, e.target.value)}
                              className={`rounded-xl h-9 font-black text-sm pr-7 transition-all ${
                                isModified
                                  ? 'border-purple-500 bg-purple-50/50 dark:bg-purple-950/30 text-purple-900 dark:text-purple-200 ring-2 ring-purple-500/20'
                                  : 'border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white'
                              }`}
                            />
                            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-purple-600 dark:text-purple-400 pointer-events-none">
                              %
                            </span>
                          </div>

                          {/* Quick presets */}
                          <div className="flex items-center gap-1">
                            {[5, 8, 10, 15].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => handleQuickPreset(store.id, preset)}
                                className={`px-1.5 py-1 rounded-lg text-[10px] font-bold transition-colors ${
                                  currentRate === preset
                                    ? 'bg-purple-600 text-white shadow-sm'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-purple-100 dark:hover:bg-purple-950/60'
                                }`}
                              >
                                {preset}%
                              </button>
                            ))}
                          </div>
                        </div>

                        {isModified ? (
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 font-bold block">
                            Tasa previa: {originalRate}% (Pendiente de guardar)
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 block">
                            Guardado en Firestore
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Breakdown Simulation */}
                    <td className="py-3.5 px-4">
                      <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-100 dark:border-slate-800/80 space-y-0.5">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-500">Neto Tienda:</span>
                          <span className="font-black text-emerald-600 dark:text-emerald-400">
                            ${sampleNet.toLocaleString()} CUP
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-slate-500">PaTí ({currentRate}%):</span>
                          <span className="font-black text-purple-600 dark:text-purple-400">
                            ${sampleFee.toLocaleString()} CUP
                          </span>
                        </div>
                      </div>
                    </td>

                    {/* Action Button */}
                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Button
                          onClick={() => handleSaveStoreCommission(store)}
                          disabled={isSavingThis || !isModified}
                          size="sm"
                          className={`rounded-xl h-8 px-3 text-xs font-bold transition-all ${
                            isModified
                              ? 'bg-purple-600 hover:bg-purple-700 text-white shadow-md shadow-purple-600/20'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed hover:bg-slate-100'
                          }`}
                        >
                          {isSavingThis ? (
                            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <>
                              <Save className="h-3.5 w-3.5 mr-1" />
                              <span>{isModified ? 'Guardar' : 'Al día'}</span>
                            </>
                          )}
                        </Button>

                        <Link 
                          to={`/store/${store.slug || store.id}`} 
                          className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center justify-center"
                          title="Abrir catálogo público de la tienda"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredStores.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <StoreIcon className="h-10 w-10 mx-auto text-slate-300 dark:text-slate-700 mb-2" />
                    <p className="font-bold text-sm">No se encontraron tiendas que coincidan con la búsqueda.</p>
                    <p className="text-xs mt-1">Prueba con otro término o limpia los filtros.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer info note */}
        <div className="p-4 bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            Mostrando <strong>{filteredStores.length}</strong> de {stores.length} tiendas registradas.
          </span>
          <span className="text-[11px] text-slate-400">
            * Cada cambio guardado actualiza el documento en Firestore y se aplica automáticamente a las nuevas compras.
          </span>
        </div>
      </div>
    </div>
  );
}
