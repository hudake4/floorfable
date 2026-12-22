export type Logger = {
  info: (message: string) => void;
  warn: (message: string) => void;
  error: (message: string) => void;
};

export const consoleLogger: Logger = {
  info: (message) => {
    console.info(`${stamp()} ${message}`);
  },
  warn: (message) => {
    console.warn(`${stamp()} WARN ${message}`);
  },
  error: (message) => {
    console.error(`${stamp()} ERROR ${message}`);
  },
};

function stamp(): string {
  return new Date().toISOString();
}
