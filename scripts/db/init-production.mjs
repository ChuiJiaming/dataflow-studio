import process from "node:process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Client } = pg;

const PRESERVE_TABLES = new Set([
  "_prisma_migrations",
  "llm_model_configs",
  "sso_auth_configs",
]);

function requireEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function quoteIdent(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

async function getPublicTables(client) {
  const result = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);
  return result.rows.map((row) => row.table_name);
}

async function truncateTables(client, tableNames) {
  if (tableNames.length === 0) {
    console.log("[init-prod] no tables to truncate.");
    return;
  }

  const qualifiedTables = tableNames.map(
    (tableName) => `${quoteIdent("public")}.${quoteIdent(tableName)}`
  );

  console.log(
    `[init-prod] truncating tables (${tableNames.length}): ${tableNames.join(", ")}`
  );

  await client.query("BEGIN");
  await client.query("SET LOCAL session_replication_role = replica");
  try {
    await client.query(
      `TRUNCATE TABLE ${qualifiedTables.join(", ")} RESTART IDENTITY CASCADE`
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function runNodeScript(scriptAbsolutePath, extraEnv = {}) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [scriptAbsolutePath], {
      stdio: "inherit",
      env: {
        ...process.env,
        ...extraEnv,
      },
    });

    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(
        new Error(
          `Script failed: ${scriptAbsolutePath}, exit code=${code ?? "unknown"}`
        )
      );
    });
  });
}

async function main() {
  const databaseUrl = requireEnv("DATABASE_URL");
  requireEnv("INITIAL_ADMIN_EMAIL");
  requireEnv("INITIAL_ADMIN_PASSWORD");

  const client = new Client({
    connectionString: databaseUrl,
    statement_timeout: 0,
    query_timeout: 0,
  });

  await client.connect();
  try {
    const allTables = await getPublicTables(client);
    const tablesToTruncate = allTables.filter(
      (tableName) => !PRESERVE_TABLES.has(tableName)
    );
    await truncateTables(client, tablesToTruncate);
  } finally {
    await client.end();
  }

  const thisDir = path.dirname(fileURLToPath(import.meta.url));
  const seedAdminPath = path.resolve(thisDir, "../seed-admin.mjs");
  const seedRulePath = path.resolve(thisDir, "../seed-default-rule.mjs");

  console.log("[init-prod] seeding initial admin user...");
  await runNodeScript(seedAdminPath, { DATABASE_URL: databaseUrl });

  console.log("[init-prod] seeding default stat rule...");
  await runNodeScript(seedRulePath, { DATABASE_URL: databaseUrl });

  console.log("[init-prod] production initialization completed.");
}

main().catch((error) => {
  console.error("[init-prod] failed:", error);
  process.exit(1);
});
