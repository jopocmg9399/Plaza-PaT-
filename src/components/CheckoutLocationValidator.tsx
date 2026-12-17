import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MapPin, Navigation, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface DeliveryZone {
  name: string;
  price: number;
  [key: string]: any;
}

interface LocationValidationResult {
  matchedZone?: string;
  coordinates?: { lat: number; lng: number };
  province?: string;
  municipality?: string;
  address?: string;
}

interface CheckoutLocationValidatorProps {
  homeDeliveryZones?: DeliveryZone[];
  initialAddress?: string;
  onAddressChange: (newAddr: string) => void;
  onLocationValidated?: (locResult: LocationValidationResult) => void;
}

export default function CheckoutLocationValidator({
  homeDeliveryZones = [],
  initialAddress = '',
  onAddressChange,
  onLocationValidated,
}: CheckoutLocationValidatorProps) {
  const [address, setAddress] = useState(initialAddress);
  const [isLocating, setIsLocating] = useState(false);
  const [detectedZone, setDetectedZone] = useState<string | null>(null);
  const [detectedCoords, setDetectedCoords] = useState<{ lat: number; lng: number } | null>(null);

  const findMatchingZone = (text: string): DeliveryZone | undefined => {
    if (!homeDeliveryZones || homeDeliveryZones.length === 0 || !text) return undefined;
    const lower = text.toLowerCase();
    return homeDeliveryZones.find((z) => z?.name && lower.includes(z.name.toLowerCase()));
  };

  const handleInputChange = (val: string) => {
    setAddress(val);
    onAddressChange(val);

    const match = findMatchingZone(val);
    if (match) {
      setDetectedZone(match.name);
      onLocationValidated?.({
        matchedZone: match.name,
        coordinates: detectedCoords || undefined,
        address: val,
      });
    } else if (detectedZone) {
      setDetectedZone(null);
    }
  };

  const handleGetGeolocation = () => {
    if (!navigator.geolocation) {
      toast.error('Tu navegador no soporta geolocalización GPS.');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false);
        const { latitude, longitude } = pos.coords;
        const coords = { lat: latitude, lng: longitude };
        setDetectedCoords(coords);

        const match = findMatchingZone(address);
        if (match) {
          setDetectedZone(match.name);
        }

        const geoAddress =
          address && address.trim().length > 0 && address !== 'Recogida en tienda'
            ? address
            : `Ubicación GPS (${latitude.toFixed(5)}, ${longitude.toFixed(5)})`;

        setAddress(geoAddress);
        onAddressChange(geoAddress);

        onLocationValidated?.({
          matchedZone: match?.name,
          coordinates: coords,
          address: geoAddress,
        });

        toast.success('Ubicación GPS capturada correctamente');
      },
      (error) => {
        setIsLocating(false);
        console.warn('Geolocation error:', error);
        toast.error('No se pudo obtener la ubicación GPS. Por favor escribe tu dirección.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  };

  return (
    <div className="p-4 rounded-2xl border border-border bg-card/60 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 text-xs font-bold text-foreground">
          <MapPin className="w-4 h-4 text-primary shrink-0" />
          <span>Dirección de Entrega y Cobertura</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleGetGeolocation}
          disabled={isLocating}
          className="h-8 text-[11px] rounded-xl px-2.5 gap-1.5 font-medium border-primary/30 text-primary hover:bg-primary/10"
        >
          {isLocating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Navigation className="w-3.5 h-3.5" />
          )}
          <span>Detectar mi GPS</span>
        </Button>
      </div>

      <div className="space-y-1.5">
        <Input
          value={address}
          onChange={(e) => handleInputChange(e.target.value)}
          placeholder="Ej: Calle 23 e/ L y M, Vedado, Plaza de la Revolución"
          className="rounded-xl text-xs"
        />
      </div>

      {detectedCoords && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold bg-emerald-500/10 p-2 rounded-xl border border-emerald-500/20 flex-wrap">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            GPS confirmado: {detectedCoords.lat.toFixed(5)}, {detectedCoords.lng.toFixed(5)}
          </span>
          <a
            href={`https://www.google.com/maps/search/?api=1&query=${detectedCoords.lat},${detectedCoords.lng}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[10px] underline font-bold"
          >
            Ver punto en mapa
          </a>
        </div>
      )}

      {detectedZone && (
        <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-50 dark:bg-emerald-950/40 p-2 rounded-xl border border-emerald-500/20">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>Zona identificada para entrega: <strong>{detectedZone}</strong></span>
        </div>
      )}

      {homeDeliveryZones && homeDeliveryZones.length > 0 && (
        <div className="text-[11px] text-muted-foreground flex flex-wrap gap-1 items-center">
          <span className="font-semibold text-foreground">Zonas disponibles:</span>
          {homeDeliveryZones.map((z) => (
            <button
              type="button"
              key={z.name}
              onClick={() => {
                const newAddr = address && !address.toLowerCase().includes(z.name.toLowerCase())
                  ? `${address}, ${z.name}`
                  : (address || z.name);
                handleInputChange(newAddr);
                setDetectedZone(z.name);
                onLocationValidated?.({
                  matchedZone: z.name,
                  coordinates: detectedCoords || undefined,
                  address: newAddr,
                });
              }}
              className="px-2 py-0.5 rounded-md bg-muted hover:bg-primary/20 hover:text-primary transition-colors text-[10px] font-medium border border-border"
            >
              {z.name} (${z.price})
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
