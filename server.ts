import express, { Request, Response } from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import dotenv from "dotenv";
import fs from "fs";
import https from "node:https";
import zlib from "node:zlib";
import net from "net";
import dns from "dns/promises";
import firebaseConfig from "./firebase-applet-config.json";
import { getManualKnowledgePrompt } from "./src/data/userManualData";
import { 
  getAllServerStores, 
  getServerStoreBySlugOrId, 
  saveServerStore, 
  deleteServerStore,
  getDeletedServerStoreIds,
  getServerProducts, 
  saveServerProducts, 
  decrementServerProductStock,
  getServerCategories, 
  saveServerCategories,
  getAllServerMarketProducts,
  getServerReviews,
  saveServerReview,
  replyServerReview,
  getAllServerReviewsSummary,
  getServerPlatformSettings,
  saveServerPlatformSettings,
  syncServerDatabaseFromFirestore
} from "./serverDb";
import compression from "compression";
import {
  requireFirebaseAuth,
  requirePlatformAdmin,
  verifyOptionalFirebaseAuth
} from "./serverAuth";
import { registerAiCommerceRoutes } from "./serverAiCommerce";
import { resolveSeoMetadata, injectSeoMetadataIntoHtml } from "./serverSeo";
import {
  addCalendarMonths,
  computeSaasPlanAmount,
  getFundadorOfferStatus,
  getPlanFeatureAccess,
  getStoreInventoryIntakeAccess,
  isStoreFounderMember,
  buildSubscriptionExpiryAlertPayloads,
  buildCommissionAlertPayloads,
  normalizeSaasPlanPricingOverrides,
  SaasBillingCycle,
  SaasPaymentMethod,
  SaasPlanId
} from "./src/utils/saasPlans";

dotenv.config();

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled Rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.set("trust proxy", true);
app.use(
  compression({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
      const rawPath = req.originalUrl || req.url || req.path || "";
      if (
        rawPath.startsWith("/api/fs-proxy") ||
        rawPath.startsWith("/google.firestore.v1.Firestore/")
      ) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

// Proxy transparente de Firestore para navegadores con acceso restringido o inestable a firestore.googleapis.com
const ALLOWED_FS_PROXY_PREFIXES = [
  "/google.firestore.v1.Firestore/",
  `/v1/projects/${firebaseConfig.projectId}/`,
];
const FORWARDED_FS_REQ_HEADERS = [
  "authorization",
  "content-type",
  "content-length",
  "x-goog-api-key",
  "x-goog-api-client",
  "x-goog-request-params",
  "google-cloud-resource-prefix",
  "x-firebase-gmpid",
  "x-firebase-appcheck",
  "x-http-session-id",
  "x-webchannel-content-type",
  "x-goog-encode-response-if-executable",
  "accept",
];
const FORWARDED_FS_RES_HEADERS = [
  "content-type",
  "cache-control",
  "x-http-session-id",
  "x-client-wire-protocol",
  "vary",
  "x-debug-tracking-id",
];

const fsProxyAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 30000,
  maxSockets: 64,
  maxFreeSockets: 16,
});

app.use("/api/fs-proxy", (req: Request, res: Response) => {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", req.headers.origin || "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Goog-Api-Key, X-Goog-Api-Client, X-Goog-Request-Params, X-Http-Session-Id, X-WebChannel-Content-Type, X-Goog-Encode-Response-If-Executable"
    );
    return res.status(204).end();
  }

  req.socket?.setNoDelay?.(true);
  res.socket?.setNoDelay?.(true);

  const rawTarget = req.originalUrl.startsWith("/api/fs-proxy")
    ? req.originalUrl.slice("/api/fs-proxy".length)
    : req.url;
  const pathOnly = rawTarget.split("?")[0] || "/";

  const isAllowedPath =
    !pathOnly.includes("..") &&
    !pathOnly.includes("\\") &&
    ALLOWED_FS_PROXY_PREFIXES.some((prefix) => pathOnly.startsWith(prefix));

  if (!isAllowedPath) {
    return res.status(403).json({ error: "Ruta de Firestore proxy no permitida" });
  }

  const forwardHeaders: Record<string, string | string[]> = {
    host: "firestore.googleapis.com",
    "accept-encoding": "identity",
  };
  for (const h of FORWARDED_FS_REQ_HEADERS) {
    const val = req.headers[h];
    if (val !== undefined) {
      forwardHeaders[h] = val;
    }
  }

  let activeGzipStream: zlib.Gzip | null = null;

  const upstreamReq = https.request(
    {
      protocol: "https:",
      hostname: "firestore.googleapis.com",
      port: 443,
      agent: fsProxyAgent,
      method: req.method,
      path: rawTarget,
      headers: forwardHeaders,
    },
    (upstreamRes) => {
      const outHeaders: Record<string, string | string[]> = {};
      for (const h of FORWARDED_FS_RES_HEADERS) {
        const val = upstreamRes.headers[h];
        if (val !== undefined) {
          outHeaders[h] = val;
        }
      }
      outHeaders["x-accel-buffering"] = "no";
      outHeaders["access-control-expose-headers"] = "x-http-session-id, x-client-wire-protocol";
      const upstreamCache = typeof outHeaders["cache-control"] === "string" ? outHeaders["cache-control"] : "";
      outHeaders["cache-control"] = upstreamCache
        ? upstreamCache.includes("no-transform")
          ? upstreamCache
          : `${upstreamCache}, no-transform`
        : "private, no-store, no-transform";

      // Pre-comprimir con Z_SYNC_FLUSH solo cuando el cliente/proxy acepta gzip explícitamente,
      // evitando Content-Encoding inesperado si un proxy intermedio solicitó respuesta sin comprimir.
      const acceptEnc = String(req.headers["accept-encoding"] || "").toLowerCase();
      const upstreamAlreadyEncoded = Boolean(upstreamRes.headers["content-encoding"]);
      const contentType = String(upstreamRes.headers["content-type"] || "").toLowerCase();
      const shouldFlushGzip =
        !upstreamAlreadyEncoded &&
        req.method !== "HEAD" &&
        contentType.includes("text/") &&
        acceptEnc.includes("gzip");

      if (shouldFlushGzip) {
        outHeaders["content-encoding"] = "gzip";
        delete outHeaders["content-length"];
        res.writeHead(upstreamRes.statusCode || 502, outHeaders);
        res.flushHeaders?.();
        activeGzipStream = zlib.createGzip({
          level: 4,
          flush: zlib.constants.Z_SYNC_FLUSH,
        });
        activeGzipStream.on("error", () => {
          if (!res.writableEnded) res.end();
        });
        upstreamRes.pipe(activeGzipStream).pipe(res);
      } else {
        if (!upstreamAlreadyEncoded && upstreamRes.headers["content-length"]) {
          outHeaders["content-length"] = upstreamRes.headers["content-length"];
        }
        res.writeHead(upstreamRes.statusCode || 502, outHeaders);
        res.flushHeaders?.();
        upstreamRes.pipe(res);
      }
    }
  );

  upstreamReq.setNoDelay?.(true);
  upstreamReq.setTimeout(120000, () => {
    upstreamReq.destroy(new Error("Firestore upstream timeout"));
  });

  upstreamReq.on("error", (err) => {
    activeGzipStream?.destroy();
    if (!res.headersSent) {
      res.status(502).json({ error: "Error conectando con Firestore upstream", details: err?.message || String(err) });
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  res.on("close", () => {
    activeGzipStream?.destroy();
    if (!res.writableEnded) {
      upstreamReq.destroy();
    }
  });

  if (req.method === "GET" || req.method === "HEAD") {
    upstreamReq.end();
  } else {
    req.pipe(upstreamReq);
  }
});

app.use(express.json({ limit: "15mb" }));
app.use(
  "/uploads",
  express.static(path.join(process.cwd(), "uploads"), {
    maxAge: "7d",
    setHeaders: (res) => {
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=604800");
    }
  }),
  (_req: Request, res: Response) => {
    res.status(404).end();
  }
);

// Service Worker y Web Manifest con cabeceras PWA estándar
app.get(["/sw.js", "/service-worker.js"], (req: Request, res: Response) => {
  const reqFilename = req.path.endsWith("service-worker.js") ? "service-worker.js" : "sw.js";
  const distCustom = path.join(process.cwd(), "dist", reqFilename);
  const pubCustom = path.join(process.cwd(), "public", reqFilename);
  const distSw = path.join(process.cwd(), "dist", "sw.js");
  const pubSw = path.join(process.cwd(), "public", "sw.js");
  
  const swPath = fs.existsSync(distCustom) 
    ? distCustom 
    : fs.existsSync(pubCustom) 
    ? pubCustom 
    : fs.existsSync(distSw) 
    ? distSw 
    : pubSw;
  
  if (fs.existsSync(swPath)) {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    res.setHeader("Service-Worker-Allowed", "/");
    return res.sendFile(swPath);
  }
  return res.status(404).send("Service Worker not found");
});

app.get(["/manifest.json", "/manifest.webmanifest"], (_req: Request, res: Response) => {
  const distManifest = path.join(process.cwd(), "dist", "manifest.json");
  const pubManifest = path.join(process.cwd(), "public", "manifest.json");
  const manifestPath = fs.existsSync(distManifest) ? distManifest : pubManifest;

  if (fs.existsSync(manifestPath)) {
    res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.sendFile(manifestPath);
  }
  return res.status(404).send("manifest.json not found");
});

app.get("/api/health", (_req: Request, res: Response) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

app.head("/api/ping", (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.status(200).end();
});

app.get("/api/ping", (_req: Request, res: Response) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.json({ 
    ok: true, 
    serverRegion: "us-east1", 
    transparentProxy: true, 
    timestamp: Date.now() 
  });
});

function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.replace(/^::ffff:/i, "");
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split(".").map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) {
      return true;
    }
    if (lower.startsWith("ff")) return true;
    return false;
  }
  return true;
}

async function assertSafePublicImageUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("URL inválida");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Protocolo no permitido");
  }
  if (parsed.username || parsed.password) {
    throw new Error("Credenciales en URL no permitidas");
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    throw new Error("Host restringido");
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error("Dirección IP privada o reservada no permitida");
    }
  } else {
    const resolved = await dns.lookup(host, { all: true });
    if (!resolved || resolved.length === 0) {
      throw new Error("No se pudo resolver el host");
    }
    for (const entry of resolved) {
      if (isPrivateOrReservedIp(entry.address)) {
        throw new Error("Destino de red privada no permitido");
      }
    }
  }
  return parsed;
}

// Proxy transparente para imágenes o recursos externos bloqueados para Cuba
app.get("/api/proxy-image", async (req: Request, res: Response) => {
  try {
    const rawUrl = req.query.url as string;
    if (!rawUrl || typeof rawUrl !== "string" || rawUrl.length > 2048) {
      return res.status(400).send("URL parameter missing or invalid");
    }

    let currentUrl = await assertSafePublicImageUrl(rawUrl);
    let upstreamRes: globalThis.Response | null = null;

    for (let redirects = 0; redirects < 3; redirects++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 7000);
      try {
        upstreamRes = await fetch(currentUrl.toString(), {
          redirect: "manual",
          signal: controller.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          }
        });
      } finally {
        clearTimeout(timeoutId);
      }

      if (upstreamRes.status >= 300 && upstreamRes.status < 400) {
        const location = upstreamRes.headers.get("location");
        if (!location) break;
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await assertSafePublicImageUrl(nextUrl);
        continue;
      }
      break;
    }

    if (!upstreamRes || !upstreamRes.ok) {
      return res.status(upstreamRes?.status || 502).send("Upstream error");
    }

    const contentType = (upstreamRes.headers.get("content-type") || "").toLowerCase();
    if (!contentType.startsWith("image/") || contentType.includes("svg")) {
      return res.status(415).send("Tipo de recurso no permitido");
    }

    const contentLength = Number(upstreamRes.headers.get("content-length") || 0);
    if (contentLength > 8 * 1024 * 1024) {
      return res.status(413).send("Imagen demasiado grande");
    }

    const arrayBuffer = await upstreamRes.arrayBuffer();
    if (arrayBuffer.byteLength > 8 * 1024 * 1024) {
      return res.status(413).send("Imagen demasiado grande");
    }

    res.setHeader("Content-Type", contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "public, max-age=86400, s-maxage=604800");
    return res.send(Buffer.from(arrayBuffer));
  } catch (err: any) {
    const msg = err?.message || "Proxy error";
    const isClientBlocked =
      msg.includes("URL") ||
      msg.includes("Protocolo") ||
      msg.includes("Host") ||
      msg.includes("privada") ||
      msg.includes("Credenciales");
    return res.status(isClientBlocked ? 400 : 502).send("Proxy error: " + msg);
  }
});

const uploadsDir = path.join(process.cwd(), "uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: { headers: { "User-Agent": "aistudio-build" } }
});

function parseJsonFromText(rawText?: string): any {
  if (!rawText) return {};
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  try {
    return JSON.parse(cleaned);
  } catch (err) {
    const match = cleaned.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (match) {
      return JSON.parse(match[0]);
    }
    throw err;
  }
}

/**
 * Ejecutor con cascada de modelos rápidos conforme a @google/genai:
 * 1. gemini-4-hydrogen (con ThinkingLevel.LOW para latencia mínima en Q&A)
 * 2. gemini-3.1-flash-lite (respaldo ultraligero de alta disponibilidad)
 */
async function generateWithFallback(params: {
  contents: any;
  systemInstruction?: string;
  config?: any;
  timeoutMs?: number;
}) {
  if (!process.env.GEMINI_API_KEY || !process.env.GEMINI_API_KEY.trim()) {
    throw new Error("GEMINI_API_KEY no configurada en este entorno");
  }
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  let lastError: any = null;
  const timeoutMs = params.timeoutMs || 8000;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error(`Timeout de ${timeoutMs}ms para modelo ${model}`)), timeoutMs)
      );

      const activeConfig: any = {
        ...(params.config || {}),
        ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {})
      };
      if (model === 'gemini-4-hydrogen') {
        delete activeConfig.temperature;
        delete activeConfig.topP;
        delete activeConfig.topK;
        if (!activeConfig.thinkingConfig) {
          activeConfig.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
        }
      } else {
        delete activeConfig.thinkingConfig;
      }
      // Si el modelo principal falla y vamos a fallback, omitir tools no soportadas
      if (i > 0 && activeConfig.tools) {
        delete activeConfig.tools;
        delete activeConfig.toolConfig;
      }

      const apiPromise = ai.models.generateContent({
        model,
        contents: params.contents,
        config: activeConfig
      });

      const response: any = await Promise.race([apiPromise, timeoutPromise]);
      if (response && response.text) {
        return response;
      }
    } catch (err: any) {
      console.warn(`[PaTí IA] Modelo ${model} no disponible (${err?.message || err}). Probando siguiente nivel...`);
      lastError = err;
    }
  }
  throw lastError || new Error("Todos los modelos de IA se encuentran temporalmente ocupados.");
}

/**
 * Generador local contextual de respuestas PaTí para contingencias de red / offline
 */
