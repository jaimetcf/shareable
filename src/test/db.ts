import { PGlite } from "@electric-sql/pglite";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { drizzle } from "drizzle-orm/pglite";

import type { Database } from "@/db";
import { hostedPage, schema, user } from "@/db/schema";

/**
 * An in-memory Postgres (PGlite) database with the app's schema applied.
 *
 * The SQL is generated from src/db/schema.ts, the same source
 * `npm run db:push` uses, so tests can't drift from the real schema.
 */
export async function createTestDb() {
  const client = new PGlite();
  const db = drizzle(client, { schema });

  const statements = await generateMigration(
    generateDrizzleJson({}),
    generateDrizzleJson(schema),
  );
  for (const statement of statements) await client.exec(statement);

  return {
    // The app types getDb() as a node-postgres database; the query API is the same.
    db: db as unknown as Database,
    client,
    /** Empties every table between tests. */
    async reset() {
      await client.exec(
        `TRUNCATE "page", "session", "account", "verification", "user" CASCADE`,
      );
    },
    async close() {
      await client.close();
    },
  };
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>;

export async function insertUser(
  db: Database,
  values: { id: string; name?: string; email?: string },
) {
  await db.insert(user).values({
    id: values.id,
    name: values.name ?? `User ${values.id}`,
    email: values.email ?? `${values.id}@example.com`,
  });
}

export async function insertPage(
  db: Database,
  values: {
    id?: string;
    userId: string;
    fileName?: string;
    html?: string;
    keypass?: string;
    createdAt?: Date;
    updatedAt?: Date;
  },
) {
  const row = {
    id: values.id ?? crypto.randomUUID(),
    userId: values.userId,
    fileName: values.fileName ?? "page.html",
    html: values.html ?? "<h1>Hello</h1>",
    keypass: values.keypass ?? "open sesame",
    ...(values.createdAt ? { createdAt: values.createdAt } : {}),
    ...(values.updatedAt ? { updatedAt: values.updatedAt } : {}),
  };
  await db.insert(hostedPage).values(row);
  return row;
}
