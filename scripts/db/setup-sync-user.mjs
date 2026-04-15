import process from "node:process";

import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Client } = pg;

const CORE_TABLES = ["students", "counselor_classes", "card_transactions"];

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

function quoteLiteral(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

async function ensureSyncRole(client, username, password) {
  const existsResult = await client.query(
    "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = $1) AS exists",
    [username]
  );
  const exists = Boolean(existsResult.rows?.[0]?.exists);

  if (exists) {
    await client.query(
      `ALTER ROLE ${quoteIdent(username)} WITH LOGIN PASSWORD ${quoteLiteral(
        password
      )} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`
    );
    return;
  }

  await client.query(
    `CREATE ROLE ${quoteIdent(username)} WITH LOGIN PASSWORD ${quoteLiteral(
      password
    )} NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`
  );
}

async function main() {
  const databaseUrl = requireEnv("DATABASE_URL");
  const syncDbUser = requireEnv("SYNC_DB_USER");
  const syncDbPassword = requireEnv("SYNC_DB_PASSWORD");

  const client = new Client({
    connectionString: databaseUrl,
    statement_timeout: 0,
    query_timeout: 0,
  });
  await client.connect();

  try {
    const dbNameResult = await client.query(
      "SELECT current_database() AS database_name"
    );
    const dbName = dbNameResult.rows[0].database_name;

    await ensureSyncRole(client, syncDbUser, syncDbPassword);

    // Tighten default schema policy to avoid accidental DDL from ad-hoc roles.
    await client.query(
      `REVOKE CREATE ON SCHEMA ${quoteIdent("public")} FROM PUBLIC`
    );

    await client.query(
      `GRANT CONNECT ON DATABASE ${quoteIdent(dbName)} TO ${quoteIdent(
        syncDbUser
      )}`
    );
    await client.query(
      `GRANT USAGE ON SCHEMA ${quoteIdent("public")} TO ${quoteIdent(
        syncDbUser
      )}`
    );
    await client.query(
      `REVOKE CREATE ON SCHEMA ${quoteIdent("public")} FROM ${quoteIdent(
        syncDbUser
      )}`
    );

    await client.query(
      `REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${quoteIdent(
        "public"
      )} FROM ${quoteIdent(syncDbUser)}`
    );
    await client.query(
      `REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${quoteIdent(
        "public"
      )} FROM ${quoteIdent(syncDbUser)}`
    );

    const quotedCoreTables = CORE_TABLES.map(
      (tableName) => `${quoteIdent("public")}.${quoteIdent(tableName)}`
    );
    await client.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ${quotedCoreTables.join(
        ", "
      )} TO ${quoteIdent(syncDbUser)}`
    );

    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA ${quoteIdent(
        "public"
      )} REVOKE ALL ON TABLES FROM ${quoteIdent(syncDbUser)}`
    );
    await client.query(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA ${quoteIdent(
        "public"
      )} REVOKE ALL ON SEQUENCES FROM ${quoteIdent(syncDbUser)}`
    );

    const grantsResult = await client.query(
      `
        SELECT table_name, privilege_type
        FROM information_schema.role_table_grants
        WHERE grantee = $1
          AND table_schema = 'public'
          AND table_name = ANY($2::text[])
        ORDER BY table_name, privilege_type
      `,
      [syncDbUser, CORE_TABLES]
    );

    const grantSummary = grantsResult.rows
      .map((row) => `${row.table_name}:${row.privilege_type}`)
      .join(", ");

    console.log(
      `[sync-user] role=${syncDbUser} configured. grants=${grantSummary}`
    );
    console.log(
      "[sync-user] DDL privileges are not granted (no CREATE/ALTER/DROP/TRUNCATE)."
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("[sync-user] failed:", error);
  process.exit(1);
});