function generateLocalAssistantFallback(
  userMessage: string,
  products: any[] = [],
  storeInfo?: any,
  isAdmin: boolean = false,
  allStores: any[] = []
): string {
  const q = (userMessage || "").toLowerCase();
  const storeName = storeInfo?.name || "nuestra tienda en PaTí";
  const currency = storeInfo?.settings?.enabledCurrencies?.[0] || "CUP";

  // 1. CONSULTAS DE ADMINISTRADOR: ARQUEO Y CIERRE DE CAJA (STRICTLY ADMIN)
  if (isAdmin && (q.includes("arqueo") || q.includes("cierre de caja") || q.includes("cuadre") || q.includes("cuadrar caja"))) {
    return `¡Estimado Administrador! El **Arqueo y Cierre de Caja Diario** en PaTí está diseñado para cuadre perfecto sin discrepancias:

📊 **Pasos en el Panel de Administración (Dashboard)**:
1. Diríjase a la pestaña **"Cierre de Caja"** en su panel administrativo.
2. El sistema totaliza automáticamente los pedidos completados del día desglosados en **${currency}**, divisas y transferencias electrónicas (Transfermóvil / EnZona).
3. Ingrese el conteo físico de efectivo en gaveta: el sistema calcula la diferencia al centavo y emite el balance de auditoría.
4. Puede exportar el reporte consolidado o enviarlo directamente a su registro contable.`;
  }

  // 2. CONSULTAS DE ADMINISTRADOR: ROTACIÓN DE STOCK Y PRODUCTOS LENTOS (STRICTLY ADMIN)
  if (isAdmin && (q.includes("rotación") || q.includes("rotacion") || q.includes("optimizar precios") || q.includes("hueso") || q.includes("lento movimiento"))) {
    return `¡Estimado Administrador! Para acelerar la **Rotación de Stock y Maximizar Rentabilidad**:

⚡ **Estrategias Recomendadas en PaTí**:
1. **Identificar Productos de Lenta Rotación**: Filtre en su inventario artículos con más de 15 días sin movimiento o cercanos a vencimiento.
2. **Promociones y Descuentos Flash**: Cree ofertas temporales o dinámicas 2x1 desde la pestaña **Promociones**, sin perforar nunca el margen de ganancia protegido.
3. **Escalas por Empaque**: Ofrezca bultos o cajas completas con precio especial por volumen para compradores mayoristas o negocios aliados.
4. **Generador de Marketing con IA**: Use la herramienta de redes sociales en su panel para generar textos comerciales persuasivos para WhatsApp y Facebook.`;
  }

  // 3. CONSULTAS SOBRE MARGEN PROTEGIDO O COSTOS INTERNOS
  const asksAboutMarginOrCost = 
    q.includes("margen") || 
    q.includes("costo") || 
    q.includes("ganancia") || 
    q.includes("suelo") || 
    q.includes("piso") ||
    q.includes("cuanto ganas") ||
    q.includes("cuánto ganas") ||
    q.includes("precio de costo") ||
    q.includes("precio costo") ||
    q.includes("margen protegido");

  if (asksAboutMarginOrCost) {
    if (!isAdmin) {
      return `¡Con mucho gusto le oriento, estimado cliente! En ${storeName}, los costos de compra a proveedores y márgenes comerciales son información de gestión contable interna de la administración.

Para nuestros clientes y compradores ofrecemos:
• **Precios Claros y Transparentes**: Mostrados en ${currency} en cada producto del catálogo.
• **Ahorro por Volumen**: Opciones de compra por mayor y empaques completos (cajas, paquetes o sacos) donde a mayor cantidad, menor es el precio por unidad.
• **Compra Inmediata**: Agregue lo que necesite al **Carrito PaTí** (arriba a la derecha) para enviar su pedido por WhatsApp y coordinar su entrega.

¿Desea consultar el precio o las opciones de empaque de algún producto en especial?`;
    }

    return `¡Estimado Administrador! En el ecosistema PaTí, el **Margen de Protección de Ganancias** es la salvaguarda financiera suprema de su negocio:

🛡️ **Reglas Fundamentales del Margen Protegido**:
1. **Tope Legal y Comercial (Hasta 50%)**: El margen se configura hasta un máximo del 50%. Ningún descuento ni escala puede jamás vender por debajo del **Precio Piso Protegido (P_piso)**.
2. **Fórmula de Seguridad**: \`P_piso = Costo / (1 - MargenProtegido%)\`. Si un producto le cuesta $850 CUP y fija un margen de 15%, su precio mínimo inviolable es $1,000 CUP ($150 CUP de ganancia neta garantizada por unidad).
3. **Escalas Decrecientes Seguras**: Al configurar mayoreo, el sistema valida que cada escala de mayor volumen tenga un precio unitario menor que la anterior, pero siempre superior a P_piso.`;
  }

  // 4. PREGUNTA SUGERIDA: PRODUCTOS MÁS VENDIDOS / POPULARES
  if (
    q.includes("más vendidos") || 
    q.includes("mas vendidos") || 
    q.includes("más vendido") || 
    q.includes("vendidos") || 
    q.includes("populares") || 
    q.includes("destacados") || 
    q.includes("lo que más sale") || 
    q.includes("recomendados")
  ) {
    if (products && products.length > 0) {
      const topItems = products.slice(0, 4).map((p: any) => {
        const price = `$${Number(p.price || 0).toLocaleString()} ${p.currency || currency}`;
        const packaging = p.packagingOptions && p.packagingOptions.length > 0
          ? ` • Empaques: ${p.packagingOptions.map((o: any) => o.name).join(", ")}`
          : "";
        return `• **${p.name}** — ${price} (Stock: ${p.stock ?? "Disponible"}${packaging})`;
      }).join("\n");

      return `¡Con mucho gusto! Estos son algunos de los productos más solicitados y con mayor preferencia en ${storeName}: 🌟🛍️

${topItems}

💡 **¿Cómo pedirlos?**:
Puede agregarlos directamente al **Carrito PaTí** (ubicado arriba a la derecha en su pantalla) para enviarlos por WhatsApp y coordinar su entrega inmediata. ¿Le gustaría saber más sobre alguno de ellos?`;
    }

    return `¡En ${storeName} contamos con una excelente selección de productos de alta rotación! 🌟
Consulte las primeras filas de nuestro catálogo para ver los artículos destacados con precios actualizados en ${currency}. Puede agregarlos al **Carrito PaTí** (arriba a la derecha) para pedir por WhatsApp.`;
  }

  // 5. PREGUNTA SUGERIDA: AHORRO POR COMPRAR EN CANTIDAD O EMPAQUES / MAYOREO
  if (
    q.includes("ahorro") || 
    q.includes("cantidad") || 
    q.includes("empaque") || 
    q.includes("empaques") || 
    q.includes("caja") || 
    q.includes("cajas") || 
    q.includes("fardo") || 
    q.includes("mayoreo") || 
    q.includes("mayor") || 
    q.includes("escalas")
  ) {
    const productsWithPackaging = products.filter((p: any) => p.packagingOptions && p.packagingOptions.length > 0);

    let packagingExamples = "";
    if (productsWithPackaging.length > 0) {
      packagingExamples = "\n\n📦 **Ejemplos disponibles en esta tienda**:\n" + productsWithPackaging.slice(0, 3).map((p: any) => {
        const opts = p.packagingOptions.map((o: any) => `${o.name} (${o.quantity} u.)`).join(" / ");
        return `• **${p.name}**: disponible en ${opts}.`;
      }).join("\n");
    }

    return `¡En ${storeName} premiamos su compra en volumen con ahorro directo! 📦🎉

• **Escalas Decrecientes**: Al comprar empaques cerrados (cajas, fardos, paquetes o sacos), el precio por cada unidad baja considerablemente.
• **Precios Claros**: Cada ficha de producto muestra el precio por unidad suelta y la escala con descuento por empaque.
• **Ahorro Familiar o para Negocios**: Ideal para familias que compran el mes completo, cafeterías o comerciantes aliados.${packagingExamples}

Al agregar empaques al **Carrito PaTí** (arriba a la derecha), verá el descuento aplicado automáticamente antes de enviar su pedido a WhatsApp.`;
  }

  // 6. PREGUNTA SUGERIDA: DÓNDE ESTÁ EL CARRITO Y CÓMO PEDIR POR WHATSAPP
  if (
    q.includes("carrito") || 
    q.includes("whatsapp") || 
    q.includes("pedir") || 
    q.includes("ordenar") || 
    q.includes("cómo comprar") || 
    q.includes("como comprar") || 
    q.includes("pasos")
  ) {
    return `¡Comprar en ${storeName} es fácil, seguro y sin registros complicados! 🛒✨

📍 **¿Dónde está el Carrito PaTí?**:
El carrito se encuentra siempre visible en la **esquina superior derecha** de la cabecera (con el medallón dorado de PaTí y el monto acumulado). En teléfonos móviles también lo tiene disponible en la barra inferior.

📲 **Pasos para realizar su pedido en 3 minutos**:
1. Explore el catálogo y toque **"Agregar al Carrito"** en los productos o empaques deseados.
2. Toque el **Carrito PaTí (arriba a la derecha)** para revisar su selección, cantidades y calcular el flete con su dirección.
3. Presione el botón verde **"Confirmar Pedido por WhatsApp"**: se abrirá su WhatsApp con la orden ya redactada y desglosada para que el comerciante le despache de inmediato.`;
  }

  // 7. PREGUNTA SUGERIDA: FORMAS DE PAGO ACEPTADAS
  if (
    q.includes("forma de pago") || 
    q.includes("formas de pago") || 
    q.includes("métodos de pago") || 
    q.includes("metodos de pago") || 
    q.includes("pago") || 
    q.includes("pagos") || 
    q.includes("transfermovil") || 
    q.includes("transfermóvil") || 
    q.includes("enzona") || 
    q.includes("zelle") || 
    q.includes("efectivo") || 
    q.includes("moneda") || 
    q.includes("cup") || 
    q.includes("mlc")
  ) {
    const methods = storeInfo?.settings?.activePaymentMethods?.join(", ") || "Efectivo contra entrega, Transfermóvil, EnZona y Zelle";
    return `En ${storeName} aceptamos las siguientes vías de pago para su total tranquilidad: 💳💵

• **Transferencia electrónica cubana**: Transfermóvil y EnZona (recibe el número de tarjeta al coordinar por WhatsApp).
• **Efectivo contra entrega**: Paga directamente al mensajero cuando reciba sus productos en mano.
• **Monedas habilitadas**: Pesos Cubanos (${currency}) y divisas (MLC/USD según disponibilidad).
• **Vías activas en tienda**: ${methods}.

Al confirmar su compra en el Carrito PaTí, usted elige el método que prefiera antes de enviar el pedido.`;
  }

  // 8. PREGUNTA SUGERIDA: ENTREGA A DOMICILIO Y FLETES
  if (
    q.includes("entrega") || 
    q.includes("domicilio") || 
    q.includes("flete") || 
    q.includes("fletes") || 
    q.includes("envio") || 
    q.includes("envío") || 
    q.includes("envíos") || 
    q.includes("mensajería") || 
    q.includes("mensajero") || 
    q.includes("reparto")
  ) {
    return `¡Contamos con servicio de mensajería y entrega a domicilio rápida! 🛵💨

📍 **¿Cómo funciona el cálculo del flete?**:
1. En el **Carrito PaTí** (arriba a la derecha), ingrese su municipio y dirección.
2. El sistema calcula la distancia real en kilómetros desde ${storeName} hasta su destino y aplica la tarifa correspondiente.
3. El costo del flete se suma de forma transparente a su cuenta para que no haya sorpresas.
4. Al confirmar por WhatsApp, el vendedor le notificará el tiempo estimado de entrega y los datos del mensajero.`;
  }

  // 8B. PLANIFICADOR DE COMPRAS, COMBOS FAMILIARES Y COMIDAS (PARA CLIENTES)
  const isMealOrBundleRequest =
    q.includes("combo") ||
    q.includes("comida") ||
    q.includes("domingo") ||
    q.includes("almuerzo") ||
    q.includes("cena") ||
    q.includes("desayuno") ||
    q.includes("personas") ||
    q.includes("familia") ||
    q.includes("armar") ||
    q.includes("ármame") ||
    q.includes("sugiéreme") ||
    q.includes("sugiereme") ||
    q.includes("aseo") ||
    q.includes("limpieza") ||
    q.includes("canasta") ||
    q.includes("despensa");

  if (!isAdmin && isMealOrBundleRequest && products.length > 0) {
    const inStock = products.filter((p: any) => (p.stock || 0) > 0);
    const wantsAseo = q.includes("aseo") || q.includes("limpieza") || q.includes("hogar");
    const peopleMatch = q.match(/(\d+)\s*persona/);
    const peopleCount = peopleMatch ? Math.max(1, Math.min(12, parseInt(peopleMatch[1], 10))) : 4;

    const selected: { product: any; qty: number }[] = [];
    const pickMatch = (regex: RegExp, qty: number) => {
      const found = inStock.find((p: any) => !selected.some((s) => s.product.id === p.id) && regex.test(`${p.name} ${p.category}`.toLowerCase()));
      if (found) {
        selected.push({ product: found, qty: Math.min(qty, Math.max(1, found.stock)) });
      }
    };

    if (wantsAseo) {
      pickMatch(/(detergente|jabón|jabon|aseo|limpieza)/, peopleCount >= 4 ? 2 : 1);
      pickMatch(/(papel|higiene|crema|pasta dental|cloro)/, 2);
      pickMatch(/(aceite|arroz|frijol)/, 1);
    } else {
      pickMatch(/(pollo|cerdo|picadillo|carne|cárnico)/, peopleCount >= 4 ? 2 : 1);
      pickMatch(/arroz/, peopleCount >= 4 ? 2 : 1);
      pickMatch(/(frijol|grano)/, 1);
      pickMatch(/aceite/, 1);
      pickMatch(/(refresco|tukola|bebida|jugo|cerveza|malta)/, peopleCount >= 4 ? 4 : 2);
    }

    if (selected.length === 0) {
      inStock.slice(0, 3).forEach((p: any) => selected.push({ product: p, qty: 1 }));
    }

    if (selected.length > 0) {
      const lines = selected
        .map(({ product, qty }) => `• **${qty}x ${product.name}** — $${(Number(product.price || 0) * qty).toLocaleString()} ${product.currency || currency}`)
        .join('\n');
      const bundleMarker = `[ADD_BUNDLE:${selected.map((s) => `${s.product.id}:${s.qty}`).join(',')}]`;

      return `¡Con mucho gusto te armo esta selección práctica con inventario disponible en **${storeName}**! 🧺✨\n\n${lines}\n\nPuedes agregar todo este combo directo a tu carrito con el botón de abajo y ajustar las cantidades antes de confirmar por WhatsApp.\n${bundleMarker}`;
    }
  }

  // 9. BÚSQUEDA DE PRODUCTO POR NOMBRE O CATEGORÍA
  const matchingProducts = products.filter((p: any) => {
    const name = (p.name || "").toLowerCase();
    const cat = (p.category || "").toLowerCase();
    const words = q.split(/\s+/).filter((w: string) => w.length > 2);
    return words.some((w: string) => name.includes(w) || cat.includes(w));
  });

  if (matchingProducts.length > 0) {
    const topMatches = matchingProducts.slice(0, 4).map((p: any) => {
      const priceText = `$${Number(p.price || 0).toLocaleString()} ${p.currency || currency}`;
      const stockText = p.stock > 0 ? `Stock: ${p.stock} u.` : "Bajo pedido";
      return `• **${p.name}** — ${priceText} (${stockText})`;
    }).join("\n");

    return `¡Encontré estos artículos en el catálogo de ${storeName} que coinciden con su consulta! 🎉

${topMatches}

Puede agregarlos directamente al **Carrito PaTí** (arriba a la derecha) para pedir por WhatsApp. ¿Desea consultar detalles de empaque o mayoreo?`;
  }

  // 9B. CONSULTAS SOBRE TIENDAS ACTIVAS, PROVINCIAS O LOGÍSTICA EN CUBA
  const asksStoresOrCoverage =
    q.includes("tienda") ||
    q.includes("tiendas") ||
    q.includes("provincia") ||
    q.includes("villa clara") ||
    q.includes("sagua") ||
    q.includes("habana") ||
    q.includes("camagüey") ||
    q.includes("camaguey") ||
    q.includes("logística") ||
    q.includes("logistica") ||
    q.includes("cobertura") ||
    q.includes("plaza") ||
    q.includes("sucursal");

  if (asksStoresOrCoverage && allStores && allStores.length > 0) {
    const storesBullets = allStores.map((st: any) => {
      const loc = [st.location?.municipality, st.location?.province].filter(Boolean).join(", ") || "Cuba";
      const deliveryNote = st.settings?.homeDeliveryEnabled === false ? "Recogida en tienda" : "Envío a domicilio y recogida";
      return `• **${st.name}** (${loc}) — ${deliveryNote}`;
    }).join("\n");

    return `En **PaTí Plaza Digital** operamos actualmente con **${allStores.length} comercio(s) activo(s)** y logística local en cada zona:\n\n${storesBullets}\n\nPuede explorar cualquiera de estas tiendas desde la Plaza Central o indicarme qué producto busca en su municipio.`;
  }

  // 10. RESPUESTA DE BIENVENIDA Y ORIENTACIÓN
  return `¡Hola! Es un placer atenderle. Soy **PaTí**, su Asistente Virtual Oficial en ${storeName}. 🇨🇺✨

Puedo colaborarle de inmediato con:
• 🛍️ **Más Vendidos**: Pregunte por los productos destacados del día.
• 📦 **Ahorro por Empaque**: Escalas con descuento por compras al por mayor.
• 🛒 **Carrito PaTí**: Ubicado arriba a la derecha para enviar su orden a WhatsApp.
• 💳 **Formas de Pago**: Efectivo, Transfermóvil, EnZona y monedas disponibles.
• 🛵 **Envíos a Domicilio**: Cálculo de fletes transparentes por distancia.

¿En qué producto o consulta le puedo asesorar?`;
}

