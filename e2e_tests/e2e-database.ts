import { execFileSync, execSync } from "node:child_process";

import { Client } from "pg";

/**
 * The E2E tests use a Postgres of their own, in the Docker container below,
 * never the database in .env (DATABASE_URL). That one is for development and
 * manual testing, and the tests leave it alone.
 *
 * The container is created and started automatically before the tests run
 * (see global-setup.ts). Its data lives in memory (tmpfs) and is emptied on
 * every run, so there is nothing in it worth keeping.
 */
export const E2E_CONTAINER = "shareable-e2e-pg";
export const E2E_DB_PORT = 5433;
const E2E_DB_NAME = "shareable_e2e";
const E2E_DB_USER = "postgres";
const E2E_DB_PASSWORD = "postgres";
const POSTGRES_IMAGE = "postgres:16";

export const E2E_DATABASE_URL = `postgresql://${E2E_DB_USER}:${E2E_DB_PASSWORD}@localhost:${E2E_DB_PORT}/${E2E_DB_NAME}`;

function docker(...args: string[]) {
  return execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** "running", "exited" and so on, or null when the container doesn't exist. */
function containerState(): string | null {
  try {
    return docker("inspect", "--format", "{{.State.Status}}", E2E_CONTAINER);
  } catch {
    return null;
  }
}

/** Creates the container, or starts it if it exists but is stopped. */
function startContainer() {
  try {
    docker("version", "--format", "{{.Server.Version}}");
  } catch {
    throw new Error(
      "Docker isn't running. The E2E tests need it for their database container " +
        `(${E2E_CONTAINER}). Start Docker Desktop and run the tests again.`,
    );
  }

  const state = containerState();
  if (state === "running") return;
  if (state === null) {
    console.log(`[e2e] Creating the database container ${E2E_CONTAINER} on port ${E2E_DB_PORT}…`);
    docker(
      "run",
      "--detach",
      "--name",
      E2E_CONTAINER,
      "--env",
      `POSTGRES_USER=${E2E_DB_USER}`,
      "--env",
      `POSTGRES_PASSWORD=${E2E_DB_PASSWORD}`,
      "--env",
      `POSTGRES_DB=${E2E_DB_NAME}`,
      "--publish",
      `${E2E_DB_PORT}:5432`,
      // Keep the data in memory: faster, and it's thrown away anyway.
      "--tmpfs",
      "/var/lib/postgresql/data",
      POSTGRES_IMAGE,
    );
  } else {
    console.log(`[e2e] Starting the database container ${E2E_CONTAINER}…`);
    docker("start", E2E_CONTAINER);
  }
}

/**
 * Waits until Postgres accepts connections over TCP. While the image sets up
 * a new database it runs a temporary server that doesn't listen on TCP, so
 * a successful connection means the real server is up.
 */
async function waitForDatabase(timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const client = new Client({ connectionString: E2E_DATABASE_URL });
    try {
      await client.connect();
      await client.query("SELECT 1");
      return;
    } catch (error) {
      if (Date.now() > deadline) {
        throw new Error(
          `The E2E database at localhost:${E2E_DB_PORT} didn't become ready within ` +
            `${timeoutMs / 1000} seconds. Check \`docker logs ${E2E_CONTAINER}\`.`,
          { cause: error },
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    } finally {
      await client.end().catch(() => {});
    }
  }
}

/** Creates or updates the tables from src/db/schema.ts (`drizzle-kit push`). */
function pushSchema() {
  try {
    execSync("npx drizzle-kit push --force", {
      // drizzle.config.ts reads .env, but doesn't override a variable that is
      // already set, so this points it at the E2E database.
      env: { ...process.env, DATABASE_URL: E2E_DATABASE_URL },
      stdio: "pipe",
    });
  } catch (error) {
    const output = (error as { stdout?: Buffer; stderr?: Buffer });
    throw new Error(
      `Couldn't apply the schema to the E2E database:\n${output.stdout ?? ""}${output.stderr ?? ""}`,
      { cause: error },
    );
  }
}

/** Deletes every user, session and hosted page, so each run starts empty. */
async function emptyDatabase() {
  const client = new Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query(`TRUNCATE "page", "session", "account", "verification", "user" CASCADE`);
  } finally {
    await client.end();
  }
}

/** Gets the E2E database ready: running, with the current schema, and empty. */
export async function prepareE2eDatabase() {
  startContainer();
  await waitForDatabase();
  pushSchema();
  await emptyDatabase();
}
