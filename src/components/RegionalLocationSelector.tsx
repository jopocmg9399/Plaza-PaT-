import React, { useMemo, useState } from 'react';
import { 
  MapPin, 
  Navigation, 
  Compass, 
  Loader2,
  X
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn, normalizeSearchText } from '../lib/utils';
import { Store } from '../types';
import { isStoreDeleted } from '../utils/offlineCache';
import {
  GeographicZone,
  CUBAN_ZONES,
  calculateDistanceKm,
  detectZoneFromCoords,
  getMunicipalitiesForProvince,
  findProvinceForMunicipality
} from '../utils/geoSearch';
import { toast } from 'sonner';

export type { GeographicZone };
export { CUBAN_ZONES, calculateDistanceKm, detectZoneFromCoords };

interface RegionalLocationSelectorProps {
  stores: Store[];
  selectedProvince: string;
  onSelectProvince: (province: string) => void;
  selectedMunicipality?: string;
  onSelectMunicipality?: (municipality: string) => void;
  selectedZone: GeographicZone;
  onSelectZone: (zone: GeographicZone) => void;
  userGpsCoords: { lat: number; lng: number } | null;
  onGpsDetected: (coords: { lat: number; lng: number }, detectedZone?: GeographicZone) => void;
  isNearMeActive: boolean;
  onToggleNearMe: (active: boolean) => void;
}