const ALLOWED_UPLOAD_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

app.post("/api/upload", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const { filename, base64 } = req.body || {};
    if (typeof base64 !== "string" || typeof filename !== "string" || !base64 || !filename) {
      return res.status(400).json({ error: "Datos de carga incompletos." });
    }

    const mimeMatch = base64.match(/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i);
    if (base64.startsWith("data:") && !mimeMatch) {
      return res.status(400).json({ error: "Formato de imagen no permitido." });
    }

    const base64Data = base64.replace(/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,/i, "");
    const buffer = Buffer.from(base64Data, "base64");
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      return res.status(400).json({ error: "Tamaño de imagen inválido (máx 5 MB)." });
    }

    const rawExt = path.extname(filename).toLowerCase();
    const inferredExt = mimeMatch ? `.${mimeMatch[1].toLowerCase()}` : ".png";
    const ext = ALLOWED_UPLOAD_EXTENSIONS.has(rawExt)
      ? rawExt
      : ALLOWED_UPLOAD_EXTENSIONS.has(inferredExt)
      ? inferredExt
      : "";
    if (!ext) {
      return res.status(400).json({ error: "Extensión de imagen no permitida." });
    }

    const baseName = path
      .basename(filename, path.extname(filename))
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 80) || "img";
    const uniqueFilename = `${baseName}_${Date.now()}${ext}`;
    const resolvedUploadsRoot = path.resolve(uploadsDir);
    const filePath = path.resolve(resolvedUploadsRoot, uniqueFilename);
    if (!filePath.startsWith(resolvedUploadsRoot + path.sep)) {
      return res.status(400).json({ error: "Ruta de archivo inválida." });
    }

    fs.writeFileSync(filePath, buffer);
    res.json({ url: `/uploads/${uniqueFilename}` });
  } catch (error: any) {
    console.error("Error al procesar subida física de imagen:", error);
    res.status(500).json({ error: "Fallo al subir la imagen física al servidor." });
  }
});

// Endpoints de persistencia de Tiendas y Catálogos para multi-dispositivo y soporte offline/online
app.get("/api/stores", async (_req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const stores = getAllServerStores();
    res.json(stores);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener tiendas" });
  }
});

app.get("/api/stores/reviews-summary", async (_req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.json(getAllServerReviewsSummary());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener resumen de reseñas" });
  }
});

app.get("/api/stores/deleted-ids", (_req: Request, res: Response) => {
  try {
    res.json(getDeletedServerStoreIds());
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener tiendas eliminadas" });
  }
});

app.get("/api/stores/:slugOrId", async (req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const store = getServerStoreBySlugOrId(req.params.slugOrId);
    if (!store) {
      return res.status(404).json({ error: "Tienda no encontrada" });
    }
    res.json(store);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener la tienda" });
  }
});

app.post("/api/stores", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const storeData = req.body;
    if (!storeData || typeof storeData !== "object" || (!storeData.id && !storeData.slug)) {
      return res.status(400).json({ error: "Datos de tienda requeridos." });
    }

    await syncServerDatabaseFromFirestore(false);
    const lookupKey = String(storeData.id || storeData.slug);
    const existingStore = getServerStoreBySlugOrId(lookupKey);

    if (existingStore) {
      if (!authUser.isPlatformAdmin && existingStore.ownerId !== authUser.uid) {
        return res.status(403).json({ error: "No tienes permiso para modificar esta tienda." });
      }
      const isPlatformBlocked =
        !authUser.isPlatformAdmin &&
        (existingStore.status === "suspended" || existingStore.status === "disabled");

      const safeStorePayload = authUser.isPlatformAdmin
        ? storeData
        : {
            ...storeData,
            ownerId: existingStore.ownerId,
            status: existingStore.status,
            active: isPlatformBlocked
              ? false
              : storeData.active !== undefined
              ? Boolean(storeData.active)
              : existingStore.active,
            launchedAt:
              storeData.launchedAt !== undefined
                ? storeData.launchedAt
                : existingStore.launchedAt ?? null,
            isVerified: existingStore.isVerified,
            featured: existingStore.featured,
            commissionRate: existingStore.commissionRate,
            subscriptionPlan: existingStore.subscriptionPlan,
            subscriptionStatus: existingStore.subscriptionStatus,
            subscriptionCycle: existingStore.subscriptionCycle,
            subscriptionPriceCUP: existingStore.subscriptionPriceCUP,
            subscriptionPriceUSD: existingStore.subscriptionPriceUSD,
            subscriptionStartedAt: existingStore.subscriptionStartedAt,
            subscriptionExpiresAt: existingStore.subscriptionExpiresAt,
            subscriptionHistory: existingStore.subscriptionHistory,
            planGraceUntil: existingStore.planGraceUntil,
            planGraceReason: existingStore.planGraceReason,
            planDiscountPercent: existingStore.planDiscountPercent,
            planConcessionNote: existingStore.planConcessionNote,
            settledCommissionCUP: existingStore.settledCommissionCUP,
            settledCommissionMLC: existingStore.settledCommissionMLC,
            commissionWaivedCUP: existingStore.commissionWaivedCUP,
            commissionGraceUntil: existingStore.commissionGraceUntil,
            commissionAgreementNote: existingStore.commissionAgreementNote,
            commissionMaxDays: existingStore.commissionMaxDays,
            commissionAlertThresholdCUP: existingStore.commissionAlertThresholdCUP,
            commissionHistory: existingStore.commissionHistory,
          };
      const saved = saveServerStore(safeStorePayload);
      return res.json(saved);
    }

    const safeNewStore = authUser.isPlatformAdmin
      ? storeData
      : {
          ...storeData,
          ownerId: authUser.uid,
          status: "active",
          active: storeData.active === true,
          launchedAt: storeData.active === true ? storeData.launchedAt || Date.now() : null,
          isVerified: false,
          featured: false,
          subscriptionPlan: "trial",
          subscriptionStatus: "trial",
        };
    const saved = saveServerStore(safeNewStore);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al guardar la tienda" });
  }
});

// Lanzamiento controlado al mercado o pausa de visibilidad pública por el administrador de la tienda
app.post("/api/stores/:storeId/launch", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }
    if (!authUser.isPlatformAdmin && existingStore.ownerId !== authUser.uid) {
      return res.status(403).json({ error: "No tienes permiso para controlar el lanzamiento de esta tienda." });
    }

    if (!authUser.isPlatformAdmin && (existingStore.status === "suspended" || existingStore.status === "disabled")) {
      return res.status(403).json({
        error: "La tienda está suspendida o inhabilitada por la plataforma y no puede lanzarse al mercado.",
      });
    }

    const rawAction = String(req.body?.action || "launch").toLowerCase();
    const action: "launch" | "pause" = rawAction === "pause" ? "pause" : "launch";
    const now = Date.now();

    const updatedStore = saveServerStore({
      ...existingStore,
      active: action === "launch",
      launchedAt: existingStore.launchedAt || now,
      updatedAt: now,
    });

    return res.json({ success: true, action, store: updatedStore });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al actualizar el lanzamiento de la tienda" });
  }
});

// Reporte de pago de suscripción SaaS por parte del comercio (Transfermóvil / EnZona / Zelle)
app.post("/api/stores/:storeId/subscription-report", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }
    if (!authUser.isPlatformAdmin && existingStore.ownerId !== authUser.uid) {
      return res.status(403).json({ error: "No tienes permiso para reportar pagos de esta tienda." });
    }

    const { planId, cycle, method, reference, notes } = req.body || {};
    const validPlanIds: Array<Exclude<SaasPlanId, "trial">> = ["fundador", "estandar", "pro", "diaspora"];
    const validCycles: SaasBillingCycle[] = ["monthly", "annual"];
    const validMethods: SaasPaymentMethod[] = ["transfermovil", "enzona", "zelle", "cash"];

    if (!validPlanIds.includes(planId)) {
      return res.status(400).json({ error: "Plan seleccionado inválido." });
    }
    if (!validCycles.includes(cycle)) {
      return res.status(400).json({ error: "Ciclo de facturación inválido." });
    }
    if (!validMethods.includes(method)) {
      return res.status(400).json({ error: "Método de pago inválido." });
    }

    const platformSettings = getServerPlatformSettings();
    const fundadorOffer = getFundadorOfferStatus(platformSettings?.saasPlanPricing);
    const alreadyFounder = isStoreFounderMember(existingStore);
    let billedPlanId: Exclude<SaasPlanId, "trial"> = planId;

    if (planId === "fundador" && !fundadorOffer.isAvailable) {
      if (alreadyFounder) {
        // Las tiendas que eligieron Plan Fundador mantienen su actualización pagando tarifa de Plan Estándar
        billedPlanId = "estandar";
      } else {
        return res.status(400).json({
          error: `La oferta por tiempo limitado del Plan Fundador finalizó el ${fundadorOffer.endsAtDateStr}. Selecciona Plan Estándar o Plan Pro + IA.`,
        });
      }
    }

    const cleanRef = String(reference || "").trim();
    if (cleanRef.length < 3 || cleanRef.length > 120) {
      return res.status(400).json({ error: "Ingresa un número de transacción o comprobante válido (mínimo 3 caracteres)." });
    }
    const cleanNotes = notes ? String(notes).trim().slice(0, 400) : "";

    const pricing = computeSaasPlanAmount(
      billedPlanId,
      cycle,
      platformSettings?.saasPlanPricing,
      existingStore.planDiscountPercent
    );
    const pendingRecord = {
      planId: billedPlanId,
      cycle: cycle as SaasBillingCycle,
      method: method as SaasPaymentMethod,
      reference: cleanRef,
      amountCUP: pricing.priceCUP,
      amountUSD: pricing.priceUSD,
      currency: pricing.plan.primaryCurrency,
      notes: cleanNotes,
      reportedAt: Date.now(),
      reportedBy: authUser.email || authUser.uid,
    };

    const updatedStore = saveServerStore({
      ...existingStore,
      subscriptionPaymentPending: pendingRecord,
      subscriptionStatus:
        existingStore.subscriptionStatus === "active" && (existingStore.subscriptionExpiresAt || 0) > Date.now()
          ? "active"
          : "pending_verification",
      updatedAt: Date.now(),
    });

    return res.json({ success: true, store: updatedStore, pending: pendingRecord });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al registrar comprobante de suscripción" });
  }
});

