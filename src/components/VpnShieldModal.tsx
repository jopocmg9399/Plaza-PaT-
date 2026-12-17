import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { 
  ShieldCheck, 
  ShieldAlert, 
  Lock, 
  Globe, 
  Radio, 
  Zap, 
  Activity, 
  Server, 
  RefreshCw, 
  Wifi, 
  Navigation,
  CheckCircle2
} from 'lucide-react';
import { useVpn } from '../context/VpnContext';

interface VpnShieldModalProps {
  isOpen: boolean;
  onClose: () => void;
  userGpsCoords?: { lat: number; lng: number } | null;
  onRefreshGps?: () => void;
}

export default function VpnShieldModal({
  isOpen,
  onClose,
  userGpsCoords,
  onRefreshGps
}: VpnShieldModalProps) {
  const { vpn, toggleVpn, setVpnNode, resetTunnel } = useVpn();
  const [isResetting, setIsResetting] = useState(false);

  const availableNodes = [
    { id: 'Habana-Direct-Secure-01', name: 'La Habana (Ultra Baja Latencia)', ping: `${vpn.latencyMs} ms`, flag: '🇨🇺' },
    { id: 'Caribe-Edge-02', name: 'Caribe Regional Proxy (Anti-Bloqueo)', ping: `${vpn.latencyMs + 18} ms`, flag: '🌴' },
    { id: 'Miami-Bypass-03', name: 'Miami Cloud Gateway (Alta Velocidad)', ping: `${vpn.latencyMs + 24} ms`, flag: '🇺🇸' },
    { id: 'Madrid-DoH-04', name: 'Madrid DNS Seguro (Máxima Privacidad)', ping: `${vpn.latencyMs + 65} ms`, flag: '🇪🇸' }
  ];

  const handleReset = () => {
    setIsResetting(true);
    setTimeout(() => {
      resetTunnel();
      setIsResetting(false);
    }, 800);
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open: boolean) => { if (!open) onClose(); }}>
      <DialogContent className="w-[95vw] max-w-full sm:max-w-lg max-h-[90dvh] flex flex-col p-0 overflow-hidden rounded-[2rem] sm:rounded-[2.5rem] border-2 border-primary/30 bg-card shadow-2xl">
        {/* Header con gradiente de seguridad */}
        <div className={`p-4 sm:p-6 text-white relative overflow-hidden shrink-0 transition-colors duration-500 ${
          vpn.isEnabled 
            ? 'bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-950' 
            : 'bg-gradient-to-br from-slate-700 via-slate-800 to-slate-950'
        }`}>
          <div className="flex flex-wrap items-center justify-between relative z-10 mb-3 gap-2 pr-9">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-md border border-white/20 text-[10px] sm:text-xs font-black uppercase tracking-wider shrink-0">
              {vpn.isEnabled ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-300 animate-ping shrink-0" />
                  <span className="truncate">Túnel Seguro Activo</span>
                </>
              ) : (
                <>
                  <span className="h-2 w-2 rounded-full bg-amber-400 shrink-0" />
                  <span className="truncate">Túnel Pausado</span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <span className="text-[10px] sm:text-[11px] font-black uppercase tracking-wider text-white/80">
                {vpn.isEnabled ? 'Activado' : 'Desactivado'}
              </span>
              <Switch 
                checked={vpn.isEnabled}
                onCheckedChange={toggleVpn}
                className="data-[state=checked]:bg-emerald-400"
              />
            </div>
          </div>

          <div className="relative z-10 space-y-1">
            <div className="flex items-center gap-2.5 sm:gap-3">
              <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl sm:rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center border border-white/30 shrink-0 shadow-lg">
                {vpn.isEnabled ? (
                  <ShieldCheck className="h-6 w-6 sm:h-7 sm:w-7 text-emerald-200" />
                ) : (
                  <ShieldAlert className="h-6 w-6 sm:h-7 sm:w-7 text-amber-300" />
                )}
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-xl font-black uppercase tracking-tight text-white truncate">
                  VPN & Navegación Libre <span className="normal-case">PaTí</span>
                </DialogTitle>
                <DialogDescription className="text-emerald-100/90 text-[11px] sm:text-xs font-medium line-clamp-2">
                  Cifrado de datos punto a punto para navegación fluida y sin bloqueos en Cuba.
                </DialogDescription>
              </div>
            </div>
          </div>

          {/* Glow decorativo de fondo */}
          <div className="absolute -bottom-10 -right-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        </div>

        {/* Contenido Principal con Scroll Interno fluido */}
        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto overflow-x-hidden flex-1 overscroll-contain min-w-0">
          {/* Métricas de Seguridad */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div className="p-2.5 sm:p-3 rounded-2xl bg-secondary/80 border border-border space-y-1 min-w-0">
              <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1 truncate">
                <Lock className="h-3 w-3 text-emerald-500 shrink-0" />
                <span className="truncate">Protocolo</span>
              </div>
              <div className="font-mono font-black text-[11px] sm:text-xs text-foreground truncate">
                AES-256
              </div>
            </div>

            <div className="p-2.5 sm:p-3 rounded-2xl bg-secondary/80 border border-border space-y-1 min-w-0">
              <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1 truncate">
                <Activity className="h-3 w-3 text-primary shrink-0" />
                <span className="truncate">Latencia</span>
              </div>
              <div className="font-mono font-black text-[11px] sm:text-xs text-emerald-600 dark:text-emerald-400 truncate">
                {vpn.isEnabled ? `${vpn.latencyMs} ms` : '--'}
              </div>
            </div>

            <div className="p-2.5 sm:p-3 rounded-2xl bg-secondary/80 border border-border space-y-1 min-w-0">
              <div className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1 truncate">
                <Zap className="h-3 w-3 text-amber-500 shrink-0" />
                <span className="truncate">Cifrado</span>
              </div>
              <div className="font-mono font-black text-[11px] sm:text-xs text-foreground truncate">
                {vpn.isEnabled ? formatBytes(vpn.encryptedBytes || 0) : '0 KB'}
              </div>
            </div>
          </div>

          {/* Estado del GPS Automático y Preservación de Ubicación Local */}
          <div className="p-3.5 sm:p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl bg-emerald-500 text-slate-950 flex items-center justify-center font-black shrink-0 shadow-md">
                <Navigation className="h-4 w-4 sm:h-5 sm:w-5 fill-current" />
              </div>
              <div className="min-w-0">
                <div className="font-black text-xs uppercase text-foreground flex items-center gap-1.5 flex-wrap">
                  <span>Ubicación Local en Cuba</span>
                  <Badge className="bg-emerald-500 text-slate-950 font-black text-[8px] sm:text-[9px] px-1 py-0 h-4">PRESERVADA</Badge>
                </div>
                <p className="text-[10px] sm:text-[11px] text-muted-foreground font-medium truncate">
                  {userGpsCoords 
                    ? `${userGpsCoords.lat.toFixed(4)}° N, ${userGpsCoords.lng.toFixed(4)}° W (Comercios y mapas de Cuba activos)`
                    : 'Tiendas locales y tarifas de mensajería calculadas en Cuba'}
                </p>
              </div>
            </div>

            {onRefreshGps && (
              <Button
                variant="outline"
                size="sm"
                onClick={onRefreshGps}
                className="w-full sm:w-auto h-7 sm:h-8 px-2.5 rounded-xl text-[9px] sm:text-[10px] font-black uppercase tracking-wider gap-1 border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 shrink-0"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Actualizar GPS</span>
              </Button>
            )}
          </div>

          {/* Información del Modo Split Transparente */}
          <div className="p-3 rounded-2xl bg-secondary/80 border border-border text-[11px] text-muted-foreground space-y-1">
            <div className="font-bold text-foreground text-xs flex items-center gap-1.5">
              <Globe className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Túnel Transparente Cero-Configuración</span>
            </div>
            <p className="leading-snug">
              Desvía de forma invisible el tráfico hacia infraestructuras internacionales con acceso restringido para Cuba, manteniendo intacta tu posición cubana para tiendas cercanas, precios de envío y mapas.
            </p>
          </div>

          {/* Selector de Nodos de Conexión */}
          <div className="space-y-2.5">
            <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center justify-between gap-2 flex-wrap">
              <span className="truncate">Nodos de Conexión <span className="normal-case">PaTí</span></span>
              <span className="text-emerald-500 font-bold shrink-0">100% Cifrado</span>
            </div>

            <div className="space-y-2">
              {availableNodes.map((node) => {
                const isSelected = vpn.serverNode === node.id;
                return (
                  <button
                    key={node.id}
                    onClick={() => setVpnNode(node.id)}
                    className={`w-full p-2.5 sm:p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all active:scale-[0.99] ${
                      isSelected 
                        ? 'bg-primary/10 border-primary shadow-sm' 
                        : 'bg-card border-border hover:bg-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-lg sm:text-xl shrink-0">{node.flag}</span>
                      <div className="min-w-0">
                        <div className="font-black text-xs text-foreground flex items-center gap-1.5 truncate">
                          <span className="truncate">{node.name}</span>
                          {isSelected && <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-medium truncate">
                          Conexión segura optimizada para compras
                        </div>
                      </div>
                    </div>

                    <Badge variant="outline" className="font-mono text-[9px] sm:text-[10px] font-bold border-border shrink-0">
                      {node.ping}
                    </Badge>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-border bg-card/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            disabled={isResetting}
            className="h-9 rounded-xl text-[11px] font-bold text-muted-foreground hover:text-foreground gap-1 px-2 sm:px-3"
          >
            <RefreshCw className={`h-3 w-3 ${isResetting ? 'animate-spin' : ''}`} />
            <span className="truncate">Reiniciar Túnel</span>
          </Button>

          <Button
            onClick={onClose}
            className="h-9 px-4 sm:px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black text-[11px] uppercase tracking-wider shadow-md active:scale-95"
          >
            Continuar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
