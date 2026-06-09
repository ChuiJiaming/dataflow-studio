import process from "node:process";

import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Client } = pg;

const CORE_TABLES = ["students", "counselor_classes", "card_transactions"];
const CLEANUP_TABLES = [
  "stat_run_ai_reports",
  "stat_run_student_summaries",
  "stat_task_summaries",
  "stat_task_results",
  "export_jobs",
  "llm_usage_logs",
  "audit_logs",
  "stat_task_runs",
  "stat_tasks",
];

const FETCH_SIZE = Math.max(
  1,
  Number.parseInt(process.env.SYNC_FETCH_SIZE ?? "5000", 10)
);
const PROGRESS_EVERY = Math.max(
  FETCH_SIZE,
  Number.parseInt(process.env.SYNC_PROGRESS_EVERY ?? "50000", 10)
);
const PARAMETER_LIMIT = 65535;

function quoteIdent(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function getInsertBatchLimit(columnCount) {
  if (columnCount <= 0) {
    return 1;
  }
  return Math.max(1, Math.floor(PARAMETER_LIMIT / columnCount));
}

async function tableExists(client, tableName) {
  const result = await client.query(
    `
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name = $1
      ) AS exists
    `,
    [tableName]
  );
  return Boolean(result.rows?.[0]?.exists);
}

async function getTableColumns(client, tableName) {
  const result = await client.query(
    `
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = $1
      ORDER BY ordinal_position
    `,
    [tableName]
  );
  return result.rows.map((row) => row.column_name);
}

async function insertRows(client, tableName, columns, rows) {
  if (rows.length === 0) {
    return;
  }

  const quotedColumns = columns.map(quoteIdent).join(", ");
  const values = [];
  const placeholders = rows.map((row, rowIndex) => {
    const rowPlaceholders = columns.map((columnName, columnIndex) => {
      values.push(row[columnName] ?? null);
      return `$${rowIndex * columns.length + columnIndex + 1}`;
    });
    return `(${rowPlaceholders.join(", ")})`;
  });

  const sql = `
    INSERT INTO ${quoteIdent("public")}.${quoteIdent(tableName)} (${quotedColumns})
    VALUES ${placeholders.join(", ")}
  `;

  await client.query(sql, values);
}

async function alignLocalSchema(localClient) {
  console.log("[sync] aligning local schema to remote core table definitions...");
  const sqlList = [
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("students")} ADD COLUMN IF NOT EXISTS ${quoteIdent("jg")} varchar(255)`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("students")} ADD COLUMN IF NOT EXISTS ${quoteIdent("mz")} varchar(255)`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("card_transactions")} ALTER COLUMN ${quoteIdent("source_txn_id")} TYPE varchar(200)`,
    // keep local constraints strict for app safety; remote nullable fields are accepted
    // only when data is not null during import.
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("counselor_classes")} ALTER COLUMN ${quoteIdent("counselor_no")} SET NOT NULL`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("counselor_classes")} ALTER COLUMN ${quoteIdent("counselor_name")} SET NOT NULL`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("counselor_classes")} ALTER COLUMN ${quoteIdent("grade")} SET NOT NULL`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("counselor_classes")} ALTER COLUMN ${quoteIdent("class_name")} SET NOT NULL`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("counselor_classes")} ALTER COLUMN ${quoteIdent("created_at")} SET NOT NULL`,
    `ALTER TABLE ${quoteIdent("public")}.${quoteIdent("counselor_classes")} ALTER COLUMN ${quoteIdent("updated_at")} SET NOT NULL`,
  ];
  for (const sql of sqlList) {
    await localClient.query(sql);
  }
}

async function truncateLocalTables(localClient, tableNames, label) {
  const existing = [];
  for (const tableName of tableNames) {
    if (await tableExists(localClient, tableName)) {
      existing.push(tableName);
    }
  }
  if (existing.length === 0) {
    return;
  }

  console.log(
    `[sync] truncating local ${label} tables: ${existing.join(", ")}`
  );
  await localClient.query("SET session_replication_role = replica");
  try {
    await localClient.query(
      `TRUNCATE TABLE ${existing
        .map(
          (tableName) =>
            `${quoteIdent("public")}.${quoteIdent(tableName)}`
        )
        .join(", ")} RESTART IDENTITY CASCADE`
    );
  } finally {
    await localClient.query("SET session_replication_role = DEFAULT");
  }
}