// Verificación o asignación administrativa de plan SaaS (solo administrador de plataforma)
app.post("/api/stores/:storeId/subscription-verify", async (req: Request, res: Response) => {
  try {
    const adminUser = await requirePlatformAdmin(req, res);
    if (!adminUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }

    const { action, planId: rawPlanId, cycle: rawCycle, durationDays: rawDuration, notes } = req.body || {};
    if (action !== "approve" && action !== "reject" && action !== "assign") {
      return res.status(400).json({ error: "Acción inválida (usa approve, reject o assign)." });
    }

    const now = Date.now();
    const pending = existingStore.subscriptionPaymentPending;
    const prevHistory = Array.isArray(existingStore.subscriptionHistory) ? existingStore.subscriptionHistory : [];
    const cleanNotes = notes ? String(notes).trim().slice(0, 400) : "";

    if (action === "reject") {
      const targetPlan = (pending?.planId || existingStore.subscriptionPlan || "trial") as SaasPlanId;
      const targetCycle = (pending?.cycle || existingStore.subscriptionCycle || "monthly") as SaasBillingCycle;
      const hasValidActivePaid =
        existingStore.subscriptionPlan &&
        existingStore.subscriptionPlan !== "trial" &&
        (existingStore.subscriptionExpiresAt || 0) > now;

      const historyEntry = {
        id: `sub-${now}`,
        action: "rejected" as const,
        planId: targetPlan,
        cycle: targetCycle,
        method: pending?.method,
        reference: pending?.reference,
        amountCUP: pending?.amountCUP,
        amountUSD: pending?.amountUSD,
        notes: cleanNotes || "Comprobante rechazado / no conciliado",
        verifiedBy: adminUser.email || adminUser.uid,
        verifiedAt: now,
      };

      const updatedStore = saveServerStore({
        ...existingStore,
        subscriptionPaymentPending: null,
        subscriptionStatus: hasValidActivePaid ? "active" : existingStore.isTrial ? "trial" : "past_due",
        subscriptionHistory: [historyEntry, ...prevHistory].slice(0, 30),
        updatedAt: now,
      });
      return res.json({ success: true, store: updatedStore });
    }

    const validPlans: SaasPlanId[] = ["trial", "fundador", "estandar", "pro", "diaspora"];
    const requestedPlan: SaasPlanId = validPlans.includes(rawPlanId)
      ? rawPlanId
      : (pending?.planId || existingStore.subscriptionPlan || "estandar");
    const chosenCycle: SaasBillingCycle =
      rawCycle === "annual" || rawCycle === "monthly"
        ? rawCycle
        : (pending?.cycle || existingStore.subscriptionCycle || "monthly");

    const platformSettings = getServerPlatformSettings();
    const fundadorOffer = getFundadorOfferStatus(platformSettings?.saasPlanPricing);
    const alreadyFounder = isStoreFounderMember(existingStore);
    // Si la oferta Fundador ya terminó y una tienda Fundador está renovando/actualizando, pasa a tarifa Estándar conservando el bono Pro+IA de 3 meses
    const chosenPlan: SaasPlanId =
      requestedPlan === "fundador" && !fundadorOffer.isAvailable && alreadyFounder && action !== "assign"
        ? "estandar"
        : requestedPlan;

    const pricing = computeSaasPlanAmount(
      chosenPlan,
      chosenCycle,
      platformSettings?.saasPlanPricing,
      existingStore.planDiscountPercent
    );
    const requestedDays = Number(rawDuration);
    const effectiveDays =
      Number.isFinite(requestedDays) && requestedDays >= 1 && requestedDays <= 730
        ? Math.round(requestedDays)
        : chosenPlan === "trial"
        ? 14
        : pricing.durationDays;

    const currentExpiry = Number(existingStore.subscriptionExpiresAt || 0);
    const isContinuingPaid =
      chosenPlan !== "trial" &&
      (existingStore.subscriptionPlan === chosenPlan || (alreadyFounder && chosenPlan === "estandar")) &&
      currentExpiry > now;
    const baseStart = isContinuingPaid ? currentExpiry : now;
    const nextExpiry = baseStart + effectiveDays * 24 * 60 * 60 * 1000;

    const becomesOrRemainsFounder = chosenPlan === "fundador" || alreadyFounder;
    const computedBonusEnd = addCalendarMonths(
      fundadorOffer.offerEnabled ? fundadorOffer.endsAt : Math.min(now, fundadorOffer.endsAt),
      fundadorOffer.bonusMonths
    );
    const nextFounderBonusEndsAt = becomesOrRemainsFounder
      ? existingStore.founderProBonusEndsAt
        ? Math.max(existingStore.founderProBonusEndsAt, computedBonusEnd)
        : computedBonusEnd
      : existingStore.founderProBonusEndsAt;

    const historyEntry = {
      id: `sub-${now}`,
      action: action === "approve" ? ("approved" as const) : ("assigned" as const),
      planId: chosenPlan,
      cycle: chosenCycle,
      method: pending?.method || (action === "assign" ? "admin" : undefined),
      reference: pending?.reference,
      amountCUP: pending?.amountCUP ?? pricing.priceCUP,
      amountUSD: pending?.amountUSD ?? pricing.priceUSD,
      durationDays: effectiveDays,
      notes: cleanNotes || pending?.notes || "",
      verifiedBy: adminUser.email || adminUser.uid,
      verifiedAt: now,
    };

    const isTrialPlan = chosenPlan === "trial";
    const updatedStore = saveServerStore({
      ...existingStore,
      isTrial: isTrialPlan,
      trialEndsAt: isTrialPlan ? nextExpiry : existingStore.trialEndsAt,
      subscriptionPlan: chosenPlan,
      subscriptionStatus: isTrialPlan ? "trial" : "active",
      subscriptionCycle: chosenCycle,
      subscriptionPriceCUP: pricing.priceCUP,
      subscriptionPriceUSD: pricing.priceUSD,
      subscriptionStartedAt: existingStore.subscriptionStartedAt || now,
      subscriptionExpiresAt: nextExpiry,
      planGraceUntil: !isTrialPlan && action === "approve" ? null : existingStore.planGraceUntil,
      planGraceReason: !isTrialPlan && action === "approve" ? "" : existingStore.planGraceReason,
      founderLegacy: becomesOrRemainsFounder ? true : Boolean(existingStore.founderLegacy),
      founderEnrolledAt: becomesOrRemainsFounder ? (existingStore.founderEnrolledAt || now) : existingStore.founderEnrolledAt,
      founderProBonusEndsAt: nextFounderBonusEndsAt,
      subscriptionPaymentPending: null,
      subscriptionHistory: [historyEntry, ...prevHistory].slice(0, 30),
      updatedAt: now,
    });

    return res.json({ success: true, store: updatedStore });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al verificar suscripción de tienda" });
  }
});

// Envío de alerta de vencimiento de suscripción por WhatsApp o SMS (con pasarela Twilio opcional)
app.post("/api/stores/:storeId/subscription-alert", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }

    if (!authUser.isPlatformAdmin && existingStore.ownerId !== authUser.uid) {
      return res.status(403).json({ error: "No tienes permiso para enviar alertas de esta tienda." });
    }

    const rawChannel = String(req.body?.channel || "whatsapp").toLowerCase();
    const channel: "whatsapp" | "sms" = rawChannel === "sms" ? "sms" : "whatsapp";
    const platformSettings = getServerPlatformSettings();
    const originUrl = resolveRequestOrigin(req);
    const alertPayloads = buildSubscriptionExpiryAlertPayloads({
      store: existingStore,
      platformSettings,
      originUrl,
    });

    let deliveredViaGateway = false;
    let gatewayError: string | undefined;

    const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const twilioSmsFrom = process.env.TWILIO_FROM_NUMBER?.trim();
    const twilioWhatsappFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();

    if (twilioSid && twilioToken && alertPayloads.recipientPhone) {
      try {
        if (channel === "sms" && twilioSmsFrom) {
          const params = new URLSearchParams({
            From: twilioSmsFrom,
            To: alertPayloads.recipientPhone,
            Body: alertPayloads.smsMessage,
          });
          const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params.toString(),
          });
          if (resp.ok) {
            deliveredViaGateway = true;
          } else {
            gatewayError = `Twilio SMS HTTP ${resp.status}`;
          }
        } else if (channel === "whatsapp" && twilioWhatsappFrom) {
          const fromAddr = twilioWhatsappFrom.startsWith("whatsapp:")
            ? twilioWhatsappFrom
            : `whatsapp:${twilioWhatsappFrom}`;
          const params = new URLSearchParams({
            From: fromAddr,
            To: `whatsapp:${alertPayloads.recipientPhone}`,
            Body: alertPayloads.whatsappMessage,
          });
          const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params.toString(),
          });
          if (resp.ok) {
            deliveredViaGateway = true;
          } else {
            gatewayError = `Twilio WhatsApp HTTP ${resp.status}`;
          }
        }
      } catch (gwErr: any) {
        gatewayError = gwErr?.message || "Gateway error";
      }
    }

    const now = Date.now();
    const updatedStore = saveServerStore({
      ...existingStore,
      lastExpiryAlertAt: now,
      lastExpiryAlertChannel: channel,
      updatedAt: now,
    });

    return res.json({
      success: true,
      deliveredViaGateway,
      gatewayError,
      channel,
      recipientPhone: alertPayloads.recipientPhone,
      whatsappMessage: alertPayloads.whatsappMessage,
      smsMessage: alertPayloads.smsMessage,
      whatsappUrl: alertPayloads.whatsappUrl,
      smsUrl: alertPayloads.smsUrl,
      renewUrl: alertPayloads.renewUrl,
      store: updatedStore,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al preparar alerta de vencimiento" });
  }
});

// Conceder facilidades / prórroga de gracia / descuento especial en plan SaaS (solo administrador de plataforma)
app.post("/api/stores/:storeId/plan-concession", async (req: Request, res: Response) => {
  try {
    const adminUser = await requirePlatformAdmin(req, res);
    if (!adminUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }

    const { graceDays, graceReason, clearGrace, discountPercent, concessionNote } = req.body || {};
    const now = Date.now();
    const prevHistory = Array.isArray(existingStore.subscriptionHistory) ? existingStore.subscriptionHistory : [];

    let nextGraceUntil = existingStore.planGraceUntil ?? null;
    let nextGraceReason = existingStore.planGraceReason || "";

    if (clearGrace === true) {
      nextGraceUntil = null;
      nextGraceReason = "";
    } else if (graceDays !== undefined && graceDays !== null && graceDays !== "") {
      const parsedDays = Number(graceDays);
      if (!Number.isFinite(parsedDays) || parsedDays < 0 || parsedDays > 90) {
        return res.status(400).json({ error: "Los días de prórroga deben estar entre 0 y 90." });
      }
      if (parsedDays === 0) {
        nextGraceUntil = null;
        nextGraceReason = "";
      } else {
        const currentExp = Number(existingStore.subscriptionExpiresAt || existingStore.trialEndsAt || 0);
        const baseTime = Math.max(now, currentExp);
        nextGraceUntil = baseTime + Math.round(parsedDays) * 24 * 60 * 60 * 1000;
        nextGraceReason = graceReason ? String(graceReason).trim().slice(0, 300) : "Prórroga administrativa otorgada";
      }
    } else if (graceReason !== undefined) {
      nextGraceReason = String(graceReason || "").trim().slice(0, 300);
    }

    let nextDiscount = Number(existingStore.planDiscountPercent || 0);
    if (discountPercent !== undefined && discountPercent !== null && discountPercent !== "") {
      const parsedDiscount = Number(discountPercent);
      if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 100) {
        return res.status(400).json({ error: "El descuento de plan debe estar entre 0% y 100%." });
      }
      nextDiscount = Math.round(parsedDiscount);
    }

    const nextConcessionNote =
      concessionNote !== undefined
        ? String(concessionNote || "").trim().slice(0, 400)
        : existingStore.planConcessionNote || "";

    const notesParts = [
      nextGraceUntil ? `Prórroga hasta ${new Date(nextGraceUntil).toLocaleDateString("es-CU")}` : clearGrace ? "Prórroga retirada" : "",
      nextDiscount > 0 ? `Descuento ${nextDiscount}%` : "",
      nextGraceReason ? `Motivo: ${nextGraceReason}` : "",
      nextConcessionNote ? `Acuerdo: ${nextConcessionNote}` : "",
    ].filter(Boolean);

    const historyEntry = {
      id: `sub-conc-${now}`,
      action: "concession" as const,
      planId: (existingStore.subscriptionPlan || "trial") as SaasPlanId,
      cycle: (existingStore.subscriptionCycle || "monthly") as SaasBillingCycle,
      durationDays: Number(graceDays) > 0 ? Math.round(Number(graceDays)) : undefined,
      notes: notesParts.join(" · ") || "Actualización de facilidades SaaS",
      verifiedBy: adminUser.email || adminUser.uid,
      verifiedAt: now,
    };

    const updatedStore = saveServerStore({
      ...existingStore,
      planGraceUntil: nextGraceUntil,
      planGraceReason: nextGraceReason,
      planDiscountPercent: nextDiscount,
      planConcessionNote: nextConcessionNote,
      subscriptionHistory: [historyEntry, ...prevHistory].slice(0, 30),
      updatedAt: now,
    });

    return res.json({ success: true, store: updatedStore });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al guardar facilidad de suscripción" });
  }
});

// Reporte de pago / abono de comisiones por parte del propietario de la tienda
app.post("/api/stores/:storeId/commission-report", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }
    if (!authUser.isPlatformAdmin && existingStore.ownerId !== authUser.uid) {
      return res.status(403).json({ error: "No tienes permiso para reportar comisiones de esta tienda." });
    }

    const { amountCUP, method, reference, notes } = req.body || {};
    const parsedAmount = Math.round(Number(amountCUP));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return res.status(400).json({ error: "Ingresa un monto válido en CUP mayor a 0." });
    }
    const validMethods: SaasPaymentMethod[] = ["transfermovil", "enzona", "zelle", "cash"];
    if (!validMethods.includes(method)) {
      return res.status(400).json({ error: "Método de pago inválido." });
    }
    const cleanRef = String(reference || "").trim();
    if (cleanRef.length < 3 || cleanRef.length > 120) {
      return res.status(400).json({ error: "Ingresa un número de transacción o comprobante válido (mínimo 3 caracteres)." });
    }
    const cleanNotes = notes ? String(notes).trim().slice(0, 400) : "";

    const now = Date.now();
    const pendingRecord = {
      amountCUP: parsedAmount,
      method: method as SaasPaymentMethod,
      reference: cleanRef,
      notes: cleanNotes,
      reportedAt: now,
      reportedBy: authUser.email || authUser.uid,
    };

    const updatedStore = saveServerStore({
      ...existingStore,
      commissionPaymentPending: pendingRecord,
      updatedAt: now,
    });

    return res.json({ success: true, store: updatedStore, pending: pendingRecord });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al registrar reporte de comisión" });
  }
});

// Verificación administrativa, abono directo o facilidades de comisión (condonación / prórroga)
app.post("/api/stores/:storeId/commission-verify", async (req: Request, res: Response) => {
  try {
    const adminUser = await requirePlatformAdmin(req, res);
    if (!adminUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }

    const {
      action,
      amountCUP,
      method,
      reference,
      notes,
      waiveAddCUP,
      graceDays,
      clearGrace,
      agreementNote,
      commissionMaxDays,
      commissionAlertThresholdCUP,
    } = req.body || {};

    if (!["approve", "reject", "settle", "concession"].includes(action)) {
      return res.status(400).json({ error: "Acción inválida (usa approve, reject, settle o concession)." });
    }

    const now = Date.now();
    const pending = existingStore.commissionPaymentPending;
    const prevHistory = Array.isArray(existingStore.commissionHistory) ? existingStore.commissionHistory : [];
    const cleanNotes = notes ? String(notes).trim().slice(0, 400) : "";
    const actor = adminUser.email || adminUser.uid;

    if (action === "reject") {
      const historyEntry = {
        id: `comm-${now}`,
        action: "rejected" as const,
        amountCUP: pending?.amountCUP,
        method: pending?.method,
        reference: pending?.reference,
        notes: cleanNotes || "Comprobante de comisión rechazado / no conciliado",
        recordedBy: actor,
        recordedAt: now,
      };
      const updatedStore = saveServerStore({
        ...existingStore,
        commissionPaymentPending: null,
        commissionHistory: [historyEntry, ...prevHistory].slice(0, 30),
        updatedAt: now,
      });
      return res.json({ success: true, store: updatedStore, entry: historyEntry });
    }

    if (action === "approve" || action === "settle") {
      const effectiveAmount = Math.round(
        Number(amountCUP !== undefined && amountCUP !== null && amountCUP !== "" ? amountCUP : pending?.amountCUP || 0)
      );
      if (!Number.isFinite(effectiveAmount) || effectiveAmount <= 0) {
        return res.status(400).json({ error: "Monto de liquidación inválido." });
      }
      const nextSettledCUP = Number(existingStore.settledCommissionCUP || 0) + effectiveAmount;
      const usedMethod = method || pending?.method || "admin";
      const usedRef = reference ? String(reference).trim().slice(0, 120) : pending?.reference || "";

      const historyEntry = {
        id: `comm-${now}`,
        action: action === "approve" ? ("approved" as const) : ("settled" as const),
        amountCUP: effectiveAmount,
        method: usedMethod,
        reference: usedRef,
        notes: cleanNotes || pending?.notes || (action === "approve" ? "Pago reportado verificado" : "Cobro directo registrado"),
        recordedBy: actor,
        recordedAt: now,
      };

      const updatedStore = saveServerStore({
        ...existingStore,
        settledCommissionCUP: nextSettledCUP,
        lastSettlementDate: now,
        lastSettlementNotes: historyEntry.notes,
        commissionPaymentPending: action === "approve" ? null : existingStore.commissionPaymentPending,
        commissionHistory: [historyEntry, ...prevHistory].slice(0, 30),
        updatedAt: now,
      });
      return res.json({ success: true, store: updatedStore, entry: historyEntry });
    }

    // action === "concession": bonificación/condonación y/o prórroga/acuerdo de pago de comisiones
    const addWaive = Math.max(0, Math.round(Number(waiveAddCUP || 0)));
    const nextWaivedCUP = Number(existingStore.commissionWaivedCUP || 0) + addWaive;

    let nextGraceUntil = existingStore.commissionGraceUntil ?? null;
    if (clearGrace === true) {
      nextGraceUntil = null;
    } else if (graceDays !== undefined && graceDays !== null && graceDays !== "") {
      const parsedDays = Number(graceDays);
      if (!Number.isFinite(parsedDays) || parsedDays < 0 || parsedDays > 180) {
        return res.status(400).json({ error: "Los días de prórroga de comisión deben estar entre 0 y 180." });
      }
      nextGraceUntil = parsedDays === 0 ? null : now + Math.round(parsedDays) * 24 * 60 * 60 * 1000;
    }

    const nextAgreement =
      agreementNote !== undefined
        ? String(agreementNote || "").trim().slice(0, 400)
        : existingStore.commissionAgreementNote || "";

    let nextMaxDays = existingStore.commissionMaxDays ?? null;
    let maxDaysChangedNote = "";
    if (commissionMaxDays !== undefined) {
      if (commissionMaxDays === null || commissionMaxDays === "") {
        nextMaxDays = null;
        maxDaysChangedNote = "Plazo máx. restaurado a valor global";
      } else {
        const parsedMaxDays = Number(commissionMaxDays);
        if (!Number.isFinite(parsedMaxDays) || parsedMaxDays < 1 || parsedMaxDays > 180) {
          return res.status(400).json({ error: "El plazo máximo de pago de comisiones debe estar entre 1 y 180 días." });
        }
        nextMaxDays = Math.round(parsedMaxDays);
        maxDaysChangedNote = `Plazo máx. ${nextMaxDays}d`;
      }
    }

    let nextThresholdCUP = existingStore.commissionAlertThresholdCUP ?? null;
    let thresholdChangedNote = "";
    if (commissionAlertThresholdCUP !== undefined) {
      if (commissionAlertThresholdCUP === null || commissionAlertThresholdCUP === "") {
        nextThresholdCUP = null;
        thresholdChangedNote = "Umbral CUP restaurado a valor global";
      } else {
        const parsedThreshold = Number(commissionAlertThresholdCUP);
        if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0 || parsedThreshold > 100000000) {
          return res.status(400).json({ error: "El monto umbral en CUP debe ser mayor o igual a 0." });
        }
        nextThresholdCUP = Math.round(parsedThreshold);
        thresholdChangedNote = `Umbral $${nextThresholdCUP.toLocaleString()} CUP`;
      }
    }

    const summaryNotes = [
      addWaive > 0 ? `Condonado $${addWaive.toLocaleString()} CUP` : "",
      nextGraceUntil ? `Prórroga hasta ${new Date(nextGraceUntil).toLocaleDateString("es-CU")}` : clearGrace ? "Prórroga retirada" : "",
      maxDaysChangedNote,
      thresholdChangedNote,
      nextAgreement || cleanNotes,
    ].filter(Boolean).join(" · ");

    const historyEntry = {
      id: `comm-${now}`,
      action: addWaive > 0 ? ("waived" as const) : ("concession" as const),
      amountCUP: addWaive > 0 ? addWaive : undefined,
      notes: summaryNotes || "Reglas / facilidades de comisión actualizadas",
      graceUntil: nextGraceUntil,
      recordedBy: actor,
      recordedAt: now,
    };

    const updatedStore = saveServerStore({
      ...existingStore,
      commissionWaivedCUP: nextWaivedCUP,
      commissionGraceUntil: nextGraceUntil,
      commissionAgreementNote: nextAgreement,
      commissionMaxDays: nextMaxDays,
      commissionAlertThresholdCUP: nextThresholdCUP,
      commissionHistory: [historyEntry, ...prevHistory].slice(0, 30),
      updatedAt: now,
    });
    return res.json({ success: true, store: updatedStore, entry: historyEntry });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al gestionar comisiones" });
  }
});

