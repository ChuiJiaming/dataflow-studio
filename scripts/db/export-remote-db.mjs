import { once } from "node:events";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import process from "node:process";

import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Client } = pg;
const FETCH_SIZE = Math.max(
  1,
  Number.parseInt(process.env.EXPORT_FETCH_SIZE ?? "5000", 10)
);
const PROGRESS_EVERY = Math.max(
  FETCH_SIZE,
  Number.parseInt(process.env.EXPORT_PROGRESS_EVERY ?? "50000", 10)
);

function usage() {
  console.error(
    "Usage: node scripts/db/export-remote-db.mjs <output-file.ndjson>"
  );
}

function quoteIdent(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

async function writeNdjsonLine(writer, payload) {
  const line = `${JSON.stringify(payload)}\n`;
  if (!writer.write(line, "utf8")) {
    await once(writer, "drain");
  }
}

async function closeWriter(writer) {
  writer.end();
  await once(writer, "finish");
}

async function exportTable({ client, writer, tableName }) {
  const columnResult = await client.query(
    `
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = $1
      ORDER BY ordinal_position
    `,
    [tableName]
  );
  const columns = columnResult.rows.map((item) => item.column_name);

  await writeNdjsonLine(writer, {
    type: "table",
    table: tableName,
    columns,
  });

  const qualifiedTable = `${quoteIdent("public")}.${quoteIdent(tableName)}`;

  await client.query("BEGIN READ ONLY");
  try {
    await client.query(
      `DECLARE export_cursor NO SCROLL CURSOR FOR SELECT * FROM ${qualifiedTable}`
    );

    let rowCount = 0;
    while (true) {
      const fetchResult = await client.query(
        `FETCH FORWARD ${FETCH_SIZE} FROM export_cursor`
      );
      if (fetchResult.rows.length === 0) {
        break;
      }

      for (const row of fetchResult.rows) {
        await writeNdjsonLine(writer, {
          type: "row",
          table: tableName,
          row,
        });
      }

      rowCount += fetchResult.rows.length;
      if (rowCount % PROGRESS_EVERY === 0) {
        console.log(
          `[export-ndjson] table=${tableName} rows_exported=${rowCount}`
        );
      }
    }

    await client.query("CLOSE export_cursor");
    await client.query("COMMIT");

    await writeNdjsonLine(writer, {
      type: "table_end",
      table: tableName,
      rowCount,
    });
    console.log(`[export-ndjson] table=${tableName} rows=${rowCount}`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function main() {
  const outputFile = process.argv[2];
  if (!outputFile) {
    usage();
    process.exit(1);
  }

  const databaseUrl =
    process.env.EXPORT_DATABASE_URL ??
    process.env.REMOTE_DATABASE_URL ??
    process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      "No export database URL is set. Expected EXPORT_DATABASE_URL, REMOTE_DATABASE_URL, or DATABASE_URL."
    );
  }

  const outputPath = path.resolve(outputFile);
  const tempPath = `${outputPath}.tmp`;
  await fsPromises.mkdir(path.dirname(outputPath), { recursive: true });

  const client = new Client({
    connectionString: databaseUrl,
    statement_timeout: 120000,
  });

  await client.connect();

  const writer = fs.createWriteStream(tempPath, {
    encoding: "utf8",
    flags: "w",
  });

  try {
    const tablesResult = await client.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);

    await writeNdjsonLine(writer, {
      type: "meta",
      version: 2,
      exportedAt: new Date().toISOString(),
      source: {
        databaseUrlMasked: databaseUrl.replace(/:[^:@/]+@/, ":***@"),
      },
    });

    for (const row of tablesResult.rows) {
      await exportTable({
        client,
        writer,
        tableName: row.table_name,
      });
    }

    await closeWriter(writer);
    await fsPromises.rename(tempPath, outputPath);
    console.log(`[export-ndjson] snapshot saved: ${outputPath}`);
  } catch (error) {
    writer.destroy();
    await fsPromises.rm(tempPath, { force: true });
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("[export-ndjson] failed:", error);
  process.exit(1);
});
