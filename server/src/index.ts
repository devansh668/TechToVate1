import 'dotenv/config';
import { createApp } from './http/app.js';

async function main() {
  const bundle = await createApp();
  const { app, config } = bundle;

  const server = app.listen(config.port, () => {
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        message: `TechToVate API listening on http://localhost:${config.port}`,
        storageMode: config.storageMode,
        databasePath: config.storageMode === 'sqlite' ? config.databasePath : undefined,
        uploadDir: config.storageMode === 'sqlite' ? config.uploadDir : undefined,
        emailProvider: config.emailProvider,
      })
    );
  });

  // Graceful shutdown (Appendix C scale-out prerequisite)
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(
      JSON.stringify({
        ts: new Date().toISOString(),
        level: 'info',
        message: `Received ${signal}; shutting down gracefully`,
      })
    );
    server.close(async () => {
      await bundle.close();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
