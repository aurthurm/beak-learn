import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "beak-learn-test-"));
process.env.DATABASE_URL = path.join(tempDir, "test.sqlite");
