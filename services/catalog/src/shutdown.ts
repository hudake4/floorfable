import type { Logger } from "./log.ts";

/** Aborts on the first Ctrl-C or SIGTERM. A second one ends the process on the spot. */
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
