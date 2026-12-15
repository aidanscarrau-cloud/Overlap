// The one address the app talks to, like a Supabase project URL: /auth/v1 goes to the sign-in service, /rest/v1 to
// the data API. Adds the browser (CORS) headers Supabase would.
import http from "node:http";
const PORT = Number(process.env.GW_PORT || 54321);
const routes = { "/auth/v1": Number(process.env.AUTH_PORT || 54333), "/rest/v1": Number(process.env.REST_PORT || 54332) };
http
  .createServer((req, res) => {
    const cors = {
      "access-control-allow-origin": req.headers.origin || "*",
      "access-control-allow-credentials": "true",
      "access-control-allow-headers": req.headers["access-control-request-headers"] || "*",
      "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
      "access-control-expose-headers": "content-range, x-total-count",
    };
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (process.env.GW_LOG) console.log(req.method, req.url.split("?")[0]); // set GW_LOG=1 to count requests
    const prefix = Object.keys(routes).find((p) => req.url.startsWith(p));
    if (!prefix) return res.writeHead(404, { ...cors, "content-type": "application/json" }).end('{"message":"not available locally"}');
    const up = http.request(
      { host: "127.0.0.1", port: routes[prefix], path: req.url.slice(prefix.length) || "/", method: req.method, headers: { ...req.headers, host: `127.0.0.1:${routes[prefix]}` } },
      (r) => {
        res.writeHead(r.statusCode, { ...r.headers, ...cors });
        r.pipe(res);
      },
    );
    up.on("error", (e) => res.writeHead(502, cors).end(String(e)));
    req.pipe(up);
  })
  .listen(PORT, () => console.log(`gateway on ${PORT}`));
