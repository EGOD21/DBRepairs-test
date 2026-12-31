import { createServer as http } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { connectERP, createServer } from "./bridge.js";

const env = process.env;
const call = connectERP(env);
const server = () => createServer(call, env.ERP_SCOPES);
if (!env.MCP_PORT) {
  await server().connect(new StdioServerTransport());
} else {
  if (!/^[a-f0-9]{64}$/i.test(env.MCP_TOKEN ?? "")) throw Error("Set MCP_TOKEN with openssl rand -hex 32");
  const expected = Buffer.from("Bearer " + env.MCP_TOKEN);
  http(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const reject = code => res.writeHead(code).end();
    if (req.url !== "/mcp") return reject(404);
    if (req.headers.origin) return reject(403);
    const auth = Buffer.from(req.headers.authorization || "");
    if (auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
      res.setHeader("WWW-Authenticate", "Bearer");
      return reject(401);
    }
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return reject(405);
    }
    const instance = server();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => void instance.close());
    try {
      await instance.connect(transport);
      await transport.handleRequest(req, res);
    } catch {
      if (!res.headersSent) reject(500);
      else res.end();
    }
  }).listen(Number(env.MCP_PORT), "127.0.0.1");
}