export default function RegionalLocationSelector({
  stores,
  selectedProvince,
  onSelectProvince,
  selectedMunicipality = 'Todos',
  onSelectMunicipality,
  selectedZone,
  onSelectZone,
  userGpsCoords,
  onGpsDetected,
  isNearMeActive,
  onToggleNearMe
}: RegionalLocationSelectorProps) {
  const [isLocating, setIsLocating] = useState(false);

  const activeStores = useMemo(
    () =>
      stores.filter(
        (s) =>
          s &&
          !isStoreDeleted(s) &&
          s.active !== false &&
          s.status !== 'suspended' &&
          s.status !== 'disabled'
      ),
    [stores]
  );

  // Determine available provinces from active stores
  const storeProvinces = useMemo(
    () =>
      Array.from(
        new Set(activeStores.map((s) => s.location?.province?.trim()).filter(Boolean) as string[])
      ),
    [activeStores]
  );

  // Municipalities for selected province (official + custom), OR active-store municipalities when 'Todas'
  const provinceMunicipalities = useMemo(() => {
    return getMunicipalitiesForProvince(selectedProvince, activeStores);
  }, [selectedProvince, activeStores]);

  const currentZoneData = selectedZone !== 'all' && selectedZone !== 'nearby' ? CUBAN_ZONES[selectedZone] : null;

  const handleRequestGeolocation = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      toast.error('La geolocalización no es compatible con este navegador.');
      return;
    }

    setIsLocating(true);
    toast.info('Detectando tu ubicación geográfica...', { duration: 2500 });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };

        const detectedZone = detectZoneFromCoords(coords.lat, coords.lng);
        onGpsDetected(coords, detectedZone);
        onToggleNearMe(true);
        onSelectZone('nearby');

        toast.success(
          `Ubicación GPS detectada. Ordenando mercados más cercanos (${CUBAN_ZONES[detectedZone]?.name || 'tu zona'}).`,
          { icon: '📍' }
        );
      },
      (error) => {
        setIsLocating(false);
        let msg = 'No se pudo obtener la ubicación.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'Permiso de ubicación denegado en el navegador. Puedes elegir tu provincia o municipio manualmente.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'Tiempo de espera agotado al consultar GPS.';
        }
        toast.error(msg);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000
      }
    );
  };

  const hasGeoFilter =
    selectedProvince !== 'Todas' ||
    (selectedMunicipality && selectedMunicipality !== 'Todos') ||
    selectedZone !== 'all' ||
    isNearMeActive;

  return (
    <div id="regional-filter" className="w-full bg-card border border-border/80 rounded-3xl p-4 sm:p-5 shadow-xs transition-all space-y-4">
      {/* Top Header & Geolocation CTA */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-2xl bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
            <Compass className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black uppercase tracking-wider text-foreground">
                Zona Geográfica, Provincia y Municipio
              </h3>
              {userGpsCoords && (
                <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  · GPS Activo
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Filtra mercados y productos por cercanía GPS, provincia o municipio de Cuba.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
          {hasGeoFilter && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onSelectZone('all');
                onToggleNearMe(false);
                onSelectProvince('Todas');
                if (onSelectMunicipality) onSelectMunicipality('Todos');
              }}
              className="h-10 px-3 rounded-2xl text-xs font-bold text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5 mr-1" />
              Limpiar zona
            </Button>
          )}

          <Button
            id="tour-gps-near-me-btn"
            type="button"
            onClick={handleRequestGeolocation}
            disabled={isLocating}
            variant={isNearMeActive ? 'default' : 'outline'}
            size="sm"
            className={cn(
              'h-10 px-3.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all gap-2 shadow-xs shrink-0 flex-1 sm:flex-initial whitespace-nowrap',
              isNearMeActive
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/20'
                : 'border-primary/30 text-primary hover:bg-primary/10'
            )}
          >
            {isLocating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Detectando GPS...</span>
              </>
            ) : (
              <>
                <Navigation className={cn('h-4 w-4', isNearMeActive && 'fill-current')} />
                <span>{isNearMeActive ? 'Cerca de Mí (Activo)' : 'Usar mi ubicación GPS'}</span>
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Main Geographic Zone Selector Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 pretty-scrollbar-x">
        <button
          type="button"
          onClick={() => {
            onSelectZone('all');
            onToggleNearMe(false);
            onSelectProvince('Todas');
            if (onSelectMunicipality) onSelectMunicipality('Todos');
          }}
          className={cn(
            'px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all shrink-0 whitespace-nowrap border cursor-pointer',
            selectedZone === 'all' && selectedProvince === 'Todas' && selectedMunicipality === 'Todos' && !isNearMeActive
              ? 'bg-primary text-primary-foreground border-primary shadow-sm'
              : 'bg-background text-muted-foreground hover:text-foreground border-border hover:bg-accent/40'
          )}
        >
          Toda Cuba
        </button>

        {userGpsCoords && (
          <button
            type="button"
            onClick={() => {
              onSelectZone('nearby');
              onToggleNearMe(true);
            }}
            className={cn(
              'px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all shrink-0 whitespace-nowrap border flex items-center gap-1.5 cursor-pointer',
              isNearMeActive
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-background text-emerald-600 dark:text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/10'
            )}
          >
            <Navigation className="h-3.5 w-3.5 fill-current" />
            <span>Cerca de Mí</span>
          </button>
        )}

        {(['occidente', 'centro', 'oriente'] as const).map((zoneKey) => {
          const zone = CUBAN_ZONES[zoneKey];
          const isSelected = selectedZone === zoneKey && !isNearMeActive;

          return (
            <button
              key={zoneKey}
              type="button"
              onClick={() => {
                onSelectZone(zoneKey);
                onToggleNearMe(false);
                if (
                  selectedProvince !== 'Todas' &&
                  !zone.provinces.some((p) => normalizeSearchText(p) === normalizeSearchText(selectedProvince))
                ) {
                  onSelectProvince('Todas');
                  if (onSelectMunicipality) onSelectMunicipality('Todos');
                }
              }}
              className={cn(
                'px-4 py-2 rounded-2xl text-xs font-black uppercase tracking-wider transition-all shrink-0 whitespace-nowrap border flex items-center gap-1.5 cursor-pointer',
                isSelected
                  ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                  : 'bg-background text-muted-foreground hover:text-foreground border-border hover:bg-accent/40'
              )}
            >
              <span>{zone.name}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-provinces bar based on active zone */}
      <div className="pt-2 border-t border-border/50 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1">
            <MapPin className="h-3 w-3 shrink-0" /> Provincias:
          </span>
          <span className="text-[10px] font-medium text-muted-foreground sm:hidden">Desliza →</span>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-1">
          <button
            type="button"
            onClick={() => {
              onSelectProvince('Todas');
              if (onSelectMunicipality) onSelectMunicipality('Todos');
            }}
            className={cn(
              'px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border whitespace-nowrap shrink-0 cursor-pointer',
              selectedProvince === 'Todas'
                ? 'bg-secondary text-foreground font-black border-border shadow-2xs'
                : 'text-muted-foreground hover:text-foreground border-transparent hover:bg-muted'
            )}
          >
            Todas
          </button>

          {(currentZoneData ? currentZoneData.provinces : storeProvinces).map((prov) => {
            const isSelected = normalizeSearchText(selectedProvince) === normalizeSearchText(prov);
            const storeCount = activeStores.filter(
              (s) => normalizeSearchText(s.location?.province || '') === normalizeSearchText(prov)
            ).length;

            return (
              <button
                key={prov}
                type="button"
                onClick={() => {
                  onSelectProvince(prov);
                  if (onSelectMunicipality) onSelectMunicipality('Todos');
                  onToggleNearMe(false);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer',
                  isSelected
                    ? 'bg-primary/15 text-primary border-primary/40 font-black shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground border-border/60 hover:bg-muted'
                )}
              >
                <span>{prov}</span>
                {storeCount > 0 && (
                  <span className="text-[10px] tabular-nums text-muted-foreground font-semibold">
                    ({storeCount})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Municipalities bar: horizontal scroll on mobile so 15+ municipalities never stack or overlap */}
      {onSelectMunicipality && (
        <div className="pt-2 border-t border-border/50 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-muted-foreground flex items-center gap-1 truncate">
              <MapPin className="h-3 w-3 text-emerald-500 shrink-0" />
              <span className="truncate">
                {selectedProvince !== 'Todas'
                  ? `Municipios (${selectedProvince}):`
                  : 'Municipios con tiendas:'}
              </span>
            </span>
            {provinceMunicipalities.length > 2 && (
              <span className="text-[10px] font-medium text-muted-foreground shrink-0 sm:hidden">Desliza →</span>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap pb-1">
            <button
              type="button"
              onClick={() => onSelectMunicipality('Todos')}
              className={cn(
                'px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border whitespace-nowrap shrink-0 cursor-pointer',
                selectedMunicipality === 'Todos'
                  ? 'bg-secondary text-foreground font-black border-border shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground border-transparent hover:bg-muted'
              )}
            >
              Todos
            </button>

            {provinceMunicipalities.map((muni) => {
              const isSelected = normalizeSearchText(selectedMunicipality) === normalizeSearchText(muni);
              const storeCount = activeStores.filter((s) => {
                const muniMatch =
                  normalizeSearchText(s.location?.municipality || '') === normalizeSearchText(muni);
                if (!muniMatch) return false;
                if (selectedProvince === 'Todas') return true;
                return normalizeSearchText(s.location?.province || '') === normalizeSearchText(selectedProvince);
              }).length;

              return (
                <button
                  key={muni}
                  type="button"
                  onClick={() => {
                    if (selectedProvince === 'Todas') {
                      const inferredProv = findProvinceForMunicipality(muni, activeStores);
                      if (inferredProv) {
                        onSelectProvince(inferredProv);
                      }
                    }
                    onSelectMunicipality(muni);
                    onToggleNearMe(false);
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer',
                    isSelected
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40 font-black shadow-2xs'
                      : storeCount > 0
                      ? 'text-foreground border-border hover:bg-muted'
                      : 'text-muted-foreground/75 hover:text-foreground border-border/40 hover:bg-muted/60'
                  )}
                >
                  <span>{muni}</span>
                  {storeCount > 0 && (
                    <span className="text-[10px] tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      ({storeCount})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
