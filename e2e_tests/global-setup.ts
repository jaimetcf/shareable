import { config } from "dotenv";
import { Client } from "pg";

/**
 * Runs once before all E2E tests: empties every table in the database from
 * .env (DATABASE_URL), so each run starts from a known, empty state.
 *
 * WARNING: this deletes all users, sessions and hosted pages in that database.
 */
export default async function globalSetup() {
  config({ path: ".env", quiet: true });

  const connectionString = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set. Add it to .env before running E2E tests.");
  }

  const client = new Client({ connectionString });
  await client.connect();
  try {
    await client.query(
      `TRUNCATE "page", "session", "account", "verification", "user" CASCADE`,
    );
  } finally {
    await client.end();
  }
}
