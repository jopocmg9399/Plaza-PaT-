import React, { useState, useEffect, useId, useRef, useMemo } from 'react';
import { Truck, Navigation, Calculator, MapPin, AlertCircle, Info, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { resolveStoreCoordinates } from '../utils/geoSearch';

export interface DeliveryCalculationResult {
  distanceKm: number;
  basePrice: number;
  pricePerKm: number;
  variableCost: number;
  totalCost: number;
  currency: string;
  breakdownText: string;
}

interface DeliveryRateCalculatorProps {
  basePrice?: number;
  pricePerKm?: number;
  currency?: string;
  initialDistanceKm?: number;
  maxDistanceKm?: number;
  storeLocation?: {
    province?: string;
    municipality?: string;
    locality?: string;
    address?: string;
    coordinates?: { lat: number; lng: number };
  };
  customerCoordinates?: { lat: number; lng: number } | null;
  onRateCalculated: (result: DeliveryCalculationResult) => void;
  className?: string;
}

/**
 * Calculates distance between two coordinates in km using the Haversine formula,
 * applying an urban routing factor (~1.25x) to approximate real street distance.
 */
export function calculateHaversineDistanceKm(
  coord1: { lat: number; lng: number },
  coord2: { lat: number; lng: number }
): number {
  const R = 6371; // Earth radius in km
  const dLat = ((coord2.lat - coord1.lat) * Math.PI) / 180;
  const dLng = ((coord2.lng - coord1.lng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((coord1.lat * Math.PI) / 180) *
      Math.cos((coord2.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const crowDistance = R * c;
  // Factor de recorrido vial urbano (calles con giros) ~1.25
  return Number((crowDistance * 1.25).toFixed(1));
}

export default function DeliveryRateCalculator({
  basePrice = 200,
  pricePerKm = 50,
  currency = 'CUP',
  initialDistanceKm = 4,
  maxDistanceKm = 30,
  storeLocation,
  customerCoordinates,
  onRateCalculated,
  className = '',
}: DeliveryRateCalculatorProps) {
  const sliderId = useId();
  const inputId = useId();

  const [distanceKm, setDistanceKm] = useState<number>(initialDistanceKm);
  const [isDetectingGps, setIsDetectingGps] = useState<boolean>(false);
  const [gpsDetectedKm, setGpsDetectedKm] = useState<number | null>(null);
  const [usedApproxStoreRef, setUsedApproxStoreRef] = useState<boolean>(false);
  const [showManualDistance, setShowManualDistance] = useState<boolean>(false);

  const hasExactStoreCoords = Boolean(
    typeof storeLocation?.coordinates?.lat === 'number' &&
    typeof storeLocation?.coordinates?.lng === 'number'
  );

  const resolvedStoreCoords = useMemo(() => {
    if (!storeLocation) return null;
    return resolveStoreCoordinates({ location: storeLocation as any });
  }, [
    storeLocation?.coordinates?.lat,
    storeLocation?.coordinates?.lng,
    storeLocation?.province,
    storeLocation?.municipality,
    storeLocation?.locality,
  ]);

  // Calculate live numbers
  const effectiveBasePrice = Math.max(0, Number(basePrice) || 0);
  const effectivePricePerKm = Math.max(0, Number(pricePerKm) || 0);
  const effectiveDistance = Math.max(0, Number(distanceKm) || 0);

  const variableCost = Math.round(effectiveDistance * effectivePricePerKm);
  const totalCost = Math.round(effectiveBasePrice + variableCost);

  const breakdownText = `${effectiveDistance.toFixed(1)} km (Base $${effectiveBasePrice.toLocaleString()} + $${effectivePricePerKm}/km)`;

  // Ref to hold latest callback without triggering infinite re-render cycles
  const onRateCalculatedRef = useRef(onRateCalculated);
  useEffect(() => {
    onRateCalculatedRef.current = onRateCalculated;
  }, [onRateCalculated]);

  const lastCalculationHashRef = useRef<string>('');

  // Notify parent component only when the calculation values actually change
  useEffect(() => {
    const hash = `${effectiveDistance}_${effectiveBasePrice}_${effectivePricePerKm}_${variableCost}_${totalCost}_${currency}_${breakdownText}`;
    if (lastCalculationHashRef.current !== hash) {
      lastCalculationHashRef.current = hash;
      onRateCalculatedRef.current({
        distanceKm: effectiveDistance,
        basePrice: effectiveBasePrice,
        pricePerKm: effectivePricePerKm,
        variableCost,
        totalCost,
        currency,
        breakdownText,
      });
    }
  }, [effectiveDistance, effectiveBasePrice, effectivePricePerKm, variableCost, totalCost, currency, breakdownText]);

  // Auto-calculate if customer coordinates and resolved store coordinates exist
  const storeLat = resolvedStoreCoords?.lat;
  const storeLng = resolvedStoreCoords?.lng;
  const custLat = customerCoordinates?.lat;
  const custLng = customerCoordinates?.lng;

  useEffect(() => {
    if (custLat && custLng && storeLat && storeLng) {
      const computed = calculateHaversineDistanceKm(
        { lat: storeLat, lng: storeLng },
        { lat: custLat, lng: custLng }
      );
      setGpsDetectedKm(computed);
      setDistanceKm(computed);
      setUsedApproxStoreRef(!hasExactStoreCoords);
    }
  }, [custLat, custLng, storeLat, storeLng, hasExactStoreCoords]);

  const handleDistanceChange = (newVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(newVal * 10) / 10));
    setDistanceKm(clamped);
  };

  const handleQuickPreset = (km: number) => {
    setDistanceKm(km);
  };

  const handleDetectGpsDistance = () => {
    if (!navigator.geolocation) {
      toast.error('Tu dispositivo no soporta geolocalización GPS.');
      return;
    }

    setIsDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsDetectingGps(false);
        const userCoords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };

        if (resolvedStoreCoords) {
          const computed = calculateHaversineDistanceKm(
            resolvedStoreCoords,
            userCoords
          );
          setGpsDetectedKm(computed);
          setDistanceKm(computed);
          setUsedApproxStoreRef(!hasExactStoreCoords);
          if (hasExactStoreCoords) {
            toast.success(`Distancia GPS exacta calculada: ${computed} km desde la tienda.`);
          } else {
            toast.info(
              `Distancia aproximada calculada (${computed} km hasta el centro de ${storeLocation?.municipality || storeLocation?.province || 'la tienda'}). Puedes ajustarla manualmente si lo deseas.`
            );
          }
        } else {
          toast.info(
            'Ubicación GPS obtenida. Ajusta los kilómetros manualmente según la distancia estimada a la tienda.'
          );
        }
      },
      (err) => {
        setIsDetectingGps(false);
        console.warn('GPS detection error:', err);
        toast.error('No se pudo obtener la posición GPS. Puedes ingresar los km manualmente.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const isOverMaxDistance = effectiveDistance > maxDistanceKm;

  return (
    <div className={`rounded-2xl border border-amber-500/20 bg-card p-4 sm:p-5 shadow-sm space-y-4 ${className}`}>
      {/* Header with Title and Rates Badges */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border/60">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Calculator className="h-4 w-4" />
          </div>
          <div>
            <h4 className="text-sm font-black text-foreground tracking-tight flex items-center gap-1.5">
              <span>Cálculo de Envío por Kilómetro</span>
              <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300">
                Tarifa Dinámica
              </span>
            </h4>
            <p className="text-[11px] text-muted-foreground">
              Tarifa base mínima + costo variable según la distancia recorrida.
            </p>
          </div>
        </div>

        {/* Store base rates badges */}
        <div className="flex items-center gap-1.5 self-start sm:self-auto">
          <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-muted text-foreground border border-border">
            Base: <strong className="text-amber-600 dark:text-amber-400">${effectiveBasePrice.toLocaleString()} {currency}</strong>
          </span>
          <span className="text-[10px] font-bold px-2 py-1 rounded-lg bg-muted text-foreground border border-border">
            +<strong className="text-amber-600 dark:text-amber-400">${effectivePricePerKm.toLocaleString()}</strong>/km
          </span>
        </div>
      </div>

      {/* Primary GPS Calculation Bar */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25">
          <div className="flex items-center gap-2">
            <Navigation className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <div>
              <span className="text-xs font-black text-foreground block">
                Distancia estimada: <strong className="text-amber-700 dark:text-amber-300">{effectiveDistance.toFixed(1)} km</strong>
              </span>
              <span className="text-[10px] text-muted-foreground">
                {gpsDetectedKm !== null ? 'Calculada automáticamente mediante coordenadas GPS.' : 'Usa tu ubicación GPS para calcular la distancia exacta.'}
              </span>
            </div>
          </div>

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleDetectGpsDistance}
            disabled={isDetectingGps}
            className="h-8 rounded-xl text-xs font-black bg-amber-500 hover:bg-amber-600 text-slate-950 gap-1.5 shrink-0"
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>{isDetectingGps ? 'Obteniendo GPS...' : 'Calcular con mi GPS'}</span>
          </Button>
        </div>

        {/* Collapsible Secondary Manual Distance Controls */}
        <div>
          <button
            type="button"
            onClick={() => setShowManualDistance((v) => !v)}
            className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1"
          >
            <span>{showManualDistance ? 'Ocultar ajuste manual de distancia' : '¿Sin GPS? Ajustar distancia manualmente'}</span>
          </button>

          {showManualDistance && (
            <div className="mt-3 p-3.5 rounded-xl bg-muted/30 border border-border/60 space-y-3 animate-in fade-in duration-150">
              <div className="flex items-center justify-between">
                <Label htmlFor={inputId} className="text-xs font-bold text-foreground">
                  Ajustar kilómetros manualmente:
                </Label>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDistanceChange(distanceKm - 0.5)}
                    disabled={distanceKm <= 0.5}
                    className="h-7 w-7 p-0 rounded-lg text-xs font-black"
                    title="Disminuir 0.5 km"
                  >
                    -
                  </Button>
                  <div className="relative">
                    <Input
                      id={inputId}
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={distanceKm}
                      onChange={(e) => handleDistanceChange(parseFloat(e.target.value) || 0)}
                      className="w-20 h-7 text-center text-xs font-black rounded-lg pr-6"
                    />
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground font-bold pointer-events-none">
                      km
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDistanceChange(distanceKm + 0.5)}
                    className="h-7 w-7 p-0 rounded-lg text-xs font-black"
                    title="Aumentar 0.5 km"
                  >
                    +
                  </Button>
                </div>
              </div>

              <div className="space-y-1">
                <input
                  id={sliderId}
                  type="range"
                  min="0"
                  max={Math.max(25, maxDistanceKm)}
                  step="0.5"
                  value={distanceKm}
                  onChange={(e) => handleDistanceChange(parseFloat(e.target.value))}
                  className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
                <div className="flex justify-between text-[10px] text-muted-foreground font-bold px-0.5">
                  <span>0 km</span>
                  <span>5 km</span>
                  <span>10 km</span>
                  <span>15 km</span>
                  <span>20 km</span>
                  <span>{maxDistanceKm}+ km</span>
                </div>
              </div>

              <div className="flex items-center flex-wrap gap-1.5 pt-1">
                <span className="text-[10px] font-bold text-muted-foreground mr-1">Rápido:</span>
                {[1, 3, 5, 8, 12, 15, 20].map((km) => (
                  <button
                    key={km}
                    type="button"
                    onClick={() => handleQuickPreset(km)}
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-md transition-all ${
                      Math.round(distanceKm) === km
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'bg-muted/70 hover:bg-muted text-foreground border border-border/50'
                    }`}
                  >
                    {km} km
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Warning if over typical distance */}
      {isOverMaxDistance && (
        <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-200 text-xs">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
          <p className="text-[11px] leading-tight font-medium">
            La distancia supera el radio estándar de entrega ({maxDistanceKm} km). Por favor coordina los detalles de mensajería con la tienda vía WhatsApp.
          </p>
        </div>
      )}

      {/* Visual Mathematical Breakdown Card */}
      <div className="bg-muted/40 rounded-xl p-3.5 border border-border space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
          <span>Desglose de cálculo:</span>
          <span className="text-[10px] text-primary flex items-center gap-1 font-semibold">
            <Sparkles className="h-3 w-3" />
            Tarifa Base + (Distancia × Tarifa/km)
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
          <div className="p-2 rounded-lg bg-background border border-border/60">
            <span className="text-[10px] text-muted-foreground block">Tarifa Base Mínima:</span>
            <span className="font-black text-foreground">
              ${effectiveBasePrice.toLocaleString()} {currency}
            </span>
          </div>

          <div className="p-2 rounded-lg bg-background border border-border/60">
            <span className="text-[10px] text-muted-foreground block">
              Recorrido ({effectiveDistance.toFixed(1)} km × ${effectivePricePerKm}):
            </span>
            <span className="font-black text-foreground">
              +${variableCost.toLocaleString()} {currency}
            </span>
          </div>

          <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/40 text-foreground">
            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 block">
              Total Envío Mensajería:
            </span>
            <span className="font-black text-base text-amber-700 dark:text-amber-300">
              ${totalCost.toLocaleString()} {currency}
            </span>
          </div>
        </div>

        {gpsDetectedKm !== null && (
          <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1 pt-0.5">
            <span>
              {usedApproxStoreRef
                ? `✓ Distancia GPS estimada hasta el centro de ${storeLocation?.municipality || storeLocation?.province || 'la localidad'} (${gpsDetectedKm} km).`
                : `✓ Distancia GPS exacta desde la tienda (${gpsDetectedKm} km).`}
            </span>
          </p>
        )}
      </div>
    </div>
  );
}