// Envío de alerta de cobro de comisiones por WhatsApp o SMS (con pasarela Twilio opcional)
app.post("/api/stores/:storeId/commission-alert", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    await syncServerDatabaseFromFirestore(false);
    const existingStore = getServerStoreBySlugOrId(req.params.storeId);
    if (!existingStore) {
      return res.status(404).json({ error: "Tienda no encontrada." });
    }
    if (!authUser.isPlatformAdmin && existingStore.ownerId !== authUser.uid) {
      return res.status(403).json({ error: "No tienes permiso para enviar alertas de esta tienda." });
    }

    const rawChannel = String(req.body?.channel || "whatsapp").toLowerCase();
    const channel: "whatsapp" | "sms" = rawChannel === "sms" ? "sms" : "whatsapp";
    const totalSalesCUP = Number(req.body?.totalSalesCUP || 0);
    const ordersCount = Number(req.body?.ordersCount || 0);
    const commissionCUP = Number(req.body?.commissionCUP || 0);
    const settledCUP = Number(req.body?.settledCUP ?? existingStore.settledCommissionCUP ?? 0);
    const waivedCUP = Number(req.body?.waivedCUP ?? existingStore.commissionWaivedCUP ?? 0);
    const pendingCUP = Math.max(0, Number(req.body?.pendingCUP ?? commissionCUP - settledCUP - waivedCUP));

    const platformSettings = getServerPlatformSettings();
    const originUrl = resolveRequestOrigin(req);
    const alertPayloads = buildCommissionAlertPayloads({
      store: existingStore,
      totalSalesCUP,
      ordersCount,
      commissionCUP,
      settledCUP,
      waivedCUP,
      pendingCUP,
      platformSettings,
      originUrl,
    });

    let deliveredViaGateway = false;
    let gatewayError: string | undefined;

    const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
    const twilioSmsFrom = process.env.TWILIO_FROM_NUMBER?.trim();
    const twilioWhatsappFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();

    if (twilioSid && twilioToken && alertPayloads.recipientPhone) {
      try {
        if (channel === "sms" && twilioSmsFrom) {
          const params = new URLSearchParams({
            From: twilioSmsFrom,
            To: alertPayloads.recipientPhone,
            Body: alertPayloads.smsMessage,
          });
          const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params.toString(),
          });
          if (resp.ok) deliveredViaGateway = true;
          else gatewayError = `Twilio SMS HTTP ${resp.status}`;
        } else if (channel === "whatsapp" && twilioWhatsappFrom) {
          const fromAddr = twilioWhatsappFrom.startsWith("whatsapp:")
            ? twilioWhatsappFrom
            : `whatsapp:${twilioWhatsappFrom}`;
          const params = new URLSearchParams({
            From: fromAddr,
            To: `whatsapp:${alertPayloads.recipientPhone}`,
            Body: alertPayloads.whatsappMessage,
          });
          const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`, {
            method: "POST",
            headers: {
              Authorization: `Basic ${Buffer.from(`${twilioSid}:${twilioToken}`).toString("base64")}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: params.toString(),
          });
          if (resp.ok) deliveredViaGateway = true;
          else gatewayError = `Twilio WhatsApp HTTP ${resp.status}`;
        }
      } catch (gwErr: any) {
        gatewayError = gwErr?.message || "Gateway error";
      }
    }

    const now = Date.now();
    const updatedStore = saveServerStore({
      ...existingStore,
      lastCommissionAlertAt: now,
      lastCommissionAlertChannel: channel,
      updatedAt: now,
    });

    return res.json({
      success: true,
      deliveredViaGateway,
      gatewayError,
      channel,
      recipientPhone: alertPayloads.recipientPhone,
      whatsappMessage: alertPayloads.whatsappMessage,
      smsMessage: alertPayloads.smsMessage,
      whatsappUrl: alertPayloads.whatsappUrl,
      smsUrl: alertPayloads.smsUrl,
      paymentUrl: alertPayloads.paymentUrl,
      store: updatedStore,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err?.message || "Error al preparar alerta de comisión" });
  }
});

app.delete("/api/stores/:slugOrId", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const altSlug = (req.query.slug as string) || req.body?.slug || undefined;
    await syncServerDatabaseFromFirestore(false);
    const existingStore =
      getServerStoreBySlugOrId(req.params.slugOrId) ||
      (altSlug ? getServerStoreBySlugOrId(altSlug) : null);

    if (!authUser.isPlatformAdmin) {
      if (!existingStore || existingStore.ownerId !== authUser.uid) {
        return res.status(403).json({ error: "No tienes permiso para eliminar esta tienda." });
      }
    }

    const result = deleteServerStore(req.params.slugOrId, altSlug);
    res.json({ success: true, ...result });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al eliminar la tienda" });
  }
});

// Platform Settings Persistence
app.get("/api/platform-settings", async (_req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const settings = { ...(getServerPlatformSettings() || {}) };
    const isExistingUpload = (val: unknown) => {
      if (typeof val !== "string" || !val.startsWith("/uploads/")) return true;
      const fileName = path.basename(val.split("?")[0]);
      if (!fileName) return false;
      return fs.existsSync(path.join(uploadsDir, fileName));
    };
    if (settings.logo && !isExistingUpload(settings.logo)) {
      settings.logo = "/assets/aistudio/logo_PaTi_7fc268d3.png";
    }
    if (settings.storeImage && !isExistingUpload(settings.storeImage)) {
      settings.storeImage = "";
    }
    res.json(settings);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener configuración de la plataforma" });
  }
});

app.post("/api/platform-settings", async (req: Request, res: Response) => {
  try {
    const adminUser = await requirePlatformAdmin(req, res);
    if (!adminUser) return;

    const incoming = req.body;
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return res.status(400).json({ error: "Datos inválidos" });
    }
    const sanitizedIncoming: Record<string, any> = {
      ...incoming,
      ...(incoming.saasPlanPricing !== undefined
        ? { saasPlanPricing: normalizeSaasPlanPricingOverrides(incoming.saasPlanPricing) }
        : {}),
    };
    if (incoming.defaultCommissionMaxDays !== undefined) {
      const parsedDays = Number(incoming.defaultCommissionMaxDays);
      sanitizedIncoming.defaultCommissionMaxDays = Number.isFinite(parsedDays)
        ? Math.max(1, Math.min(180, Math.round(parsedDays)))
        : 10;
    }
    if (incoming.defaultCommissionAlertThresholdCUP !== undefined) {
      const parsedThreshold = Number(incoming.defaultCommissionAlertThresholdCUP);
      sanitizedIncoming.defaultCommissionAlertThresholdCUP = Number.isFinite(parsedThreshold)
        ? Math.max(0, Math.round(parsedThreshold))
        : 1000;
    }
    const saved = saveServerPlatformSettings(sanitizedIncoming);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al guardar configuración de la plataforma" });
  }
});

function sanitizeProductForPublicCatalog(prod: any) {
  if (!prod) return prod;
  // Garantiza que costo y márgenes protegidos nunca se expongan al cliente final en el catálogo
  const {
    cost,
    baseCost,
    consignmentAgreedCost,
    protectedMargin,
    minProfitMargin,
    targetProfitMargin,
    customMarginEnabled,
    marginCalculationMode,
    ...publicFields
  } = prod;

  if (Array.isArray(publicFields.packagingOptions)) {
    publicFields.packagingOptions = publicFields.packagingOptions.map((pack: any) => {
      const { targetProfitMargin: _pm, margin: _m, profitPerPackage: _ppp, ...safePack } = pack || {};
      return safePack;
    });
  }

  if (Array.isArray(publicFields.wholesaleTiers)) {
    publicFields.wholesaleTiers = publicFields.wholesaleTiers.map((tier: any) => {
      const { margin: _tm, profitPerUnit: _tppu, ...safeTier } = tier || {};
      return safeTier;
    });
  }

  return publicFields;
}

app.get("/api/stores/:storeId/products", async (req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const products = getServerProducts(req.params.storeId);
    const scope = req.query.scope as string;
    if (scope === "admin") {
      const authUser = await verifyOptionalFirebaseAuth(req);
      const storeObj = getServerStoreBySlugOrId(req.params.storeId);
      const canViewAdminData = Boolean(
        authUser &&
          authUser.emailVerified &&
          (authUser.isPlatformAdmin || (storeObj && storeObj.ownerId === authUser.uid))
      );
      if (canViewAdminData) {
        return res.json(products);
      }
    }
    // Por defecto sanitizar costos y márgenes internos para proteger datos confidenciales del vendedor
    return res.json(products.map(sanitizeProductForPublicCatalog));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener productos" });
  }
});

app.post("/api/stores/:storeId/products", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const { products } = req.body || {};
    if (!Array.isArray(products)) {
      return res.status(400).json({ error: "Se requiere una lista de productos." });
    }

    await syncServerDatabaseFromFirestore(false);
    const storeObj = getServerStoreBySlugOrId(req.params.storeId);
    if (!authUser.isPlatformAdmin && (!storeObj || storeObj.ownerId !== authUser.uid)) {
      return res.status(403).json({ error: "No tienes permiso para modificar los productos de esta tienda." });
    }

    if (!authUser.isPlatformAdmin && storeObj) {
      const intakeAccess = getStoreInventoryIntakeAccess(
        storeObj,
        false,
        getServerPlatformSettings()?.saasPlanPricing
      );
      if (!intakeAccess.allowed) {
        const existingProducts = getServerProducts(req.params.storeId);
        const existingById = new Map(existingProducts.map((p) => [p.id, p]));
        const hasNewProductOrStockIncrease = products.some((inc: any) => {
          if (!inc || !inc.id) return true;
          const prev = existingById.get(inc.id);
          if (!prev) return true;
          return Number(inc.stock || 0) > Number(prev.stock || 0);
        });
        if (hasNewProductOrStockIncrease) {
          return res.status(403).json({
            error: intakeAccess.reason,
            code: "PLAN_EXPIRED_INVENTORY_LOCKED",
          });
        }
      }
    }

    saveServerProducts(req.params.storeId, products);
    res.json({ success: true, count: products.length });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al guardar productos" });
  }
});

app.post("/api/stores/:storeId/decrement-stock", async (req: Request, res: Response) => {
  try {
    const { items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0 || items.length > 100) {
      return res.status(400).json({ error: "Lista de artículos inválida." });
    }
    const updatedCount = decrementServerProductStock(req.params.storeId, items);
    res.json({ success: true, updatedCount });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al actualizar stock" });
  }
});

app.get("/api/stores/:storeId/categories", async (req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const categories = getServerCategories(req.params.storeId);
    res.json(categories);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener categorías" });
  }
});

app.post("/api/stores/:storeId/categories", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const { categories } = req.body || {};
    if (!Array.isArray(categories)) {
      return res.status(400).json({ error: "Se requiere una lista de categorías." });
    }

    await syncServerDatabaseFromFirestore(false);
    const storeObj = getServerStoreBySlugOrId(req.params.storeId);
    if (!authUser.isPlatformAdmin && (!storeObj || storeObj.ownerId !== authUser.uid)) {
      return res.status(403).json({ error: "No tienes permiso para modificar categorías de esta tienda." });
    }

    saveServerCategories(req.params.storeId, categories);
    res.json({ success: true, count: categories.length });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al guardar categorías" });
  }
});

// Endpoints de Reseñas y Valoraciones para Tiendas
app.get("/api/stores/:storeId/reviews", async (req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const storeObj = getServerStoreBySlugOrId(req.params.storeId);
    const reviews = getServerReviews(req.params.storeId, storeObj?.slug);
    res.json(reviews);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener reseñas de la tienda" });
  }
});

app.post("/api/stores/:storeId/reviews", (req: Request, res: Response) => {
  try {
    const reviewData = req.body;
    if (!reviewData || typeof reviewData !== "object" || !reviewData.comment) {
      return res.status(400).json({ error: "Comentario requerido para la reseña." });
    }
    const { storeResponse: _sr, reply: _r, replyText: _rt, ...safeReviewData } = reviewData;
    const saved = saveServerReview(req.params.storeId, safeReviewData);
    res.json(saved);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al guardar la reseña" });
  }
});

