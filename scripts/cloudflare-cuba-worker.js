/**
 * Cloudflare Worker gratuito (Proxy inverso para acceso desde Cuba sin VPN ni 403)
 *
 * Cómo usarlo (Plan Free $0 — 100,000 peticiones/día, sin tarjeta de crédito):
 * 1. Publica tu app en Google AI Studio ("Publicar" / "Publish") para obtener la URL pública de Cloud Run
 *    (ejemplo: https://tu-app-xyz.us-west1.run.app — NO uses la URL ais-pre-* de vista previa).
 * 2. Entra en https://dash.cloudflare.com -> Workers & Pages -> Create -> Create Worker.
 * 3. Pega este archivo y cambia UPSTREAM_ORIGIN abajo por tu URL pública de Cloud Run (o defínela como
 *    variable de entorno UPSTREAM_ORIGIN en Settings -> Variables del Worker).
 * 4. Despliega ("Deploy"): recibirás un dominio gratuito *.workers.dev accesible desde Cuba sin VPN,
 *    o puedes conectarle tu propio dominio en Cloudflare.
 */

const DEFAULT_UPSTREAM_ORIGIN = "https://REEMPLAZA-CON-TU-URL-PUBLICADA.run.app";

export default {
  async fetch(request, env) {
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
