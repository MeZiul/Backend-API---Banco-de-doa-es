import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { expect, test } from "@jest/globals";
import { ensureLogSizeLimit, getTotalLogSize } from "../../utils/logger.js";

test("limita logs assíncronos removendo o mais antigo e preservando subdiretórios", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "doai-logs-"));
  try {
    const antigo = path.join(dir, "antigo.log");
    await fs.writeFile(antigo, "antigo");
    await fs.utimes(antigo, new Date(0), new Date(0));
    await fs.writeFile(path.join(dir, "novo.log"), "novo");
    await fs.mkdir(path.join(dir, "subdiretorio"));
    await expect(getTotalLogSize(dir)).resolves.toBe(10);
    await ensureLogSizeLimit(dir, 5);
    expect((await fs.readdir(dir)).sort()).toEqual(["novo.log", "subdiretorio"]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