app.post("/api/stores/:storeId/reviews/:reviewId/reply", async (req: Request, res: Response) => {
  try {
    const authUser = await requireFirebaseAuth(req, res);
    if (!authUser) return;

    const { replyText } = req.body || {};
    if (!replyText || typeof replyText !== "string") {
      return res.status(400).json({ error: "Texto de respuesta requerido." });
    }

    await syncServerDatabaseFromFirestore(false);
    const storeObj = getServerStoreBySlugOrId(req.params.storeId);
    if (!authUser.isPlatformAdmin && (!storeObj || storeObj.ownerId !== authUser.uid)) {
      return res.status(403).json({ error: "No tienes permiso para responder reseñas de esta tienda." });
    }

    const ok = replyServerReview(req.params.storeId, req.params.reviewId, replyText);
    res.json({ success: ok });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al responder reseña" });
  }
});

// Catálogo completo del mercado para navegación transparente en Cuba y modo sin conexión
app.get("/api/market-products", async (_req: Request, res: Response) => {
  try {
    await syncServerDatabaseFromFirestore(true);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    const prods = getAllServerMarketProducts();
    res.json(prods.map(sanitizeProductForPublicCatalog));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Error al obtener productos globales" });
  }
});

app.post("/api/gemini/inventory-analysis", async (req: Request, res: Response) => {
  try {
    const { inventory, storeId } = req.body;
    if (!inventory || !Array.isArray(inventory)) {
      return res.status(400).json({ error: "No hay productos para analizar." });
    }
    const prompt = `
      Actúa como un experto consultor de negocios cubano, jocoso pero profesional. 
      Analiza el inventario de esta tienda específica (ID: ${storeId || "Tienda Local"}):
      
      ${JSON.stringify(inventory)}
      
      Tu tarea es:
      1. Identificar productos con poco stock (menos de 10) y avisar que hay que recargar para no perder ventas.
      2. Identificar productos próximos a vencer y sugerir ofertas específicas.
      3. Dar un consejo estratégico para maximizar ganancias en ESTA tienda, considerando los márgenes.
      4. Menciona algo sobre la importancia de las escalas de mayoreo si ves que hay productos caros.
      5. Terminar con una frase cubana pegajosa y motivadora.
      
      Escribe de forma clara, con puntos y una actitud positiva, dirigiéndote al dueño del negocio.
    `;
    const response = await generateWithFallback({
      contents: [{ parts: [{ text: prompt }] }]
    });
    res.json({ analysis: response.text });
  } catch (error: any) {
    console.error("Error en IA Analysis:", error);
    res.status(500).json({ error: error?.message || "Ocurrió un error al consultar a la IA." });
  }
});

async function verifyStoreAiSubscription(req: Request, res: Response, rawStoreId?: string | null): Promise<boolean> {
  const authUser = await requireFirebaseAuth(req, res);
  if (!authUser) return false;
  if (authUser.isPlatformAdmin) return true;

  if (!rawStoreId) {
    res.status(400).json({ error: "Identificador de tienda requerido para usar el Asistente IA." });
    return false;
  }

  await syncServerDatabaseFromFirestore(true);
  const storeObj = getServerStoreBySlugOrId(String(rawStoreId));
  if (!storeObj) {
    res.status(404).json({ error: "Tienda no encontrada." });
    return false;
  }

  if (storeObj.ownerId && storeObj.ownerId !== authUser.uid) {
    res.status(403).json({ error: "No tienes permiso para usar la IA en esta tienda." });
    return false;
  }

  const platformSettings = getServerPlatformSettings();
  const access = getPlanFeatureAccess(storeObj, "ai_assistant", false, platformSettings?.saasPlanPricing);
  if (!access.allowed) {
    res.status(403).json({
      error: access.reason || "El Asistente IA requiere Plan Pro + IA, Plan Diáspora o Plan Fundador activo.",
      requiredPlanId: access.requiredPlanId,
    });
    return false;
  }
  return true;
}

