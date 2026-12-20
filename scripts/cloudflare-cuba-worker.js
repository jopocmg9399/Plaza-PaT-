/**
 * Cloudflare Worker gratuito (Proxy inverso + caché global para acceso rápido sin pantalla de Render)
 *
 * Cómo usarlo (Plan Free $0 — 100,000 peticiones/día al Worker; los estáticos se sirven desde caché):
 * 1. Publica tu app en Google AI Studio ("Publicar" / "Publish") para obtener la URL pública de Cloud Run
 *    (ejemplo: https://tu-app-xyz.us-east1.run.app).
 * 2. Entra en https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker.
 * 3. Pega este archivo y cambia UPSTREAM_ORIGIN abajo por tu URL pública de Cloud Run (o defínela como
 *    variable de entorno UPSTREAM_ORIGIN en Settings -> Variables del Worker).
 * 4. Despliega ("Deploy"): recibirás un dominio gratuito *.workers.dev accesible desde Cuba sin VPN,
 *    o puedes conectarle tu propio dominio en Cloudflare.
 */

const DEFAULT_UPSTREAM_ORIGIN = "https://REEMPLAZA-CON-TU-URL-PUBLICADA.run.app";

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
    const rawUpstream = (env && env.UPSTREAM_ORIGIN) || DEFAULT_UPSTREAM_ORIGIN;
    const upstreamOrigin = rawUpstream.replace(/\/+$/, "");

    if (upstreamOrigin.includes("REEMPLAZA-CON-TU-URL-PUBLICADA")) {
      return new Response(
        "Falta configurar UPSTREAM_ORIGIN con la URL pública publicada de Cloud Run (*.run.app).",
        {
          status: 500,
          headers: { "content-type": "text/plain; charset=utf-8" },
        }
      );
    }

    const incomingUrl = new URL(request.url);
    const upstreamBase = new URL(upstreamOrigin);
    const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, upstreamBase);

    const isCacheableGet =
      request.method === "GET" &&
      !incomingUrl.pathname.startsWith("/api/") &&
      !request.headers.get("authorization");
    const edgeTtl = isCacheableGet ? getEdgeCacheTtl(incomingUrl.pathname) : 0;

    if (edgeTtl > 0 && typeof caches !== "undefined" && caches.default) {
      const cacheKey = new Request(incomingUrl.toString(), { method: "GET" });
      const cached = await caches.default.match(cacheKey);
      if (cached) {
        return cached;
      }

      const staticHeaders = new Headers(request.headers);
      staticHeaders.set("Host", upstreamBase.host);
      staticHeaders.set("X-Forwarded-Host", incomingUrl.host);
      staticHeaders.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", "") || "https");
      staticHeaders.delete("cf-connecting-ip");
      staticHeaders.delete("cf-ipcountry");
      staticHeaders.delete("cf-ray");
      staticHeaders.delete("cf-visitor");

      const staticResp = await fetch(targetUrl.toString(), {
        method: "GET",
        headers: staticHeaders,
        redirect: "manual",
      });

      const outHeaders = new Headers(staticResp.headers);
      if (staticResp.ok) {
        outHeaders.set(
          "Cache-Control",
          edgeTtl === 31536000 ? "public, max-age=31536000, immutable" : `public, max-age=${edgeTtl}`
        );
        const cacheableResp = new Response(staticResp.body, {
          status: staticResp.status,
          statusText: staticResp.statusText,
          headers: outHeaders,
        });
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(caches.default.put(cacheKey, cacheableResp.clone()));
        }
        return cacheableResp;
      }
      return new Response(staticResp.body, {
        status: staticResp.status,
        statusText: staticResp.statusText,
        headers: outHeaders,
      });
    }

    const headers = new Headers(request.headers);
    headers.set("Host", upstreamBase.host);
    headers.set("X-Forwarded-Host", incomingUrl.host);
    headers.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", "") || "https");
    // Evitar bucles de encabezado CDN si el origen responde con revalidación estricta
    headers.delete("cf-connecting-ip");
    headers.delete("cf-ipcountry");
    headers.delete("cf-ray");
    headers.delete("cf-visitor");

    const init = {
      method: request.method,
      headers,
      redirect: "manual",
    };

    if (request.method !== "GET" && request.method !== "HEAD") {
      init.body = request.body;
    }

    const upstreamResponse = await fetch(targetUrl.toString(), init);
    const responseHeaders = new Headers(upstreamResponse.headers);

    const location = responseHeaders.get("location");
    if (location) {
      try {
        const resolvedLocation = new URL(location, upstreamBase);
        if (resolvedLocation.origin === upstreamBase.origin) {
          responseHeaders.set(
            "location",
            incomingUrl.origin + resolvedLocation.pathname + resolvedLocation.search + resolvedLocation.hash
          );
        }
      } catch {
        // Mantener Location original si es relativa o externa
      }
    }

    return new Response(upstreamResponse.body, {
      status: upstreamResponse.status,
      statusText: upstreamResponse.statusText,
      headers: responseHeaders,
    });
  },
};
