import React, { useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Store, Product, Category, Promotion } from '../types';
import {
  buildStoreAgentJson,
  buildStoreSchemaOrgGraph,
  renderStoreCatalogMarkdown
} from '../utils/agentCatalogSerializer';
import {
  CATALOG_WEBMCP_TOOLS,
  isWebMcpBrowserSupported
} from '../utils/webMcpCatalogTools';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Globe,
  Sparkles
} from 'lucide-react';
import { cn } from '../lib/utils';
import { toast } from 'sonner';

interface AgentCatalogModalProps {
  isOpen: boolean;
  onClose: () => void;
  store: Store;
  products: Product[];
  categories?: Category[];
  promotions?: Promotion[];
  ratingAverage?: number;
  ratingCount?: number;
  activeSearch?: string;
}

type InspectorTab = 'markdown' | 'jsonld' | 'endpoints';

export default function AgentCatalogModal({
  isOpen,
  onClose,
  store,
  products,
  categories,
  promotions,
  ratingAverage,
  ratingCount,
  activeSearch
}: AgentCatalogModalProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('markdown');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const slug = store.slug || store.id;
  const webMcpSupported = isWebMcpBrowserSupported();

  const markdownOutput = useMemo(
    () =>
      renderStoreCatalogMarkdown(
        store,
        products,
        origin,
        activeSearch ? { q: activeSearch } : undefined,
        promotions
      ),
    [store, products, origin, activeSearch, promotions]
  );

  const schemaGraphJson = useMemo(
    () =>
      JSON.stringify(
        buildStoreSchemaOrgGraph(store, products, origin, {
          promotions,
          ratingAverage,
          ratingCount,
          limitItems: 50
        }),
        null,
        2
      ),
    [store, products, origin, promotions, ratingAverage, ratingCount]
  );

  const agentFeedJson = useMemo(
    () => JSON.stringify(buildStoreAgentJson(store, products, origin, categories, promotions), null, 2),
    [store, products, origin, categories, promotions]
  );

  const feedEndpoints = useMemo(
    () => [
      {
        label: 'Feed Markdown de esta tienda',
        url: `${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=markdown`,
        desc: 'Formato ligero para LLMs (0 HTML)'
      },
      {
        label: 'Feed JSON estructurado de esta tienda',
        url: `${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=json`,
        desc: 'Precios, stock y escalas de mayoreo'
      },
      {
        label: 'Misma URL humana con parámetro IA',
        url: `${origin}/pati/${encodeURIComponent(slug)}?format=markdown`,
        desc: 'Negociación automática por consulta o cabecera Accept'
      },
      {
        label: 'Índice global llms.txt',
        url: `${origin}/llms.txt`,
        desc: 'Mapa general de tiendas y APIs para agentes'
      },
      {
        label: 'Manifiesto UCP (Universal Commerce Protocol)',
        url: `${origin}/.well-known/ucp`,
        desc: 'Descubrimiento estándar de capacidades de compra'
      }
    ],
    [origin, slug]
  );

  const copyText = async (key: string, text: string, successMessage: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(successMessage);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      toast.error('No se pudo copiar al portapapeles.');
    }
  };

  const agentPromptTemplate = `Consulta el catálogo de "${store.name}" en PaTí Plaza Digital usando:\n- Feed Markdown: ${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=markdown\n- Feed JSON: ${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=json\n- Cotizador de mayoreo (POST): ${origin}/api/ai/quote\n\nAyúdame a comparar opciones según mi presupuesto, calcula el ahorro si compro por empaque o al por mayor usando /api/ai/quote, y entrégame el resumen listo para confirmar en ${origin}/Cart.`;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="w-[95vw] sm:max-w-3xl max-h-[90dvh] overflow-y-auto overflow-x-hidden p-4 sm:p-6">
        <DialogHeader className="pr-8">
          <div className="flex items-center gap-2.5 text-foreground">
            <div className="h-9 w-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-extrabold tracking-tight">
                Formato para Asistentes de Compras IA
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                {store.name} · Vista técnica en vivo (costos y márgenes internos protegidos)
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-3 rounded-xl border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground space-y-2 leading-relaxed">
          <p className="font-bold text-foreground">
            ¿Cómo funciona esto en palabras simples?
          </p>
          <ul className="space-y-1.5 list-disc pl-4">
            <li>
              <strong className="text-foreground">1. Carta de presentación automática (llms.txt y UCP):</strong> Cuando un asistente como ChatGPT, Claude o Gemini busca dónde comprar en Cuba, lee estos índices oficiales para descubrir tu tienda, horario, municipio y monedas sin confusión.
            </li>
            <li>
              <strong className="text-foreground">2. Menú limpio sin adornos (Markdown y JSON):</strong> Las personas ven fotos y botones; las IAs leen automáticamente el mismo catálogo en texto ordenado para comparar precios y escalas de mayoreo sin gastar megas ni equivocarse.
            </li>
            <li>
              <strong className="text-foreground">3. Manos seguras en el navegador (WebMCP):</strong> Permite que un navegador con IA busque productos, cotice empaques y llene el carrito, dejando siempre en manos de tu cliente la confirmación final por WhatsApp.
            </li>
          </ul>
        </div>

        {/* Selector de Pestañas */}
        <div className="mt-3 flex items-center gap-1 p-1 rounded-xl bg-muted border border-border overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('markdown')}
            className={cn(
              'flex-1 min-h-10 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors',
              activeTab === 'markdown'
                ? 'bg-card text-foreground shadow-xs border border-border/60'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <FileText className="h-3.5 w-3.5" />
            <span>Markdown (LLM)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('jsonld')}
            className={cn(
              'flex-1 min-h-10 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors',
              activeTab === 'jsonld'
                ? 'bg-card text-foreground shadow-xs border border-border/60'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span>JSON-LD (Schema.org)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('endpoints')}
            className={cn(
              'flex-1 min-h-10 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors',
              activeTab === 'endpoints'
                ? 'bg-card text-foreground shadow-xs border border-border/60'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>APIs y WebMCP</span>
          </button>
        </div>

        {/* Contenido de la pestaña activa */}
        {activeTab === 'markdown' && (
          <div className="mt-3 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                {products.length} productos sanitizados en formato Markdown
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs font-bold gap-1.5 whitespace-nowrap"
                  onClick={() => copyText('md', markdownOutput, 'Catálogo Markdown copiado')}
                >
                  {copiedKey === 'md' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copiar Markdown</span>
                </Button>
                <a
                  href={`${origin}/api/ai/stores/${encodeURIComponent(slug)}?format=markdown`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3 rounded-lg border border-border bg-card hover:bg-muted text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  <span>Abrir Feed</span>
                </a>
              </div>
            </div>
            <pre className="w-full max-w-full max-h-[42vh] overflow-auto rounded-xl border border-border bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono leading-relaxed whitespace-pre-wrap break-words">
              {markdownOutput}
            </pre>
          </div>
        )}

        {activeTab === 'jsonld' && (
          <div className="mt-3 space-y-3 min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-muted-foreground">
                Grafo Schema.org (Store + ItemList + Product + Offer)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs font-bold gap-1.5 whitespace-nowrap"
                  onClick={() => copyText('jsonld', schemaGraphJson, 'JSON-LD Schema.org copiado')}
                >
                  {copiedKey === 'jsonld' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copiar JSON-LD</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs font-bold gap-1.5 whitespace-nowrap"
                  onClick={() => copyText('jsonfeed', agentFeedJson, 'Feed JSON para agentes copiado')}
                >
                  {copiedKey === 'jsonfeed' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>Copiar Feed JSON</span>
                </Button>
              </div>
            </div>
            <pre className="w-full max-w-full max-h-[42vh] overflow-auto rounded-xl border border-border bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono leading-relaxed whitespace-pre">
              {schemaGraphJson}
            </pre>
          </div>
        )}

        {activeTab === 'endpoints' && (
          <div className="mt-3 space-y-4 max-h-[50vh] overflow-y-auto overflow-x-hidden pr-1 min-w-0">
            <div className="space-y-2">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Puntos de Acceso Directo (URLs y APIs)
              </h4>
              <div className="divide-y divide-border rounded-xl border border-border bg-card">
                {feedEndpoints.map((ep) => (
                  <div key={ep.label} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-foreground">{ep.label}</p>
                      <p className="text-[11px] text-muted-foreground">{ep.desc}</p>
                      <p className="text-[11px] font-mono text-primary truncate mt-0.5">{ep.url}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-2.5 text-xs font-bold"
                        onClick={() => copyText(ep.label, ep.url, 'URL copiada')}
                      >
                        {copiedKey === ep.label ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </Button>
                      <a
                        href={ep.url}
                        target="_blank"
                        rel="noreferrer"
                        className="h-8 px-2.5 rounded-lg border border-border hover:bg-muted inline-flex items-center justify-center text-xs font-bold"
                        title="Abrir en nueva pestaña"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                  Herramientas WebMCP en Navegador
                </h4>
                <span className="text-[11px] font-semibold text-muted-foreground">
                  {webMcpSupported ? 'API navigator.modelContext detectada' : 'Listo para navegadores WebMCP'}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CATALOG_WEBMCP_TOOLS.map((tool) => (
                  <div key={tool.name} className="rounded-xl border border-border bg-muted/30 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <code className="text-[11px] font-mono font-bold text-foreground">{tool.name}</code>
                      <span className="text-[10px] font-semibold text-muted-foreground">
                        {tool.readOnly ? 'Consulta' : 'Acción'}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-snug">{tool.description}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  <span>Probar con tu asistente favorito (ChatGPT, Claude o Gemini)</span>
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Copia un prompt listo con las URLs de consulta y el cotizador de mayoreo.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => copyText('prompt', agentPromptTemplate, 'Prompt para asistente IA copiado')}
                className="h-9 px-3.5 text-xs font-bold whitespace-nowrap shrink-0"
              >
                {copiedKey === 'prompt' ? <Check className="h-3.5 w-3.5 mr-1.5" /> : <Copy className="h-3.5 w-3.5 mr-1.5" />}
                <span>Copiar Prompt IA</span>
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 pt-3 border-t border-border flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-muted-foreground hidden sm:inline">
            La compra final siempre requiere confirmación humana en el carrito.
          </span>
          <Button type="button" onClick={onClose} className="ml-auto h-10 px-4 text-xs font-bold whitespace-nowrap">
            Volver a Vista Humana
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