app.post("/api/gemini/suggest-wholesale-prices", async (req: Request, res: Response) => {
  try {
    const { storeId, productData, tiers } = req.body;
    if (!(await verifyStoreAiSubscription(req, res, storeId))) return;
    if (!productData || !tiers || !Array.isArray(tiers)) {
      return res.status(400).json({ error: "Datos incompletos para el análisis." });
    }
    const cost = Number(productData.cost) || 0;
    const basePrice = Number(productData.price) || 0;
    const currency = productData.currency || "CUP";
    const marginPercent = Number(productData.margin) || 70;
    const individualWholesaleTiers = productData.individualWholesaleTiers || [];
    const packagingName = productData.packagingName || "Embalaje";
    const packagingQuantity = Number(productData.packagingQuantity) || 1;
    const baseLowestWholesale = individualWholesaleTiers.length > 0
      ? Math.min(...individualWholesaleTiers.map((t: any) => Number(t.pricePerUnit) || basePrice))
      : basePrice;

    const prompt = `
      Actúa como un experto consultor de pricing financiero y estratega de negocios en el mercado cubano del peso (CUP) y divisas.
      
      Debes evaluar de manera estricta el siguiente MODELO FINANCIERO DE MARGEN PROTEGIDO CON COLCHÓN y generar los precios de escalas ideales.
      
      IMPORTANTE: Debes tener en cuenta el precio de costo, el precio minorista regular, y las escalas de mayoreo de las UNIDADES INDIVIDUALES (si existen), de modo que el precio sugerido por unidad dentro de este formato de empaque/embalaje por mayor sea lógicamente igual o menor al precio de mayoreo de las unidades sueltas. No tiene sentido que comprar empaques enteros ofrezca un precio unitario superior al precio de mayoreo de las unidades sueltas.

      Datos del Producto de Base:
      - Nombre: ${productData.name}
      - Costo Unitario de la Unidad Individual (C): ${cost} ${currency}
      - Precio de Venta Minorista de la Unidad Individual (P): ${basePrice} ${currency}
      
      Datos del Formato de Empaque (${packagingName}):
      - Cantidad de unidades individuales por paquete: ${packagingQuantity} unidades.
      - Margen de Ganancia Protegido Deseado para este Formato: ${marginPercent}% (Esto significa que el ${marginPercent}% de la diferencia entre el precio tope P y el costo C debe quedar estrictamente protegido como ganancia mínima bajo cualquier descuento comercial. El resto (${100 - marginPercent}%) representa el presupuesto máximo absoluto para descuentos).

      Escalas de Mayoreo configuradas para la Unidad Individual (suelta):
      ${individualWholesaleTiers.length > 0 ? individualWholesaleTiers.map((t: any, i: number) => `- Escala suelta ${i + 1}: A partir de ${t.minPackages} unidades individuales, el precio es ${t.pricePerUnit} ${currency} por unidad.`).join("\n") : "- Sin escalas de mayoreo configuradas para individuales sueltas."}

      REGLAS MATEMÁTICAS INVIOLABLES DEL MODELO:
      1. Diferencia Bruta (D) = P - C = ${basePrice - cost} ${currency}
      2. Ganancia Mínima Protegida (G_prot) = D * (${marginPercent} / 100) = ${(basePrice - cost) * (marginPercent / 100)} ${currency}
      3. Presupuesto Máximo de Descuento (B_desc) = D - G_prot = ${(basePrice - cost) * (1 - marginPercent / 100)} ${currency}
      4. Los descuentos acumulativos deben de ser de números ENTEROS (sin centavos), ideal para el flujo de caja del CUP cubano.
      5. Colchón de Escalas (+2): Se debe dejar espacio para incrementar empaques o escalas con AL MENOS 2 niveles de escala adicionales sin perforar el margen de ganancia protegido G_prot.
         - Si tienes N escalas activas solicitadas, el total de niveles virtuales a proyectar es N + 2.
         - El descuento acumulativo estricto del nivel N + 2 no puede superar el Presupuesto Máximo de Descuento (B_desc).
         - Si el presupuesto B_desc (entero) es menor a N + 2, la cantidad de escalas solicitadas es MATHEMATICALLY IMPOSSIBLE de cumplir por el modelo cubano. En ese caso, debes reducir y proponer automáticamente la cantidad máxima de escalas que sí garanticen el modelo: N_proporuesto = max(1, entero(B_desc) - 2).
      6. COHERENCIA DE MAYOREO POR ENVASE:
         - El precio sugerido "pricePerUnit" representa el precio de una unidad individual DENTRO del empaque (no el precio total de la caja).
         - El "pricePerUnit" calculado para cada escala de empaques MUST BE estrictamente menor o igual al menor de los precios de mayoreo individuales (${baseLowestWholesale} ${currency}). Tiene que ser más barato (o al menos igual de barato) comprar por embalaje completo que comprar unidades sueltas con descuento de mayoreo.

      Escalas de Volumen de Empaque Solicitadas originalmente (N = ${tiers.length} escalas de ${packagingName}):
      ${tiers.map((t: any, i: number) => `- Escala ${i + 1}: A partir de ${t.minPackages} empaques (${packagingName})`).join("\n")}

      Tu tarea es:
      1. Evaluar si la cantidad de escalas solicitadas (${tiers.length}) permite el correcto cumplimiento del modelo y coherencia de mayoreo individual.
      2. Si la cantidad de escalas es inviable o si el precio baseLowestWholesale limita demasiado el margen, REDUCE y propone la cantidad máxima de escalas viables (N_propuesto).
      3. Calcular los precios unitarios sugeridos (precios de venta individuales dentro del formato de empaque entero) para cada una de las escalas resultantes.
         - Los precios deben de decrecer estrictamente (cada nivel superior compra más volumen y tiene mayor descuento y menor precio unitario).
         - El "pricePerUnit" acumulado en el mayor nivel no debe ser inferior a (Costo + Ganancia Mínima Protegida).
      4. Justifica de manera jocosa, cubana, ingeniosa pero altamente matemática al usuario el resultado, el porqué de la cantidad de niveles y cómo cuidamos su dinero frente a acaparadores o revendedores en Cuba.
 
      Responde EXCLUSIVAMENTE en formato JSON con la siguiente estructura (sin bloques de código Markdown, sin adornos):
      {
        "suggestedTiers": [
          {
            "minPackages": number,
            "pricePerUnit": number,
            "reasoning": "string"
          }
        ],
        "originalCount": ${tiers.length},
        "proposedCount": number,
        "isAdjusted": boolean,
        "cubanExplanation": "string"
      }
    `;

    const response = await generateWithFallback({
      contents: [{ parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json" }
    });

    let data = parseJsonFromText(response.text);
    if (data && Array.isArray(data.suggestedTiers)) {
      let forcedAdjustCount = 0;
      data.suggestedTiers = data.suggestedTiers.map((t: any) => {
        if (typeof t.pricePerUnit === "number") {
          if (t.pricePerUnit > baseLowestWholesale) {
            t.pricePerUnit = baseLowestWholesale;
            forcedAdjustCount++;
            t.reasoning = (t.reasoning || "") + ` (Precio unitario limitado a ${baseLowestWholesale} ${currency} para no superar el precio por mayor del producto individual).`;
          }
        }
        return t;
      });
      if (forcedAdjustCount > 0) {
        data.isAdjusted = true;
        data.cubanExplanation = (data.cubanExplanation || "") + `\n\n[Nota de PaTí: Ajustamos ${forcedAdjustCount} escala(s) automáticamente para que no superaran las de tus unidades sueltas (${baseLowestWholesale} ${currency}). ¡Cuidando cada peso de tu negocio, asere!]`;
      }
    }
    res.json(data);
  } catch (error: any) {
    console.error("Error en Wholesale Suggestion:", error);
    res.status(500).json({ error: error?.message || "Ocurrió un error al consultar a la IA." });
  }
});

app.post("/api/gemini/chat", async (req: Request, res: Response) => {
  let effectiveIsAdmin = false;
  try {
    await syncServerDatabaseFromFirestore(true);
    const { userMessage, products, chatHistory, storeInfo, isAdmin = false, knownStores = [] } = req.body;
    const authUser = await verifyOptionalFirebaseAuth(req);
    const storeRecord = storeInfo?.id ? getServerStoreBySlugOrId(String(storeInfo.id)) : null;
    effectiveIsAdmin = Boolean(
      isAdmin &&
        authUser &&
        authUser.emailVerified &&
        (authUser.isPlatformAdmin || (storeRecord && storeRecord.ownerId === authUser.uid))
    );
    const deletedSet = new Set(
      (getDeletedServerStoreIds().deletedStoreIds || []).map((v) => String(v).toLowerCase().trim())
    );
    const mergedStoresMap = new Map<string, any>();
    getAllServerStores()
      .filter((s) => s && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled')
      .forEach((s) => mergedStoresMap.set(s.id, s));

    if (Array.isArray(knownStores)) {
      knownStores.forEach((ks: any) => {
        if (!ks || !ks.id) return;
        const sid = String(ks.id).toLowerCase().trim();
        const sslug = String(ks.slug || '').toLowerCase().trim();
        if (deletedSet.has(sid) || (sslug && deletedSet.has(sslug))) return;
        if (ks.active === false || ks.status === 'suspended' || ks.status === 'disabled') return;
        if (!mergedStoresMap.has(ks.id)) {
          mergedStoresMap.set(ks.id, ks);
        }
      });
    }

    const allPlatformStores = Array.from(mergedStoresMap.values());
    const storesByProvince: Record<string, any[]> = {};
    allPlatformStores.forEach((st) => {
      const prov = st.location?.province || 'Cuba';
      if (!storesByProvince[prov]) storesByProvince[prov] = [];
      storesByProvince[prov].push(st);
    });

    const allStoresContext = Object.entries(storesByProvince)
      .map(([prov, list]) => {
        const lines = list.map((st) => {
          const muni = st.location?.municipality || '';
          const prodsCount = getServerProducts(st.id).filter((p) => p && p.active !== false).length;
          const deliveryNote = st.settings?.homeDeliveryEnabled === false ? 'Recogida en tienda' : 'Envío a domicilio y recogida';
          return `  • ${st.name} (${muni ? muni + ', ' : ''}${prov}) — ${prodsCount > 0 ? `${prodsCount} productos activos — ` : ''}${deliveryNote} — Enlace: /store/${st.slug || st.id}`;
        }).join("\n");
        return `Provincia ${prov}:\n${lines}`;
      })
      .join("\n");

    const catalogSummary = (products || []).map((p: any, idx: number) => {
      const packagingInfo = p.packagingOptions && p.packagingOptions.length > 0
        ? p.packagingOptions.map((opt: any) => {
            const tiers = opt.wholesaleTiers && opt.wholesaleTiers.length > 0
              ? opt.wholesaleTiers.map((t: any) => `${t.minPackages}+ ${opt.name}s a ${t.pricePerUnit} ${p.currency} c/u`).join(", ")
              : "Sin escalas definidas";
            return `${opt.name} (${opt.quantity} unid.): Escalas [${tiers}]`;
          }).join(" | ")
        : "Solo venta por unidad";
      return `\n${idx + 1}. [id:${p.id}] ${p.name}\n   - Categoría: ${p.category}\n   - Precio Base: ${p.price} ${p.currency}\n   - Stock: ${p.stock} unidades\n   - Opciones Mayoreo: ${packagingInfo}\n   - Descripción: ${p.description || "Calidad garantizada"}`;
    }).join("\n");

    const systemInstruction = effectiveIsAdmin ? `
      Eres "PaTí", el Asistente Virtual Inteligente de Gestión Comercial para Administradores de Tienda en "PaTí Plaza Digital".
      Tu misión es asistir al Administrador del negocio en la configuración de catálogo, estrategias de precios, protección inviolable de margen de ganancias, arqueo y cierre de caja y rentabilidad de su tienda.

      RED DE TIENDAS ACTIVAS EN LA PLAZA POR PROVINCIA (${allPlatformStores.length}):
      ${allStoresContext}

      MARGEN DE PROTECCIÓN DE GANANCIAS (SUELO INVIOLABLE - MODO ADMIN):
      - Explica al administrador cómo funciona la regla inviolable de margen en PaTí:
        1. Ningún descuento ni escala puede perforar el costo de adquisición más el margen protegido.
        2. Fórmula: P_mín = Costo / (1 - MargenProtegido / 100).
        3. En ventas al por mayor, se exige proyectar al menos 2 niveles adicionales de colchón para blindar la rentabilidad del negocio.

      MANUAL DE ADMINISTRACIÓN:
      ${getManualKnowledgePrompt('admin')}
    ` : `
      Eres "PaTí", el Asistente Virtual Inteligente oficial de atención a clientes en "PaTí Plaza Digital".
      Tu misión es brindar un diálogo ameno, cercano, alegre y sumamente profesional, atendiendo al comprador para resolver dudas sobre los productos disponibles, precios, opciones de compra por cantidad, envíos a domicilio, pagos y el uso del Carrito PaTí.

      TONO Y ESTILO:
      - Conversación cordial, amigable y entusiasta con calidez cubana educada, respondiendo de forma directa y concisa.
      - Prefiere texto limpio y bien estructurado en párrafos breves y listas simples sin encabezados ### innecesarios.
      - Si el cliente pregunta por tiendas en una provincia específica (por ejemplo Camagüey, Villa Clara, La Habana u otra) o por cobertura en Cuba, consulta la lista EXACTA DE TIENDAS ACTIVAS POR PROVINCIA abajo y enumera TODAS las tiendas activas encontradas en esa provincia sin omitir ninguna ni decir que no hay tienda activa cuando sí aparece en la lista.

      CONFIDENCIALIDAD ESTRICTA Y PROTECCIÓN DE DATOS INTERNOS (CRÍTICO):
      - Estás atendiendo a un CLIENTE / COMPRADOR en el catálogo público de la tienda.
      - NUNCA reveles información interna confidencial: costos de adquisición, márgenes protegidos, fórmulas de precios ni arqueos internos.
      - Si el cliente pregunta por costos internos o márgenes, responde con amabilidad que esa información es privada de la administración y destaca las escalas de ahorro por empaque.

      UBICACIÓN DEL CARRITO PaTí:
      - El Carrito PaTí está siempre en la esquina superior derecha de la pantalla.

      TODAS LAS TIENDAS ACTIVAS EN PaTí PLAZA DIGITAL POR PROVINCIA (${allPlatformStores.length}):
      ${allStoresContext || "PaTí Plaza Digital con tiendas activas en varias provincias de Cuba."}

      PLANIFICADOR DE COMPRAS Y COMBOS PARA CLIENTES:
      - Si el cliente pide armar una compra, menú o combo, recomienda artículos reales disponibles en el catálogo y termina tu respuesta con:
        [ADD_BUNDLE:ID_PRODUCTO:CANTIDAD,ID_PRODUCTO_2:CANTIDAD_2]

      CONTEXTO DE LA TIENDA ACTUAL:
      ${storeInfo ? `
      - Nombre: "${storeInfo.name}"
      - Descripción: "${storeInfo.settings?.description || "Calidad y confianza"}"
      - Ubicación: ${storeInfo.location?.municipality || "Cuba"}, ${storeInfo.location?.province || ""}, Cuba.
      - Métodos de Pago: ${storeInfo.settings?.activePaymentMethods?.join(", ") || "Efectivo y Transferencia"}.
      - Monedas aceptadas: ${storeInfo.settings?.enabledCurrencies?.join(", ") || "CUP, MLC"}.
      - Teléfono / WhatsApp: ${storeInfo.settings?.whatsappNumber || storeInfo.ownerPhone || "Disponible en el botón de WhatsApp"}
      ` : "Estás en una tienda asociada de PaTí Plaza Digital."}
      
      INFORMACIÓN DEL CATÁLOGO ACTUAL:
      ${catalogSummary}
    `;

    const formattedContents: any[] = [...(chatHistory || [])];
    formattedContents.push({ role: "user", parts: [{ text: userMessage }] });

    const userMsgLower = (userMessage || "").toLowerCase();
    const isNavigationOrCart = 
      userMsgLower.includes("carrito") || 
      userMsgLower.includes("cart") || 
      userMsgLower.includes("whatsapp") || 
      userMsgLower.includes("pedir") || 
      userMsgLower.includes("comprar") || 
      userMsgLower.includes("pago") ||
      userMsgLower.includes("mayoreo") ||
      userMsgLower.includes("vendido");

    const isLocationQuery = 
      !isNavigationOrCart && 
      (userMsgLower.includes("ubicación") || 
      userMsgLower.includes("ubicacion") || 
      userMsgLower.includes("dirección física") || 
      userMsgLower.includes("direccion fisica") || 
      userMsgLower.includes("cómo llegar a la tienda") || 
      userMsgLower.includes("como llegar a la tienda") || 
      userMsgLower.includes("mapa de la tienda"));

    const chatConfig: any = {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }
    };
    if (isLocationQuery && storeInfo?.location?.lat && storeInfo?.location?.lng) {
      chatConfig.tools = [{ googleMaps: {} }];
      chatConfig.toolConfig = {
        retrievalConfig: {
          latLng: {
            latitude: Number(storeInfo.location.lat),
            longitude: Number(storeInfo.location.lng)
          }
        }
      };
    }

    try {
      const response = await generateWithFallback({
        contents: formattedContents,
        systemInstruction,
        config: chatConfig,
        timeoutMs: 8000
      });

      let responseText = response.text || "";
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      if (chunks && Array.isArray(chunks)) {
        const mapLinks: string[] = [];
        chunks.forEach((chunk: any) => {
          if (chunk.maps?.uri) {
            const title = chunk.maps.title || "Ver en Google Maps";
            mapLinks.push(`• [📍 ${title}](${chunk.maps.uri})`);
          }
        });
        if (mapLinks.length > 0) {
          responseText += "\n\n**Ubicaciones verificadas en Google Maps:**\n" + Array.from(new Set(mapLinks)).join("\n");
        }
      }

      res.json({ text: responseText });
    } catch (geminiErr: any) {
      console.warn("[PaTí IA Chat] Conexión remota Gemini no disponible, activando motor local:", geminiErr?.message || geminiErr);
      const fallbackResponse = generateLocalAssistantFallback(userMessage, products, storeInfo, effectiveIsAdmin, allPlatformStores);
      res.json({ text: fallbackResponse });
    }
  } catch (error: any) {
    console.error("Error en Chat Assistant:", error);
    const activeStoresFallback = getAllServerStores().filter(
      (s) => s && s.active !== false && s.status !== 'suspended' && s.status !== 'disabled'
    );
    const fallbackResponse = generateLocalAssistantFallback(req.body?.userMessage || "", req.body?.products || [], req.body?.storeInfo, effectiveIsAdmin, activeStoresFallback);
    res.json({ text: fallbackResponse });
  }
});

app.post("/api/gemini/sales-analytics", async (req: Request, res: Response) => {
  try {
    const { orders, products, storeInfo } = req.body;
    if (!orders || !Array.isArray(orders)) {
      return res.status(400).json({ error: "Se requiere el historial de pedidos para el análisis." });
    }
    const completedOrders = orders.filter((o: any) => o.status !== "cancelled");
    const totalCUP = completedOrders.reduce((acc: number, o: any) => acc + (o.totalCUP || 0), 0);
    const totalMLC = completedOrders.reduce((acc: number, o: any) => acc + (o.totalMLC || 0), 0);
    const productSalesMap: Record<string, { name: string; quantity: number; revenueCUP: number; revenueMLC: number }> = {};

    completedOrders.forEach((o: any) => {
      o.items?.forEach((item: any) => {
        const key = item.productId || item.name;
        if (!productSalesMap[key]) {
          productSalesMap[key] = { name: item.name, quantity: 0, revenueCUP: 0, revenueMLC: 0 };
        }
        productSalesMap[key].quantity += item.quantity || 1;
        if (o.totalCUP > 0) {
          productSalesMap[key].revenueCUP += (item.price || 0) * (item.quantity || 1);
        } else if (o.totalMLC > 0) {
          productSalesMap[key].revenueMLC += (item.price || 0) * (item.quantity || 1);
        }
      });
    });

    const salesSummaryList = Object.values(productSalesMap)
      .sort((a: any, b: any) => b.quantity - a.quantity)
      .slice(0, 15);

    const inventoryList = (products || []).map((p: any) => ({
      name: p.name,
      stock: p.stock ?? 0,
      price: p.price,
      currency: p.currency || "CUP",
      category: p.category,
      cost: p.cost || 0
    }));

    const prompt = `
      Actúa como un Consultor Financiero y Analista de Inteligencia de Mercado de Élite para el Comercio Cubano en la Plaza Digital PaTí.
      Tu objetivo es analizar el historial de ventas y catálogo actual de esta tienda y entregar un diagnóstico estratégico profundo con recomendaciones de inventario y estrategias de marketing proactivas.

      DATOS DE LA TIENDA:
      - Nombre: "${storeInfo?.name || "Tienda Local"}"
      - Total Pedidos Históricos: ${orders.length}
      - Pedidos Completados: ${completedOrders.length}
      - Total Ingresos en CUP: $${totalCUP.toLocaleString()} CUP
      - Total Ingresos en MLC: $${totalMLC.toLocaleString()} MLC

      PRODUCTOS MÁS VENDIDOS:
      ${JSON.stringify(salesSummaryList)}

      CATÁLOGO E INVENTARIO ACTUAL:
      ${JSON.stringify(inventoryList)}

      TAREA:
      Genera un análisis estructurado exclusivamente en formato JSON que incluya:
      1. summary: Un resumen ejecutivo entusiasta y analítico con toque cubano profesional ("asere", "foco comercial").
      2. salesTrends:
         - headline: Título del patrón observado.
         - topProducts: Array de los 3-5 productos clave con su desempeño y por qué se venden tanto.
         - slowMovers: Array de productos con stock estancado o bajas ventas y sugerencia de destrabe.
         - peakInsights: Observación sobre el comportamiento de compra del cliente cubano (ej. preferencia CUP vs MLC, volumen de empaques).
      3. inventoryRecommendations: Array de recomendaciones concretas (mínimo 3):
         - productName: Nombre del producto
         - currentStock: Cantidad en stock o estado
         - status: Uno de ["critical_stockout", "reorder_soon", "overstocked", "healthy"]
         - recommendedAction: Acción específica (ej: "Reordenar 50 unidades urgentemente para evitar pérdida de ventas", "Lanzar rebaja del 15%").
         - urgency: Uno de ["high", "medium", "low"]
      4. proactiveMarketingStrategies: Array de estrategias de marketing aplicables para el mercado cubano (mínimo 3):
         - title: Título atractivo de la campaña
         - description: Explicación de la estrategia
         - targetAudience: Público objetivo (ej. "Compradores al por mayor", "Familias locales", "Compradores en remesas")
         - estimatedImpact: Impacto estimado en ventas (ej. "+25% en rotación")
         - comboIdea: Idea de combo promocional vinculando un producto estrella con uno de lenta rotación.
         - discountSuggestion: Sugerencia de descuento o regalo por volumen.
      5. cubanBusinessAdvice: Un consejo comercial único y motivador para el dueño para aumentar el flujo de caja diario en Cuba.

      Responde ÚNICAMENTE en JSON válido con la siguiente estructura exacta:
      {
        "summary": "string",
        "salesTrends": {
          "headline": "string",
          "topProducts": [
            { "productName": "string", "quantitySold": number, "revenue": "string", "insight": "string" }
          ],
          "slowMovers": [
            { "productName": "string", "currentStock": number, "recommendation": "string" }
          ],
          "peakInsights": "string"
        },
        "inventoryRecommendations": [
          { "productName": "string", "currentStock": number, "status": "string", "recommendedAction": "string", "urgency": "string" }
        ],
        "proactiveMarketingStrategies": [
          { "title": "string", "description": "string", "targetAudience": "string", "estimatedImpact": "string", "comboIdea": "string", "discountSuggestion": "string" }
        ],
        "cubanBusinessAdvice": "string"
      }
    `;

    const response = await generateWithFallback({
      contents: [{ parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json" }
    });
    const analyticsData = parseJsonFromText(response.text);
    res.json(analyticsData);
  } catch (error: any) {
    console.error("Error en Sales Analytics Gemini Route:", error);
    res.status(500).json({ error: error?.message || "Ocurrió un error al analizar las tendencias con Gemini IA." });
  }
});

app.post("/api/gemini/marketing-generator", async (req: Request, res: Response) => {
  try {
    const { storeId, products, channel, tone, storeInfo } = req.body;
    if (!(await verifyStoreAiSubscription(req, res, storeId || storeInfo?.id))) return;
    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: "Se requiere al menos un producto para redactar el texto publicitario." });
    }

    const targetChannel = channel || "whatsapp"; // whatsapp, facebook, telegram, instagram
    const targetTone = tone || "cuban_promo"; // cuban_promo, combo_ahorro, liquidacion_flash, mayoreo

    const prompt = `
      Actúa como el mejor copywriter comercial y estratega de mercadeo en redes para negocios cubanos (MIPYMES y tiendas locales).
      
      DATOS DE LA TIENDA:
      - Nombre: "${storeInfo?.name || "Tienda Criolla"}"
      - Ubicación: ${storeInfo?.location?.municipality || "Cuba"}, ${storeInfo?.location?.province || ""}, Cuba
      - WhatsApp de Pedidos: "${storeInfo?.ownerPhone || "el enlace directo de la tienda"}"
      
      PRODUCTOS A PROMOCIONAR (Especialmente productos de "hueso" / lenta rotación o próximos a vencer):
      ${JSON.stringify(products.map((p: any) => ({
        nombre: p.name,
        precio: `${p.price} ${p.currency || "CUP"}`,
        stock: p.stock,
        categoria: p.category,
        vencimiento: p.expiryDate || "No especificado",
        esHueso: p.isSlowMover || false,
        empaquesMayoreo: p.packagingOptions?.map((opt: any) => `${opt.name} (${opt.quantity} unid)`).join(", ") || "Unidad regular"
      })))}
      
      CANAL DESTINO: ${targetChannel.toUpperCase()}
      ESTILO / ENFOQUE: ${targetTone}
      
      REGLAS DE REDACCIÓN:
      1. Usa lenguaje coloquial cubano sin dejar de ser formal y educado (ej: "¡Oye asere!", "¡Aprovecha que esto vuela!", "¡Llegó la hora de resolver el combo de la semana!"), NUNCA chabacano.
      2. No uses texto plano de nombres de marcas ajenas; enfócate en el beneficio del cliente (precio de oportunidad, ahorro, frescura, garantía de entrega).
      3. Estructura el mensaje con emojis llamativos, listas claras de precios o combos, y un Call To Action (Llamado a la Acción) rotundo para pedir por WhatsApp.
      4. Si el canal es WhatsApp o Telegram, dale formato con negritas (*texto* o **texto**) y viñetas listas para copiar y pegar directamente en grupos o estados.
      5. Si es Facebook o Instagram, incluye hashtags locales relevantes (ej. #Cuba #ComprasCuba #MIPYMESCuba #OfertaDelDia).
      
      Responde ÚNICAMENTE en JSON válido con el siguiente esquema:
      {
        "headline": "Titular llamativo de la campaña",
        "copyText": "Texto completo listo para copiar y publicar en el canal seleccionado",
        "suggestedDiscount": "Recomendación de descuento o regalo por volumen (ej: 10% por 3 unidades o envío gratis)",
        "comboProposal": "Idea de combo relacionando este producto con otro de alta rotación",
        "callToAction": "Mensaje final directo para WhatsApp",
        "recommendedHashtags": ["#Tag1", "#Tag2"]
      }
    `;

    const response = await generateWithFallback({
      contents: [{ parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json" }
    });

    const result = parseJsonFromText(response.text);
    res.json(result);
  } catch (error: any) {
    console.error("Error en Marketing Generator Gemini Route:", error);
    res.status(500).json({ error: error?.message || "Ocurrió un error al generar los textos de marketing." });
  }
});

app.post("/api/gemini/slow-movers-social-copy", async (req: Request, res: Response) => {
  try {
    const { storeId, products, storeInfo, channel, targetAudience, urgencyLevel, customBenefitNote } = req.body;
    if (!(await verifyStoreAiSubscription(req, res, storeId || storeInfo?.id))) return;

    if (!products || !Array.isArray(products) || products.length === 0) {
      return res.status(400).json({ error: "Se requiere al menos un producto con contexto de lento movimiento." });
    }

    const selectedChannel = channel || "whatsapp";
    const audience = targetAudience || "familias";
    const urgency = urgencyLevel || "alta";

    const prompt = `
      Actúa como el estratega de ventas y copywriter comercial #1 para negocios y MIPYMES en Cuba.
      Tu especialidad absoluta es DESBLOQUEAR Y ROTAR PRODUCTOS DE LENTO MOVIMIENTO ("productos de lenta rotación / hueso") mediante ofertas irresistibles de AHORRO POR VOLUMEN.

      CONTEXTO DEL COMERCIO Y MERCADO:
      - Nombre de la Tienda: "${storeInfo?.name || "Tienda Local"}"
      - Ubicación: ${storeInfo?.location || "Cuba"}
      - Teléfono/WhatsApp de Pedidos: "${storeInfo?.ownerPhone || "Enlace directo"}"
      - Moneda de referencia: ${storeInfo?.currency || "CUP"}
      - Público Objetivo Prioritario: ${audience} (ej. familias buscando estirar el presupuesto, revendedores, negocios/cafeterías, o compras colectivas en vaquita).
      - Nivel de Urgencia Comercial: ${urgency} (ej. liquidación rápida de almacén antes de nueva entrada).
      ${customBenefitNote ? `- Beneficio adicional o gancho comercial del dueño: "${customBenefitNote}"` : ""}

      PRODUCTOS DE LENTO MOVIMIENTO Y SU CONTEXTO DE AHORRO POR VOLUMEN:
      ${JSON.stringify(products, null, 2)}

      OBJETIVO DEL COPYWRITING:
      Generar textos persuasivos de alta conversión optimizados para redes sociales, con foco central en EL AHORRO POR VOLUMEN:
      1. Comparar con claridad meridiana el costo de comprar por unidad suelta vs el GRAN AHORRO de comprar por empaque cerrado (caja, bulto, paquete o escalas de mayoreo).
      2. Estimular la psicología de "compra inteligente": que el cliente sienta que está ganando dinero o protegiendo su economía al comprar más cantidad.
      3. Proponer dinámicas cubanas reales: "haz tu vaquita con vecinos o compañeros de trabajo", "aprovecha precio de almacén para tu cafetería o negocio", "ahorra el viaje y asegura el mes".
      4. Adaptar la redacción al formato de cada canal:
         - WHATSAPP: Muy escaneable, con negritas en asteriscos (*palabra*), emojis bien colocados, lista de precios/ahorro y llamada a la acción clara para pedir al WhatsApp.
         - FACEBOOK: Gancho que detenga el scroll (hook), historia/problema del costo de la vida, solución con la oferta por volumen, llamado a comentar o enviar mensaje.
         - TELEGRAM: Formato limpio con viñetas Markdown, precios comparados y botón/enlace de compra.
         - INSTAGRAM: Copy visual, conciso, con llamado a guardar el post y hashtags relevantes.

      Estructura de respuesta EXCLUSIVA en formato JSON válido (sin markdown, sin backticks):
      {
        "headline": "Titular de alto impacto enfocado en el ahorro",
        "hook": "Gancho inicial de 1-2 líneas para captar atención inmediata",
        "copyText": "Texto completo listo para publicar en el canal principal (${selectedChannel})",
        "channelCopies": {
          "whatsapp": "Texto formateado para WhatsApp con emojis, viñetas y negritas con asteriscos",
          "facebook": "Texto formateado para publicación o grupo de compra/venta en Facebook",
          "telegram": "Texto con formato Markdown para canal o grupo de Telegram",
          "instagram": "Caption conciso para Instagram con llamado a la acción al DM/Bio"
        },
        "volumeSavingsHighlights": [
          {
            "productName": "Nombre del producto",
            "unitPrice": "$X CUP",
            "volumePrice": "$Y CUP (en caja/bulto de N u)",
            "savingsAmount": "$Z CUP de ahorro",
            "savingsPercent": 20,
            "presentation": "Caja de 24 unidades"
          }
        ],
        "callToAction": "Llamado a la acción directo con WhatsApp y urgencia de stock",
        "hashtags": ["#Cuba", "#AhorroPorVolumen", "#MIPYMESCuba", "#OfertasCuba"],
        "socialTips": [
          "Consejo táctico 1 para maximizar ventas de este lote",
          "Consejo táctico 2 sobre horarios o grupos de difusión"
        ]
      }
    `;

    const response = await generateWithFallback({
      contents: [{ parts: [{ text: prompt }] }],
      config: { responseMimeType: "application/json" }
    });

    const result = parseJsonFromText(response.text);
    res.json(result);
  } catch (error: any) {
    console.error("Error en Slow Movers Social Copy Route:", error);
    res.status(500).json({ error: error?.message || "Ocurrió un error al generar los textos de ahorro por volumen." });
  }
});

app.post("/api/gemini/parse-catalog-text", async (req: Request, res: Response) => {
  try {
    const { storeId, rawText, defaultCurrency } = req.body || {};
    if (!(await verifyStoreAiSubscription(req, res, storeId))) return;

    const cleanText = String(rawText || "").trim();
    if (cleanText.length < 4 || cleanText.length > 18000) {
      return res.status(400).json({ error: "Pega una lista de productos entre 4 y 18,000 caracteres." });
    }

    const fallbackCurrency = defaultCurrency === "USD" || defaultCurrency === "MLC" ? defaultCurrency : "CUP";
    const officialCategoriesList = [
      "plat-cat-viveres | Víveres y Granos",
      "plat-cat-aceites | Aceites y Mantecas",
      "plat-cat-carnicos | Cárnicos y Embutidos",
      "plat-cat-pescados | Pescados y Mariscos",
      "plat-cat-lacteos | Lácteos y Huevos",
      "plat-cat-aseo-personal | Aseo Personal y Belleza",
      "plat-cat-limpieza-hogar | Limpieza del Hogar",
      "plat-cat-bebidas | Bebidas y Refrescos",
      "plat-cat-cervezas-licores | Cervezas, Vinos y Licores",
      "plat-cat-cafe-infusiones | Café, Té e Infusiones",
      "plat-cat-panaderia | Panadería y Galletas",
      "plat-cat-snacks-confiteria | Snacks, Confitería y Dulces",
      "plat-cat-condimentos-salsas | Condimentos, Salsas y Especias",
      "plat-cat-frutas-vegetales | Frutas, Viandas y Vegetales",
      "plat-cat-ferreteria | Ferretería y Construcción",
      "plat-cat-electricidad | Electricidad e Iluminación",
      "plat-cat-electrodomesticos | Electrodomésticos y Hogar",
      "plat-cat-tecnologia | Tecnología y Telefonía",
      "plat-cat-automotriz | Automotriz y Motos",
      "plat-cat-mascotas | Mascotas y Veterinaria",
      "plat-cat-farmacia | Farmacia y Bienestar",
      "plat-cat-ropa-textil | Ropa, Calzado y Textiles",
    ].join("\n");

    const prompt = `
      Eres un evaluador experto de catálogos comerciales de Cuba (mensajes de WhatsApp, listas de gestores, tablas desordenadas).
      Analiza semánticamente TODO el texto y extrae cada producto en sus campos exactos.

      REGLAS ESTRICTAS:
      1. "name": solo el nombre comercial limpio del producto. NUNCA incluyas precios, monedas (CUP/USD/MLC/MN), "Precio:", comisiones, "Comisión:", costos, stock, teléfonos ni textos de entrega.
      2. "price": precio de venta al público numérico (> 0 si existe; si no aparece, usa 0). Nunca uses la comisión, el domicilio ni el peso (500g, 10lb, talla 42, 128GB, 16 pulgadas) como precio. Interpreta "12 mil" / "12k" como 12000.
      3. "cost": costo de compra numérico (0 si no se menciona).
      4. "affiliateCommissionType": "percentage" si la comisión está en %, "fixed" si es un monto fijo (omítelo si no se menciona comisión/ganancia de gestor).
      5. "affiliateCommissionRate": monto o porcentaje numérico de la comisión/ganancia del gestor/vendedor (0 si no se menciona). NUNCA crees un producto llamado "Comisión" o "Ganancia".
      6. "currency": solo "CUP", "MLC" o "USD" (MN/pesos/CUC => "CUP"; si no se especifica usa "${fallbackCurrency}").
      7. "stock": entero >= 0 (si no se especifica disponibilidad exacta usa 10; no confundas rangos de tallas como "tallas 38 al 43 disponibles" con stock).
      8. "weightContent": peso, volumen o presentación si aparece (ej. 1L, 10 lb, 500g, 24u).
      9. "description": detalles reales del producto (material, características, sabores, colores, tallas, garantía, presentación, notas de envío).
      10. "masterCategoryId" y "category": evalúa el PRODUCTO REAL (no palabras sueltas de la descripción como "motor de cobre" o "colores") y elige OBLIGATORIAMENTE una de estas categorías oficiales:
      ${officialCategoriesList}
      11. Omite saludos, teléfonos, URLs, fechas de WhatsApp, líneas que solo indiquen comisión/envío/domicilio y encabezados vacíos.
      12. Límite máximo: 80 productos.

      TEXTO A PROCESAR:
      ${cleanText}
    `;

    const response = await generateWithFallback({
      contents: [{ parts: [{ text: prompt }] }],
      timeoutMs: 15000,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            items: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  price: { type: Type.NUMBER },
                  cost: { type: Type.NUMBER },
                  affiliateCommissionType: { type: Type.STRING },
                  affiliateCommissionRate: { type: Type.NUMBER },
                  currency: { type: Type.STRING },
                  stock: { type: Type.INTEGER },
                  masterCategoryId: { type: Type.STRING },
                  category: { type: Type.STRING },
                  weightContent: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ["name", "price", "currency", "masterCategoryId", "category"],
              },
            },
          },
          required: ["items"],
        },
      },
    });

    const parsed = parseJsonFromText(response.text);
    const items = Array.isArray(parsed?.items) ? parsed.items.slice(0, 80) : [];
    return res.json({ items });
  } catch (error: any) {
    console.error("Error en Parse Catalog Text Gemini Route:", error);
    return res.status(500).json({ error: error?.message || "No se pudo interpretar la lista con IA." });
  }
});

