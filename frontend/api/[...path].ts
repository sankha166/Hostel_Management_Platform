import type { IncomingMessage, ServerResponse } from "node:http";

type ProxyRequest = IncomingMessage;
type ProxyResponse = ServerResponse;

async function readRequestBody(request: ProxyRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

export default async function handler(request: ProxyRequest, response: ProxyResponse) {
  const backendUrl = process.env.BACKEND_URL;
  if (!backendUrl) {
    response.writeHead(500, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ detail: "BACKEND_URL is not configured" }));
    return;
  }

  try {
    const backend = new URL(backendUrl);
    if (backend.protocol !== "https:") {
      throw new Error("BACKEND_URL must use HTTPS");
    }

    const requestUrl = request.url || "";
    if (!requestUrl.startsWith("/api/")) {
      response.writeHead(404);
      response.end();
      return;
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(request.headers)) {
      if (value && !["connection", "content-length", "host", "transfer-encoding"].includes(name)) {
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      }
    }

    const method = request.method || "GET";
    const body = method === "GET" || method === "HEAD"
      ? undefined
      : new Uint8Array(await readRequestBody(request));
    const upstream = await fetch(new URL(requestUrl, backend), {
      method,
      headers,
      body,
      redirect: "manual",
    });

    response.statusCode = upstream.status;
    for (const name of ["cache-control", "content-disposition", "content-type", "location", "vary"]) {
      const value = upstream.headers.get(name);
      if (value) response.setHeader(name, value);
    }
    const cookies = (upstream.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.();
    const setCookie = cookies?.length ? cookies : upstream.headers.get("set-cookie");
    if (setCookie) response.setHeader("set-cookie", setCookie);

    if (upstream.body) {
      for await (const chunk of upstream.body) {
        response.write(Buffer.from(chunk));
      }
    }
    response.end();
  } catch (error) {
    console.error("API proxy request failed", error);
    if (!response.headersSent) {
      response.writeHead(502, { "Content-Type": "application/json" });
    }
    response.end(JSON.stringify({ detail: "Backend API is unavailable" }));
  }
}
