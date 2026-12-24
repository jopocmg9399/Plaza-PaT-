import React from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { HelpCircle, MessageCircle, BookOpen, ExternalLink, FileDown } from 'lucide-react';

export default function PlatformSupport() {
  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-black tracking-tight text-foreground">Centro de Ayuda y Soporte Técnico</h1>
        <p className="text-sm text-muted-foreground mt-1">Recursos de asistencia, tutoriales y canales directos de atención.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-emerald-600" />
              Soporte por WhatsApp
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Atención 24/7 para configuración de tiendas, pasarelas de pago y soporte a vendedores cubanos.
            </p>
            <a href="https://wa.me/5354661605" target="_blank" rel="noreferrer" className="block">
              <Button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl gap-2 font-bold text-xs">
                <span>Escribir a Soporte (+53 5466 1605)</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            </a>
            <div className="pt-2 border-t border-border/60 flex flex-col gap-1.5 text-xs">
              <a
                href="mailto:ventasymercadeo.pati@gmail.com"
                className="text-foreground font-semibold hover:underline break-all"
              >
                Correo: ventasymercadeo.pati@gmail.com
              </a>
              <a
                href="https://www.facebook.com/VentasyMercadeo.PaTi?mibextid=ZbWKwL"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-blue-400 font-semibold hover:underline inline-flex items-center gap-1"
              >
                <span>Página de Facebook Oficial</span>
                <ExternalLink className="w-3 h-3 shrink-0" />
              </a>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border">
          <CardHeader>
            <CardTitle className="text-base font-bold flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600" />
              Manual de Procedimientos (v1.3.0)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Guía completa actualizada con planes PaTi+, bono Fundador, alertas WhatsApp/SMS, precios editables, proxy en la nube y SEO.
            </p>
            <div className="space-y-2">
              <a
                href="/manual-procedimientos-pati.pdf"
                download="Manual-Procedimientos-PaTi-v1.3.pdf"
                target="_blank"
                rel="noopener noreferrer"
                className="block"
              >
                <Button className="w-full rounded-xl gap-2 font-bold text-xs">
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Descargar Manual en PDF (.pdf)</span>
                </Button>
              </a>
              <a href="/manual-procedimientos-pati.html" target="_blank" rel="noopener noreferrer" className="block">
                <Button variant="outline" className="w-full rounded-xl gap-2 font-bold text-xs">
                  <HelpCircle className="w-3.5 h-3.5 text-primary" />
                  <span>Abrir Manual Web / Imprimir</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Button>
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
