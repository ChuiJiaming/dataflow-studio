import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import readline from "node:readline";

import pg from "pg";

const { Client } = pg;

const TARGET_BATCH_SIZE = Math.max(
  1,
  Number.parseInt(process.env.IMPORT_BATCH_SIZE ?? "500", 10)
);
const MAX_INSERT_PARAMS = 60000;

function quoteIdent(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function normalizeParamValue(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeParamValue(item));
  }
  if (typeof value === "object") {
    return JSON.stringify(value);
  }
  return value;
}

function getInsertBatchLimit(columnsCount) {
  const safeColumnsCount = Math.max(1, columnsCount);
  const maxByParamLimit = Math.max(
    1,
    Math.floor(MAX_INSERT_PARAMS / safeColumnsCount)
  );
  return Math.max(1, Math.min(TARGET_BATCH_SIZE, maxByParamLimit));
}

async function forEachNdjsonLine(snapshotPath, onEvent) {
  const stream = fs.createReadStream(snapshotPath, { encoding: "utf8" });
  const rl = readline.createInterface({
    input: stream,
    crlfDelay: Infinity,
  });

  let lineNo = 0;
  try {
    for await (const rawLine of rl) {
      lineNo += 1;
      const line = rawLine.trim();
      if (!line) {
        continue;
      }

      let event;
      try {
        event = JSON.parse(line);
      } catch (error) {
        throw new Error(
          `Invalid NDJSON at line ${lineNo}: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      }

      await onEvent(event, lineNo);
    }
  } finally {
    rl.close();
    stream.destroy();
  }
}

async function detectSnapshotFormat(snapshotPath) {
  const file = await fsPromises.open(snapshotPath, "r");
  try {
    const buffer = Buffer.alloc(8192);
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0);
    const preview = buffer.toString("utf8", 0, bytesRead);

    const newlineIndex = preview.indexOf("\n");
    if (newlineIndex === -1) {
      return "json";
    }

    const firstLine = preview.slice(0, newlineIndex).trim();
    if (!firstLine) {
      return "ndjson";
    }

    const parsed = JSON.parse(firstLine);
    if (parsed && typeof parsed === "object" && parsed.type) {
      return "ndjson";
    }
    return "json";
  } finally {
    await file.close();
  }
}

async function resetSequences(client) {
  const sequenceQuery = await client.query(`
    SELECT
      c.table_name,
      c.column_name,
      pg_get_serial_sequence(
        format('%I.%I', c.table_schema, c.table_name),
        c.column_name
      ) AS sequence_name
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.column_default LIKE 'nextval(%'
    ORDER BY c.table_name, c.column_name
  `);

  for (const row of sequenceQuery.rows) {
    if (!row.sequence_name) {
      continue;
    }

    const maxValueResult = await client.query(
      `SELECT COALESCE(MAX(${quoteIdent(row.column_name)}), 0)::bigint AS max_id
       FROM ${quoteIdent("public")}.${quoteIdent(row.table_name)}`
    );

    const nextValue = BigInt(maxValueResult.rows[0].max_id) + 1n;
    await client.query("SELECT setval($1, $2::bigint, false)", [
      row.sequence_name,
      nextValue.toString(),
    ]);
  }
}

async function insertRows(client, tableName, columns, rows) {
  if (rows.length === 0) {
    return;
  }

  const values = [];
  const placeholders = [];

  for (const row of rows) {
    const tuple = [];
    for (const columnName of columns) {
      values.push(normalizeParamValue(row[columnName]));
      tuple.push(`$${values.length}`);
    }
    placeholders.push(`(${tuple.join(", ")})`);
  }

  const insertSql = `INSERT INTO ${quoteIdent("public")}.${quoteIdent(
    tableName
  )} (${columns.map((column) => quoteIdent(column)).join(", ")}) VALUES ${placeholders.join(
    ", "
  )}`;
  await client.query(insertSql, values);
}

async function importNdjsonSnapshot(snapshotPath, localDatabaseUrl) {
  const tableSchemas = new Map();

  await forEachNdjsonLine(snapshotPath, async (event) => {
    if (event.type !== "table") {
      return;
    }

    const tableName = String(event.table ?? "").trim();
    const columns = Array.isArray(event.columns)
      ? event.columns.map((column) => String(column))
      : [];

    if (!tableName || columns.length === 0) {
      throw new Error(`Invalid table definition event: ${JSON.stringify(event)}`);
    }

    if (!tableSchemas.has(tableName)) {
      tableSchemas.set(tableName, columns);
    }
  });

  const tableNames = [...tableSchemas.keys()];
  if (tableNames.length === 0) {
    throw new Error("No tables found in snapshot.");
  }

  const client = new Client({
    connectionString: localDatabaseUrl,
    statement_timeout: 120000,
  });

  await client.connect();

  const localTableResult = await client.query(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
  `);
  const localTableSet = new Set(
    localTableResult.rows.map((row) => row.table_name)
  );
  const importTableNames = tableNames.filter((tableName) =>
    localTableSet.has(tableName)
  );
  const skippedTableNames = tableNames.filter(
    (tableName) => !localTableSet.has(tableName)
  );

  for (const tableName of skippedTableNames) {
    console.log(`[import-ndjson] skip table=${tableName} (not in local schema)`);
  }

  if (importTableNames.length === 0) {
    await client.end();
    throw new Error("No compatible tables found in local schema.");
  }

  const importTableSet = new Set(importTableNames);

  const batchLimits = new Map(
    importTableNames.map((tableName) => [
      tableName,
      getInsertBatchLimit(tableSchemas.get(tableName).length),
    ])
  );

  const pendingRows = new Map(
    importTableNames.map((tableName) => [tableName, []])
  );
  const insertedCounts = new Map(
    importTableNames.map((tableName) => [tableName, 0])
  );

  const flushTable = async (tableName) => {
    const rows = pendingRows.get(tableName);
    if (!rows || rows.length === 0) {
      return;
    }

    await insertRows(client, tableName, tableSchemas.get(tableName), rows);
    insertedCounts.set(tableName, insertedCounts.get(tableName) + rows.length);
    rows.length = 0;
  };

  try {
    await client.query("BEGIN");
    await client.query("SET session_replication_role = replica");

    const truncateSql = `TRUNCATE TABLE ${importTableNames
      .map((tableName) => `${quoteIdent("public")}.${quoteIdent(tableName)}`)
      .join(", ")} RESTART IDENTITY CASCADE`;
    await client.query(truncateSql);

    await forEachNdjsonLine(snapshotPath, async (event) => {
      if (event.type !== "row") {
        return;
      }

      const tableName = String(event.table ?? "").trim();
      const row = event.row;

      if (!importTableSet.has(tableName)) {
        return;
      }

      const rows = pendingRows.get(tableName);
      rows.push(row);

      if (rows.length >= batchLimits.get(tableName)) {
        await flushTable(tableName);
      }
    });

    for (const tableName of importTableNames) {
      await flushTable(tableName);
      console.log(
        `[import-ndjson] table=${tableName} rows=${insertedCounts.get(tableName)}`
      );
    }

    await resetSequences(client);
    await client.query("SET session_replication_role = DEFAULT");
    await client.query("COMMIT");
    console.log("[import-ndjson] restore completed.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

async function importLegacyJsonSnapshot(snapshotPath, localDatabaseUrl) {
  const snapshotRaw = await fsPromises.readFile(snapshotPath, "utf8");
  const snapshot = JSON.parse(snapshotRaw);
  const snapshotTableNames = Object.keys(snapshot.tables ?? {});
  if (snapshotTableNames.length === 0) {
    throw new Error("No tables found in snapshot.");
  }

  const client = new Client({
    connectionString: localDatabaseUrl,
    statement_timeout: 120000,
  });

  await client.connect();

  try {
    const localTableResult = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
    `);
    const localTableSet = new Set(
      localTableResult.rows.map((row) => row.table_name)
    );
    const tableNames = snapshotTableNames.filter((tableName) =>
      localTableSet.has(tableName)
    );
    const skippedTableNames = snapshotTableNames.filter(
      (tableName) => !localTableSet.has(tableName)
    );

    for (const tableName of skippedTableNames) {
      console.log(`[import-json] skip table=${tableName} (not in local schema)`);
    }

    if (tableNames.length === 0) {
      throw new Error("No compatible tables found in local schema.");
    }

    await client.query("BEGIN");
    await client.query("SET session_replication_role = replica");

    const truncateSql = `TRUNCATE TABLE ${tableNames
      .map((tableName) => `${quoteIdent("public")}.${quoteIdent(tableName)}`)
      .join(", ")} RESTART IDENTITY CASCADE`;
    await client.query(truncateSql);

    for (const tableName of tableNames) {
      const tableSnapshot = snapshot.tables[tableName];
      const rows = tableSnapshot.rows ?? [];
      const columns = tableSnapshot.columns ?? [];

      if (rows.length === 0 || columns.length === 0) {
        console.log(`[import-json] table=${tableName} rows=0 (skip)`);
        continue;
      }

      const batchLimit = getInsertBatchLimit(columns.length);
      for (let offset = 0; offset < rows.length; offset += batchLimit) {
        const chunk = rows.slice(offset, offset + batchLimit);
        await insertRows(client, tableName, columns, chunk);
      }

      console.log(`[import-json] table=${tableName} rows=${rows.length}`);
    }

    await resetSequences(client);
    await client.query("SET session_replication_role = DEFAULT");
    await client.query("COMMIT");
    console.log("[import-json] restore completed.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    await client.end();
  }
}

async function main() {
  const snapshotFile = process.argv[2];
  const localDatabaseUrl = process.argv[3];

  if (!snapshotFile || !localDatabaseUrl) {
    console.error(
      "Usage: node scripts/db/import-snapshot-to-local.mjs <snapshot.{ndjson|json}> <local-database-url>"
    );
    process.exit(1);
  }

  const snapshotPath = path.resolve(snapshotFile);
  const format = await detectSnapshotFormat(snapshotPath);

  if (format === "ndjson") {
    await importNdjsonSnapshot(snapshotPath, localDatabaseUrl);
    return;
  }

  await importLegacyJsonSnapshot(snapshotPath, localDatabaseUrl);
}

main().catch((error) => {
  console.error("[import] failed:", error);
  process.exit(1);
});
