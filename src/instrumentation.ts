export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateServerEnv } = await import("@/lib/env");
    validateServerEnv();

    // Only run long-polling in local dev or when explicitly opted in; production uses /api/telegram/webhook
    if (process.env.NODE_ENV === "development" || process.env.ENABLE_TELEGRAM_POLLER === "true") {
      const { startTelegramBackgroundPoller } = await import("@/lib/telegramPoller");
      startTelegramBackgroundPoller();
    }
  }
}
