import {readFileSync} from "node:fs";
import react from "@vitejs/plugin-react";
import {defineConfig, type Plugin, type ViteDevServer, type PreviewServer} from "vite";

const rpcUrl = process.env.VITE_RPC_URL || "https://bsc-testnet-rpc.publicnode.com";

/** The same rules the deployed site sends (vercel.json): nothing is loaded from, or sent to, anyone else. */
const csp = JSON.parse(readFileSync(new URL("./vercel.json", import.meta.url), "utf8")).headers[0].headers
  .find((h: {key: string}) => h.key === "Content-Security-Policy").value
  .replace("https://bsc-testnet-rpc.publicnode.com", new URL(rpcUrl).origin);

/** Runs `api/relay.ts` locally. On your own machine it may use the testnet key in the repository's `.env`. */
function localRelay(): Plugin {
  const key = () => {
    if (process.env.RELAYER_KEY) return process.env.RELAYER_KEY;
    try {
      const line = readFileSync(new URL("../.env", import.meta.url), "utf8")
        .split("\n").find((l) => l.startsWith("PRIVATE_KEY="));
      return line?.slice("PRIVATE_KEY=".length).trim();
    } catch {
      return undefined;
    }
  };
  const mount = (server: ViteDevServer | PreviewServer, load: () => Promise<typeof import("./api/relay")>) => {
    server.middlewares.use("/api/relay", (req, res) => {
      process.env.RELAYER_KEY ??= key();
      process.env.RPC_URL ??= rpcUrl;
      void load().then((m) => m.default(req, res));
    });
  };
  return {
    name: "handoff-local-relay",
    configureServer(server) {
      mount(server, () => server.ssrLoadModule("/api/relay.ts") as Promise<typeof import("./api/relay")>);
    },
    async configurePreviewServer(server) {
      const {createServer} = await import("vite");
      const loader = await createServer({configFile: false, server: {middlewareMode: true}, appType: "custom"});
      mount(server, () => loader.ssrLoadModule("/api/relay.ts") as Promise<typeof import("./api/relay")>);
    },
  };
}

export default defineConfig({
  plugins: [react(), localRelay()],
  define: {global: "globalThis"},
  preview: {headers: {"Content-Security-Policy": csp}},
});
