import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckCircle2, TrendingDown, Package, Info, RefreshCw, Tag } from "lucide-react";
import { CatalogPricingAuditReport } from '../utils/pricingAuditEngine';

interface PricingAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
  report: CatalogPricingAuditReport | null;
  onReaudit?: () => void;
}

export default function PricingAuditModal({
  isOpen,
  onClose,
  report,
  onReaudit
}: PricingAuditModalProps) {
  if (!report) return null;

  const productList = Object.values(report.productAudits);
  const productsWithIssues = productList.filter(p => p.hasErrors || p.hasWarnings);
  const productsValid = productList.filter(p => !p.hasErrors && !p.hasWarnings);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-2xl max-h-[85dvh] overflow-x-hidden flex flex-col p-4 sm:p-6 rounded-3xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        <DialogHeader className="pb-3 pr-8 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
              <div className="p-2.5 rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 border border-amber-200/50 dark:border-amber-800/50 shrink-0">
                <Tag className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-base sm:text-lg font-black tracking-tight text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                  <span>Precios y Descuentos por Cantidad</span>
                  {report.isEntireCatalogValid ? (
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30 text-[10px] font-black uppercase">
                      Precios Óptimos
                    </Badge>
                  ) : (
                    <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30 text-[10px] font-black uppercase">
                      {report.totalWithErrors} Ajustados para Ahorro
                    </Badge>
                  )}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Verifica que llevar más unidades siempre resulte más económico por unidad para el cliente.
                </DialogDescription>
              </div>
            </div>
            {onReaudit && (
              <Button
                variant="outline"
                size="sm"
                onClick={onReaudit}
                className="h-8 rounded-xl text-xs font-bold gap-1.5 shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Actualizar</span>
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* Resumen de Precios */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 py-3">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex flex-col">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Productos en Catálogo</span>
            <span className="text-xl font-black text-slate-800 dark:text-white mt-1">{report.totalAudited}</span>
          </div>
          <div className="p-3 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/50 dark:border-amber-900/40 flex flex-col">
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Empaques Optimizados</span>
            <span className="text-xl font-black text-amber-700 dark:text-amber-300 mt-1">{report.totalWithErrors}</span>
          </div>
          <div className="p-3 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/50 dark:border-emerald-900/40 flex flex-col">
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Descuento por Volumen</span>
            <span className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-1">Activo</span>
          </div>
        </div>

        {/* Consejo Práctico */}
        <div className="p-3 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60 flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
          <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
          <div className="text-[11px] leading-relaxed">
            <strong>Consejo comercial:</strong> Al vender por cajas o paquetes cerrados, tus clientes esperan pagar menos por cada unidad que si compraran suelto. El sistema asegura que a mayor volumen el precio por unidad sea siempre más atractivo.
          </div>
        </div>

        {/* Lista de Productos y Empaques */}
        <ScrollArea className="flex-1 max-h-[46vh] pr-3 mt-2">
          <div className="space-y-4">
            {/* Productos donde se optimizó el precio */}
            {productsWithIssues.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  <Package className="w-4 h-4" />
                  <span>Empaques con Descuentos Ajustados ({productsWithIssues.length})</span>
                </div>
                {productsWithIssues.map(prod => (
                  <div
                    key={`audit-issue-${prod.productId}`}
                    className="p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/30 dark:bg-amber-950/20 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="font-black text-sm text-slate-800 dark:text-slate-100 flex items-center gap-2">
                        <Package className="w-4 h-4 text-amber-600" />
                        {prod.productName}
                      </h4>
                      <Badge className="bg-amber-500 text-slate-950 font-black text-[9px] uppercase">
                        Precio Optimizado
                      </Badge>
                    </div>

                    {/* Escala de precios por presentación */}
                    <div className="bg-white/90 dark:bg-slate-900/90 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800">
                      <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 block mb-1.5">
                        Precios por presentación:
                      </span>
                      <div className="space-y-1">
                        {prod.auditSteps.map((step, sIdx) => (
                          <div
                            key={`step-${sIdx}`}
                            className="flex flex-wrap items-center justify-between gap-2 min-w-0 text-[11px] py-1.5 border-b border-slate-50 dark:border-slate-800/50 last:border-none"
                          >
                            <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5 min-w-0 break-words">
                              {step.source === 'base' ? '🔹' : '📦'} {step.formatName} ({step.unitsPerPack} u.)
                            </span>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <span className="font-mono font-black text-emerald-600 dark:text-emerald-400">
                                ${step.unitPrice.toFixed(2)} c/u
                              </span>
                              <span className="text-slate-400 text-[10px]">
                                (${step.packPrice.toFixed(2)} total)
                              </span>
                              <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-none text-[8px] font-bold">
                                ✓ Mejor precio
                              </Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Productos con precios correctos */}
            {productsValid.length > 0 && (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Productos con Descuento Correcto por Cantidad ({productsValid.length})</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {productsValid.map(prod => (
                    <div
                      key={`audit-valid-${prod.productId}`}
                      className="p-3 rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 font-bold text-slate-800 dark:text-slate-200 min-w-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span className="truncate">{prod.productName}</span>
                        <span className="text-[10px] text-slate-400 font-medium shrink-0">
                          ({prod.auditSteps.length} presentaciones)
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <TrendingDown className="w-3.5 h-3.5 text-emerald-500" />
                        <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                          Ahorro por volumen listo
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </ScrollArea>

        {/* Footer */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[10px] text-slate-400 font-medium">
            Precios sincronizados con el catálogo
          </span>
          <Button
            onClick={onClose}
            className="rounded-xl px-5 h-9 font-black text-xs bg-slate-900 text-white dark:bg-white dark:text-slate-900 ml-auto"
          >
            Entendido
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
