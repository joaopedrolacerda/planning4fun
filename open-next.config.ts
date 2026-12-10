import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Sem cache incremental no R2 por enquanto: o app é quase todo dinâmico (por usuário).
// Para ativar: https://opennext.js.org/cloudflare/caching
export default defineCloudflareConfig({});