async function syncTable(remoteClient, localClient, tableName) {
  console.log(`[sync] syncing table=${tableName} ...`);

  const localColumns = await getTableColumns(localClient, tableName);
  const remoteColumns = await getTableColumns(remoteClient, tableName);
  const remoteColumnSet = new Set(remoteColumns);
  const missingColumns = localColumns.filter(
    (columnName) => !remoteColumnSet.has(columnName)
  );
  if (missingColumns.length > 0) {
    throw new Error(
      `Remote table ${tableName} is missing local columns: ${missingColumns.join(", ")}`
    );
  }

  const selectColumns = localColumns.map(quoteIdent).join(", ");
  const batchLimit = getInsertBatchLimit(localColumns.length);

  await localClient.query("SET session_replication_role = replica");
  try {
    await localClient.query(
      `TRUNCATE TABLE ${quoteIdent("public")}.${quoteIdent(tableName)} RESTART IDENTITY CASCADE`
    );

    await remoteClient.query("BEGIN READ ONLY");
    await remoteClient.query(
      `DECLARE sync_cursor NO SCROLL CURSOR FOR SELECT ${selectColumns} FROM ${quoteIdent("public")}.${quoteIdent(tableName)}`
    );

    let rowCount = 0;
    try {
      while (true) {
        const fetchResult = await remoteClient.query(
          `FETCH FORWARD ${FETCH_SIZE} FROM sync_cursor`
        );
        if (fetchResult.rows.length === 0) {
          break;
        }

        for (let offset = 0; offset < fetchResult.rows.length; offset += batchLimit) {
          const chunk = fetchResult.rows.slice(offset, offset + batchLimit);
          await insertRows(localClient, tableName, localColumns, chunk);
        }

        rowCount += fetchResult.rows.length;
        if (rowCount % PROGRESS_EVERY === 0) {
          console.log(
            `[sync] table=${tableName} rows_imported=${rowCount}`
          );
        }
      }

      await remoteClient.query("CLOSE sync_cursor");
      await remoteClient.query("COMMIT");
      console.log(`[sync] table=${tableName} rows=${rowCount}`);
    } catch (error) {
      await remoteClient.query("ROLLBACK");
      throw error;
    }
  } finally {
    await localClient.query("SET session_replication_role = DEFAULT");
  }
}

async function getCount(client, tableName) {
  const result = await client.query(
    `SELECT COUNT(*)::bigint AS count FROM ${quoteIdent("public")}.${quoteIdent(tableName)}`
  );
  return Number(result.rows[0].count);
}

async function printVerification(remoteClient, localClient) {
  console.log("[sync] verification summary:");
  for (const tableName of CORE_TABLES) {
    const [remoteCount, localCount] = await Promise.all([
      getCount(remoteClient, tableName),
      getCount(localClient, tableName),
    ]);
    console.log(
      `  - ${tableName}: remote=${remoteCount} local=${localCount}`
    );
  }

  const orphanResult = await localClient.query(`
    SELECT COUNT(*)::bigint AS count
    FROM ${quoteIdent("public")}.${quoteIdent("card_transactions")} t
    LEFT JOIN ${quoteIdent("public")}.${quoteIdent("students")} s
      ON s.${quoteIdent("student_no")} = t.${quoteIdent("student_no")}
    WHERE s.${quoteIdent("student_no")} IS NULL
  `);
  console.log(
    `  - card_transactions unmatched students: ${orphanResult.rows[0].count}`
  );
}

async function main() {
  const localDatabaseUrl = process.env.DATABASE_URL;
  const remoteDatabaseUrl = process.env.REMOTE_DATABASE_URL;

  if (!localDatabaseUrl) {
    throw new Error("DATABASE_URL is not set.");
  }
  if (!remoteDatabaseUrl) {
    throw new Error("REMOTE_DATABASE_URL is not set.");
  }

  const localClient = new Client({
    connectionString: localDatabaseUrl,
    statement_timeout: 0,
    query_timeout: 0,
  });
  const remoteClient = new Client({
    connectionString: remoteDatabaseUrl,
    statement_timeout: 0,
    query_timeout: 0,
  });

  await localClient.connect();
  await remoteClient.connect();

  try {
    await alignLocalSchema(localClient);
    await truncateLocalTables(localClient, CLEANUP_TABLES, "business cleanup");

    for (const tableName of CORE_TABLES) {
      await syncTable(remoteClient, localClient, tableName);
    }

    await printVerification(remoteClient, localClient);
    console.log("[sync] remote core tables synced to local.");
  } finally {
    await Promise.allSettled([localClient.end(), remoteClient.end()]);
  }
}

main().catch((error) => {
  console.error("[sync] failed:", error);
  process.exit(1);
});
