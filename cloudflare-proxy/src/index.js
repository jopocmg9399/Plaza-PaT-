const DEFAULT_ORIGIN = "https://ais-pre-hpet6spj6ibymy3l66o5fb-447968561671.us-east1.run.app";

export default {
  async fetch(request, env) {
    const ORIGIN = (env && env.ORIGIN) ? String(env.ORIGIN).trim().replace(/\/+$/, "") : DEFAULT_ORIGIN;
    const incomingUrl = new URL(request.url);
    const originHost = new URL(ORIGIN).host;
    const targetUrl = new URL(incomingUrl.pathname + incomingUrl.search, ORIGIN);

    const headers = new Headers(request.headers);
    headers.set("X-Forwarded-Host", incomingUrl.host);
    headers.set("X-Forwarded-Proto", incomingUrl.protocol.replace(":", ""));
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