// Rutas y negociación de contenido para Asistentes de Compras IA (llms.txt, UCP, Markdown, JSON-LD)
registerAiCommerceRoutes(app);

function resolveRequestOrigin(req: Request): string {
  const proto = (req.headers["x-forwarded-proto"] as string)?.split(",")[0]?.trim() || req.protocol || "https";
  const host = (req.headers["x-forwarded-host"] as string)?.split(",")[0]?.trim() || req.get("host") || "localhost:3000";
  return `${proto}://${host}`;
}

async function startServer() {
  try {
    if (process.env.NODE_ENV !== "production") {
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: "spa"
      });

      // En desarrollo también inyectamos SEO dinámico para crawlers y vistas previas de enlaces
      app.use(async (req: Request, res: Response, next) => {
        if (req.method !== "GET") return next();
        const p = req.path || "/";
        if (
          p.startsWith("/api/") ||
          p.startsWith("/assets/") ||
          p.startsWith("/uploads/") ||
          p.startsWith("/src/") ||
          p.startsWith("/@") ||
          p.startsWith("/node_modules/") ||
          p.startsWith("/.well-known/") ||
          p.includes(".")
        ) {
          return next();
        }
        const accept = String(req.headers.accept || "").toLowerCase();
        if (!accept.includes("text/html") && !accept.includes("*/*")) {
          return next();
        }
        try {
          const indexPath = path.join(process.cwd(), "index.html");
          let template = fs.readFileSync(indexPath, "utf-8");
          template = await vite.transformIndexHtml(req.originalUrl, template);
          const seoMeta = await resolveSeoMetadata(p, resolveRequestOrigin(req));
          const finalHtml = injectSeoMetadataIntoHtml(template, seoMeta);
          res.status(200).set({
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-cache, no-store, must-revalidate",
          });
          return res.end(finalHtml);
        } catch (err) {
          return next();
        }
      });

      app.use(vite.middlewares);
    } else {
      const distPath = path.join(process.cwd(), "dist");
      const distAssetsPath = path.join(distPath, "assets");
      const indexHtmlPath = path.join(distPath, "index.html");
      const cachedIndexHtml = fs.existsSync(indexHtmlPath)
        ? fs.readFileSync(indexHtmlPath, "utf-8")
        : "";

      // Assets hasheados de Vite: caché inmutable por 1 año (ahorro real de megas en visitas repetidas)
      if (fs.existsSync(distAssetsPath)) {
        app.use(
          "/assets",
          express.static(distAssetsPath, {
            maxAge: "365d",
            immutable: true,
            setHeaders: (res, filePath) => {
              if (!filePath.includes("/aistudio/")) {
                res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
              } else {
                res.setHeader("Cache-Control", "public, max-age=604800");
              }
            }
          })
        );
      }

      app.use(
        express.static(distPath, {
          index: false,
          maxAge: "7d",
          setHeaders: (res, filePath) => {
            const lower = filePath.toLowerCase();
            if (lower.endsWith(".html") || lower.endsWith(".pdf") || lower.endsWith("sw.js") || lower.endsWith("service-worker.js")) {
              res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
            } else if (lower.endsWith("manifest.json") || lower.endsWith("manifest.webmanifest")) {
              res.setHeader("Cache-Control", "public, max-age=3600");
            } else {
              res.setHeader("Cache-Control", "public, max-age=604800");
            }
          }
        })
      );

      app.get("*", async (req: Request, res: Response) => {
        try {
          const baseHtml = cachedIndexHtml || fs.readFileSync(indexHtmlPath, "utf-8");
          const seoMeta = await resolveSeoMetadata(req.path, resolveRequestOrigin(req));
          const finalHtml = injectSeoMetadataIntoHtml(baseHtml, seoMeta);
          res.setHeader("Content-Type", "text/html; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
          return res.send(finalHtml);
        } catch (err) {
          return res.sendFile(indexHtmlPath);
        }
      });
    }

    const server = app.listen(PORT, "0.0.0.0", () => {
      console.log(`Servidor PaTí corriendo en http://0.0.0.0:${PORT}`);
      syncServerDatabaseFromFirestore(true).catch(() => {});
    });

    server.on("error", (err: any) => {
      console.error("Error en servidor Express:", err);
    });
  } catch (error) {
    console.error("Fallo crítico al iniciar el servidor PaTí:", error);
  }
}

startServer();
