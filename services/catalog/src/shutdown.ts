import type { Logger } from "./log.ts";

export function stopSignal(log: Logger): AbortSignal {
  const controller = new AbortController();
  for (const name of ["SIGINT", "SIGTERM"] as const) {
    process.on(name, () => {
      if (controller.signal.aborted) {
        process.exit(1);
      }
      log.info(`Got ${name}. Finishing up.`);
      controller.abort();
    });
  }
  return controller.signal;
}
