const DEFAULT_ORIGIN = "https://ais-pre-hpet6spj6ibymy3l66o5fb-447968561671.us-east1.run.app";

const STATIC_EXT_REGEX = /\.(?:js|mjs|css|png|jpg|jpeg|webp|gif|svg|ico|woff2?|ttf|eot)$/i;

function getEdgeCacheTtl(pathname) {
  if (pathname.startsWith("/assets/") && !pathname.startsWith("/assets/aistudio/")) {
    return 31536000; // Assets con hash de Vite (inmutables por 1 año)
  }
  if (pathname.startsWith("/assets/aistudio/") || STATIC_EXT_REGEX.test(pathname)) {
    return 604800; // Imágenes, íconos y fuentes (7 días)
  }
  return 0; // Nunca cachear HTML, /api/*, ni respuestas dinámicas
}

export default {
  async fetch(request, env, ctx) {
    const ORIGIN = (env && env.ORIGIN) ? String(env.ORIGIN).trim().replace(/\/+$/, "") : DEFAULT_ORIGIN;
    const incomingUrl = new URL(request.url);
    const originHost = new URL(ORIGIN).host;
    const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, ORIGIN);

    const isCacheableGet =
      request.method === "GET" &&
      !incomingUrl.pathname.startsWith("/api/") &&
      !request.headers.get("authorization");
    const edgeTtl = isCacheableGet ? getEdgeCacheTtl(incomingUrl.pathname) : 0;

    // 1. Servir recursos estáticos desde la caché global de Cloudflare (ahorra tráfico y carga del servidor)
    if (edgeTtl > 0 && typeof caches !== "undefined" && caches.default) {
      const cacheKey = new Request(incomingUrl.toString(), { method: "GET" });
      const cached = await caches.default.match(cacheKey);
      if (cached) {
        return cached;
      }

      const staticHeaders = new Headers(request.headers);
      staticHeaders.set("X-Forwarded-Host", incomingUrl.host);
      staticHeaders.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", "") || "https");
      staticHeaders.delete("host");

      const upstreamResp = await fetch(targetUrl.toString(), {
        method: "GET",
        headers: staticHeaders,
        redirect: "manual",
      });

      const outHeaders = new Headers(upstreamResp.headers);
      if (upstreamResp.ok) {
        outHeaders.set(
          "Cache-Control",
          edgeTtl === 31536000 ? "public, max-age=31536000, immutable" : `public, max-age=${edgeTtl}`
        );
        const cacheableResp = new Response(upstreamResp.body, {
          status: upstreamResp.status,
          statusText: upstreamResp.statusText,
          headers: outHeaders,
        });
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(caches.default.put(cacheKey, cacheableResp.clone()));
        }
        return cacheableResp;
      }
      return new Response(upstreamResp.body, {
        status: upstreamResp.status,
        statusText: upstreamResp.statusText,
        headers: outHeaders,
      });
    }

    // 2. Proxy directo para HTML, /api/* y peticiones autenticadas
    const headers = new Headers(request.headers);
    headers.set("X-Forwarded-Host", incomingUrl.host);
    headers.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", "") || "https");
    headers.delete("host");

    const response = await fetch(targetUrl.toString(), {
      method: request.method,
      headers,
      body: request.method !== "GET" && request.method !== "HEAD" ? request.body : undefined,
      redirect: "manual",
    });

    const respHeaders = new Headers(response.headers);
    const location = respHeaders.get("location");
    if (location && location.includes(originHost)) {
      respHeaders.set("location", location.replace(originHost, incomingUrl.host));
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers: respHeaders,
    });
  },
};
