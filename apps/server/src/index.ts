import { createKafeServer } from './server.js';

const rawPort = process.env.PORT?.trim();
const parsedPort = rawPort ? Number(rawPort) : 3001;
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 3001;
const server = createKafeServer({ port: PORT });

void server.listen(PORT).then((boundPort) => {
  console.log(`\n[KAFE 101 Server] Dinleniyor        : http://localhost:${boundPort}`);
  console.log(`[KAFE 101 Server] Sağlık Kontrolü   : http://localhost:${boundPort}/health`);
  console.log(`[KAFE 101 Server] Cloudflare Tunnel : cloudflared tunnel --url http://localhost:${boundPort}\n`);
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[KAFE 101 Server] ${signal} alındı, kapatılıyor...`);
  const forceExit = setTimeout(() => {
    console.error('[KAFE 101 Server] Kapatma zaman aşımı — zorla çıkılıyor.');
    process.exit(1);
  }, 5000);
  forceExit.unref();
  void server.close().then(() => {
    clearTimeout(forceExit);
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
