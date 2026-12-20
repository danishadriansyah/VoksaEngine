# Voksa Engine Cloud MCP Bridge (Cloudflare Workers)

Zero-cost private MCP Bridge powered by **Cloudflare Workers + Durable Objects (SQLite + WebSocket Hibernation)** for connecting **Gemini Web Developer Mode** (or any HTTP MCP client) directly to your live Voksa Engine tab.

## Deploy via Cloudflare Dashboard ($0 Free Plan)
1. Push your `VoksaEngine` repository to GitHub.
2. Open Cloudflare Dashboard → **Workers & Pages → Create application → From Git repository**.
3. Configure:
   - **Project name:** `voksa-engine-mcp-bridge`
   - **Build command:** *(empty)*
   - **Deploy command:** `npx wrangler deploy`
   - **Path:** `/cf-worker`
   - **Protect with Cloudflare Access:** `OFF` (so Gemini Web can call `/mcp`)
4. Open **Settings → Variables and Secrets → Add**:
   - **Key:** `MCP_AUTH_TOKEN`
   - **Value:** strong random secret (24–32 characters)
   - Check **Secret** ✓ → **Deploy**.
5. Verify `https://<your-worker>.<your-subdomain>.workers.dev/health` returns `{"ok":true,"service":"voksa-engine-mcp-worker","authConfigured":true}`.

## Deploy via CLI
```bash
cd cf-worker
npm install
npx wrangler login
npm run deploy
npx wrangler secret put MCP_AUTH_TOKEN
```
