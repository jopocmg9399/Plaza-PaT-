import React from 'react';
import { useVpn } from '../context/VpnContext';

interface VpnStatusButtonProps {
  variant?: 'header' | 'badge' | 'compact';
  className?: string;
  userGpsCoords?: { lat: number; lng: number } | null;
  onRefreshGps?: () => void;
}

/**
 * Acceso Cuba Seguro - Proceso 100% privado y automático en segundo plano.
 * Garantiza la resiliencia y seguridad de la conexión a través de túneles y proxies transparentes
 * de forma silenciosa, sin exponer botones técnicos ni telemetría en la interfaz de usuario.
 */
export default function VpnStatusButton(_props: VpnStatusButtonProps) {
  useVpn();
  return null;
}

