import { configDefaults, defineConfig } from "vitest/config";

// The catalog service has its own tests, dependencies and settings. Run them from services/catalog.
export default defineConfig({ test: { exclude: [...configDefaults.exclude, "services/**"] } });
