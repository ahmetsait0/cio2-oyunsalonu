import { createKafeServer } from './server';

const PORT = Number(process.env.PORT ?? 3001);
const server = createKafeServer({ port: PORT });

void server.listen(PORT).then((boundPort) => {
  console.log(`\n[KAFE 101 Server] Dinleniyor        : http://localhost:${boundPort}`);
  console.log(`[KAFE 101 Server] Sağlık Kontrolü   : http://localhost:${boundPort}/health`);
  console.log(`[KAFE 101 Server] Cloudflare Tunnel : cloudflared tunnel --url http://localhost:${boundPort}\n`);
});

function shutdown(signal: string): void {
  console.log(`[KAFE 101 Server] ${signal} alındı, kapatılıyor...`);
  void server.close().then(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
