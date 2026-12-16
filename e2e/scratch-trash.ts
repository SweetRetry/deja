import { tmpdir } from "node:os";
import { join } from "node:path";

export const SCRATCH_TRASH = join(tmpdir(), "deja-e2e-trash");
