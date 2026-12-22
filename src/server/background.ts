export function runInBackground(task: Promise<unknown>): void {
  void logFailure(task);
}

async function logFailure(task: Promise<unknown>): Promise<void> {
  try {
    await task;
  } catch (error) {
    console.error("Something that runs after an answer was sent failed:", error);
  }
}
