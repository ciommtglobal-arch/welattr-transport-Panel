import app from "./app";
import { logger } from "./lib/logger";
import { pool } from "@workspace/db";
import { cleanupOrphanUploads } from "./routes/storage";
import { startOrphanUploadCleanupScheduler } from "./lib/orphanUploadCleanupScheduler";
import { startLogisticsAutomationWorker } from "./lib/logisticsAutomationWorker";
import { startLogisticsPoolWorker } from "./lib/logisticsPoolWorker";
import { startLogisticsPoolAiDraftWorker } from "./lib/logisticsPoolAiDraftWorker";
import { startGeminiTaskWorker } from "./lib/geminiTaskWorker";
import { shouldStartApiBackgroundWorkers } from "./lib/apiStartupPolicy";

const rawPort = process.env["PORT"];
const ORPHAN_UPLOAD_CLEANUP_LOCK_ID = 4811021014;

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

const bindHost = process.env.MMT_API_BIND_HOST;
if (bindHost !== undefined && bindHost !== "127.0.0.1") {
  throw new Error("MMT_API_BIND_HOST must be 127.0.0.1 when explicitly configured.");
}

const onListening = (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
  if (shouldStartApiBackgroundWorkers()) {
    startLogisticsAutomationWorker();
    startLogisticsPoolWorker();
    startLogisticsPoolAiDraftWorker();
    startGeminiTaskWorker();
    startOrphanUploadCleanupScheduler({
      logger,
      runCleanup: async () => {
        const client = await pool.connect();
        let locked = false;

        try {
          const lockResult = await client.query<{ locked: boolean }>(
            "SELECT pg_try_advisory_lock($1) AS locked",
            [ORPHAN_UPLOAD_CLEANUP_LOCK_ID],
          );
          locked = lockResult.rows[0]?.locked === true;

          if (!locked) {
            logger.info(
              "Sahipsiz yükleme temizliği başka bir sunucu örneğinde çalışıyor; bu çalışma atlandı",
            );
            return;
          }

          const result = await cleanupOrphanUploads(true, logger);
          if (result.failedObjects.length > 0) {
            throw new Error(
              `${result.failedObjects.length} sahipsiz yükleme silinemedi.`,
            );
          }
        } finally {
          try {
            if (locked) {
              await client.query("SELECT pg_advisory_unlock($1)", [
                ORPHAN_UPLOAD_CLEANUP_LOCK_ID,
              ]);
            }
          } finally {
            client.release();
          }
        }
      },
    });
  } else {
    logger.info(
      "Arka plan worker'ları kapalı: NODE_ENV=production ve ALLOW_LIVE_EXTERNAL_SEND=true birlikte gerekli.",
    );
  }
};

if (bindHost === "127.0.0.1") {
  app.listen(port, bindHost, onListening);
} else {
  app.listen(port, onListening);
}
