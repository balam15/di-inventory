/**
 * Auto-import of the bundled server inventory (prisma/master-servers.json) into
 * the servers table. Runs from the container entrypoint on start.
 *
 * Idempotent & non-destructive: if the servers table already has ANY rows, it
 * does nothing — so it only seeds a fresh/empty database and never clobbers
 * data you have added or edited. If the JSON is absent, it is simply skipped.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";

const prisma = new PrismaClient();
const SOURCE = "Excel import (Master Inventory)";

type Rec = Record<string, unknown> & { id: string };

async function main() {
  const file = join(process.cwd(), "prisma", "master-servers.json");
  if (!existsSync(file)) {
    console.log("No prisma/master-servers.json — skipping server import.");
    return;
  }

  const existing = await prisma.server.count();
  if (existing > 0) {
    console.log(`servers table already has ${existing} rows — skipping import.`);
    return;
  }

  const records = JSON.parse(readFileSync(file, "utf8")) as Rec[];
  let n = 0;
  for (const rec of records) {
    await prisma.server.create({
      data: {
        id: rec.id,
        app: (rec.app as string) ?? null,
        host: (rec.host as string) ?? null,
        env: (rec.env as string) ?? null,
        platform: (rec.platform as string) ?? null,
        status: (rec.status as string) ?? null,
        project: (rec.project as string) ?? "Unassigned",
        source: SOURCE,
        data: rec as Prisma.InputJsonValue,
      },
    });
    n++;
  }
  console.log(`Imported ${n} servers from master-servers.json.`);
}

main()
  .catch((e) => {
    console.error("Server import failed (continuing anyway):", e);
  })
  .finally(() => prisma.$disconnect());
