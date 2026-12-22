import { writeFileSync } from "node:fs";

import { buildOpenApi } from "./openapi.ts";

// Writes openapi.json. Run it after changing contract.ts; a test fails if you forget.
writeFileSync(new URL("../openapi.json", import.meta.url), `${JSON.stringify(buildOpenApi(), null, 2)}\n`);
