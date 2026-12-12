import { prepareE2eDatabase } from "./e2e-database";

/**
 * Runs once before all E2E tests. It creates or starts the tests' own Docker
 * database (shareable-e2e-pg), applies the current schema and empties it, so
 * each run starts from a known, empty state.
 *
 * The database in .env (DATABASE_URL) isn't used or touched by the tests.
 */
export default async function globalSetup() {
  await prepareE2eDatabase();
}
