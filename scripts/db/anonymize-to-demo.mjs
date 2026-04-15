import process from "node:process";
import { URL } from "node:url";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";

import dotenv from "dotenv";
import pg from "pg";

dotenv.config();

const { Client } = pg;

const CORE_TABLES = ["students", "counselor_classes", "card_transactions"];
const RESET_EXCLUDE_TABLES = new Set(["_prisma_migrations"]);
const CONFIG_TABLES = [
  "sso_auth_configs",
  "llm_model_configs",
  "stat_rules",
  "stat_rule_conditions",
];

const BATCH_SIZE = Math.max(
  1,
  Number.parseInt(process.env.ANONYMIZE_BATCH_SIZE ?? "5000", 10)
);
const PROGRESS_EVERY = Math.max(
  BATCH_SIZE,
  Number.parseInt(process.env.ANONYMIZE_PROGRESS_EVERY ?? "50000", 10)
);
const PARAMETER_LIMIT = 65535;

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

function getInsertBatchLimit(columnCount) {
  if (columnCount <= 0) {
    return 1;
  }
  return Math.max(1, Math.floor(PARAMETER_LIMIT / columnCount));
}

function normalizeDbIdentity(connectionString) {
  const url = new URL(connectionString);
  const protocol = url.protocol.toLowerCase();
  const username = decodeURIComponent(url.username || "");
  const hostname = (url.hostname || "").toLowerCase();
  const port = url.port || "5432";
  const dbName = url.pathname.replace(/^\//, "");
  return `${protocol}//${username}@${hostname}:${port}/${dbName}`;
}

function sha256Hex(input) {
  return createHash("sha256").update(input).digest("hex");
}

function digitsFromHex(hex, length) {
  let output = "";
  let round = 0;
  while (output.length < length) {
    const current = round === 0 ? hex : sha256Hex(`${hex}:${round}`);
    for (const char of current) {
      output += String(parseInt(char, 16) % 10);
      if (output.length >= length) {
        break;
      }
    }
    round += 1;
  }
  return output;
}

function hashToInt(hex, chunk = 0) {
  const normalized = String(hex || "");
  if (!normalized) {
    return 0;
  }
  const start = (chunk * 8) % Math.max(8, normalized.length);
  const part = normalized.slice(start, start + 8).padEnd(8, "0");
  return Number.parseInt(part, 16);
}

function normalizeText(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const normalized = String(value).trim();
  return normalized ? normalized : null;
}

const CHINESE_SURNAMES = [
  "赵",
  "钱",
  "孙",
  "李",
  "周",
  "吴",
  "郑",
  "王",
  "冯",
  "陈",
  "褚",
  "卫",
  "蒋",
  "沈",
  "韩",
  "杨",
  "朱",
  "秦",
  "尤",
  "许",
  "何",
  "吕",
  "施",
  "张",
  "孔",
  "曹",
  "严",
  "华",
  "金",
  "魏",
  "陶",
  "姜",
  "戚",
  "谢",
  "邹",
  "喻",
  "柏",
  "水",
  "窦",
  "章",
  "云",
  "苏",
  "潘",
  "葛",
  "奚",
  "范",
  "彭",
  "郎",
  "鲁",
  "韦",
  "昌",
  "马",
  "苗",
  "凤",
  "花",
  "方",
  "俞",
  "任",
  "袁",
  "柳",
  "酆",
  "鲍",
  "史",
  "唐",
  "费",
  "廉",
  "岑",
  "薛",
  "雷",
  "贺",
  "倪",
  "汤",
  "滕",
  "殷",
  "罗",
  "毕",
  "郝",
  "安",
  "常",
  "乐",
  "于",
  "时",
  "傅",
  "皮",
  "卞",
  "齐",
  "康",
  "伍",
  "余",
  "元",
  "卜",
  "顾",
  "孟",
  "平",
  "黄",
  "和",
  "穆",
  "萧",
  "尹",
  "姚",
  "邵",
  "湛",
  "汪",
  "祁",
  "毛",
  "禹",
  "狄",
  "米",
  "贝",
  "明",
  "臧",
  "计",
  "伏",
  "成",
  "戴",
  "谈",
  "宋",
  "茅",
  "庞",
  "熊",
  "纪",
  "舒",
  "屈",
  "项",
  "祝",
  "董",
  "梁",
];

const CHINESE_GIVEN_CHARS = [
  "子",
  "文",
  "一",
  "雨",
  "可",
  "欣",
  "思",
  "梓",
  "宇",
  "晨",
  "浩",
  "俊",
  "轩",
  "泽",
  "嘉",
  "彦",
  "博",
  "宁",
  "佳",
  "哲",
  "铭",
  "雅",
  "诗",
  "梦",
  "怡",
  "悦",
  "涵",
  "语",
  "静",
  "欣",
  "睿",
  "琪",
  "萱",
  "雪",
  "彤",
  "航",
  "阳",
  "昊",
  "昕",
  "煜",
  "越",
  "辰",
  "杭",
  "林",
  "森",
  "霖",
  "诚",
  "然",
  "清",
  "逸",
  "恒",
  "萌",
  "潇",
  "祺",
  "凡",
  "琳",
  "妍",
  "倩",
  "颖",
  "瑶",
  "婕",
  "瑾",
  "璇",
  "婉",
  "婷",
  "钰",
  "珂",
  "凯",
  "航",
  "龙",
  "康",
  "昀",
  "皓",
  "源",
  "承",
  "致",
  "川",
  "峰",
  "炜",
  "祎",
  "恩",
  "弘",
  "臻",
  "珺",
  "奕",
  "岚",
  "婧",
  "璟",
  "祯",
  "韵",
  "芷",
  "若",
  "澄",
  "霏",
  "以",
  "思",
  "书",
  "闻",
  "知",
  "行",
  "远",
  "川",
  "宁",
  "安",
  "希",
  "望",
  "成",
  "卓",
  "朗",
  "明",
  "健",
  "立",
  "言",
  "心",
  "然",
  "维",
  "正",
  "新",
];

const COLLEGE_NAME_POOL = [
  "计算机与人工智能学院",
  "软件学院",
  "数据科学学院",
  "信息工程学院",
  "电子与电气工程学院",
  "自动化学院",
  "机械工程学院",
  "材料科学与工程学院",
  "能源与动力工程学院",
  "土木与交通工程学院",
  "建筑与城市规划学院",
  "环境与资源学院",
  "海洋科学与技术学院",
  "生命科学学院",
  "化学化工学院",
  "食品科学与工程学院",
  "经济学院",
  "管理学院",
  "金融学院",
  "外国语学院",
  "法学院",
  "公共管理学院",
  "数学与统计学院",
  "物理与光电工程学院",
  "新闻与传播学院",
  "艺术与设计学院",
  "体育学院",
  "马克思主义学院",
  "农学院",
  "生物医药学院",
];

const MAJOR_POOLS = {
  computing: [
    "计算机科学与技术",
    "软件工程",
    "网络工程",
    "数据科学与大数据技术",
    "人工智能",
    "信息安全",
    "物联网工程",
    "数字媒体技术",
    "智能科学与技术",
    "电子信息工程",
    "通信工程",
    "空间信息与数字技术",
  ],
  engineering: [
    "机械设计制造及其自动化",
    "电气工程及其自动化",
    "自动化",
    "机器人工程",
    "测控技术与仪器",
    "能源与动力工程",
    "建筑环境与能源应用工程",
    "工业工程",
    "土木工程",
    "交通工程",
    "包装工程",
    "材料成型及控制工程",
  ],
  marine: [
    "海洋科学",
    "海洋技术",
    "海洋资源与环境",
    "海洋渔业科学与技术",
    "水产养殖学",
    "水族科学与技术",
    "航海技术",
    "船舶与海洋工程",
  ],
  business: [
    "会计学",
    "金融学",
    "国际经济与贸易",
    "市场营销",
    "工商管理",
    "物流管理",
    "农林经济管理",
    "行政管理",
    "信息管理与信息系统",
    "电子商务",
    "财务管理",
    "经济统计学",
  ],
  language: [
    "英语",
    "日语",
    "商务英语",
    "翻译",
    "汉语言文学",
    "新闻学",
    "传播学",
    "网络与新媒体",
    "法语",
    "俄语",
  ],
  life: [
    "食品科学与工程",
    "食品质量与安全",
    "生物科学",
    "生物技术",
    "生物制药",
    "生态学",
    "环境科学与工程",
    "生物工程",
    "药学",
    "应用化学",
  ],
  social: [
    "法学",
    "社会工作",
    "公共事业管理",
    "思想政治教育",
    "劳动与社会保障",
    "行政管理",
    "知识产权",
    "国际事务与国际关系",
  ],
  general: [
    "统计学",
    "数学与应用数学",
    "应用物理学",
    "信息与计算科学",
    "应用心理学",
    "教育技术学",
    "工程管理",
    "健康服务与管理",
  ],
};

function createAnonymizer(salt) {
  const cache = new Map();
  const studentNoMap = new Map();
  const studentNoUsed = new Set();
  const counselorNoMap = new Map();
  const counselorNoUsed = new Set();
  const collegeAliasByCode = new Map();
  const collegeAliasByName = new Map();
  const usedCollegeCodes = new Set();
  const usedCollegeNames = new Set();
  const mappedColleges = [];
  const majorMap = new Map();
  const classNameMap = new Map();
  const classNameUsedByGrade = new Map();

  function mapToken(domain, value, { prefix = "", maxLength = 64 } = {}) {
    if (value === null || value === undefined) {
      return null;
    }

    const source = String(value);
    const cacheKey = `${domain}::${source}::${prefix}::${maxLength}`;
    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }

    const hash = sha256Hex(`${salt}:${domain}:${source}`);
    const token = `${prefix}${hash}`.slice(0, maxLength);
    cache.set(cacheKey, token);
    return token;
  }

  function mapLabel(
    domain,
    value,
    { labelPrefix, maxLength, tokenLength = 10 }
  ) {
    if (value === null || value === undefined) {
      return null;
    }
    const token = mapToken(domain, value, {
      prefix: "",
      maxLength: tokenLength,
    });
    return `${labelPrefix}${token}`.slice(0, maxLength);
  }

  function mapChineseName(domain, value, { maxLength = 64 } = {}) {
    const source = normalizeText(value);
    if (!source) {
      return null;
    }

    const cacheKey = `${domain}::zh_name::${source}::${maxLength}`;
    if (cache.has(cacheKey)) {
      return cache.get(cacheKey);
    }

    const hash = sha256Hex(`${salt}:${domain}:${source}`);
    const surname = CHINESE_SURNAMES[hashToInt(hash, 0) % CHINESE_SURNAMES.length];
    const given1 =
      CHINESE_GIVEN_CHARS[hashToInt(hash, 1) % CHINESE_GIVEN_CHARS.length];
    const given2 =
      CHINESE_GIVEN_CHARS[hashToInt(hash, 2) % CHINESE_GIVEN_CHARS.length];
    const useDoubleGivenName = hashToInt(hash, 3) % 100 < 62;

    const output = `${surname}${given1}${useDoubleGivenName ? given2 : ""}`.slice(
      0,
      maxLength
    );
    cache.set(cacheKey, output);
    return output;
  }

  function mapStudentNo(value) {
    const source = normalizeText(value);
    if (!source) {
      return null;
    }

    if (studentNoMap.has(source)) {
      return studentNoMap.get(source);
    }

    const length = Math.max(6, Math.min(32, source.length));
    for (let attempt = 0; attempt < 256; attempt += 1) {
      const hash = sha256Hex(`${salt}:student_no:${source}:${attempt}`);
      let candidate = digitsFromHex(hash, length);
      if (candidate[0] === "0") {
        candidate = `8${candidate.slice(1)}`;
      }

      if (studentNoUsed.has(candidate)) {
        continue;
      }

      studentNoMap.set(source, candidate);
      studentNoUsed.add(candidate);
      return candidate;
    }

    throw new Error(`Failed to build unique anonymized student_no for ${source}`);
  }

  function mapCounselorNo(value) {
    const source = normalizeText(value);
    if (!source) {
      return null;
    }

    if (counselorNoMap.has(source)) {
      return counselorNoMap.get(source);
    }

    const length = 8;
    for (let attempt = 0; attempt < 256; attempt += 1) {
      const hash = sha256Hex(`${salt}:counselor_no:${source}:${attempt}`);
      let candidate = digitsFromHex(hash, length);
      if (candidate[0] === "0") {
        candidate = `${(hashToInt(hash, 4) % 9) + 1}${candidate.slice(1)}`;
      }
      if (counselorNoUsed.has(candidate)) {
        continue;
      }
      counselorNoMap.set(source, candidate);
      counselorNoUsed.add(candidate);
      return candidate;
    }

    throw new Error(`Failed to build unique anonymized counselor_no for ${source}`);
  }

  function createCollegeAlias(seed) {
    let code = null;
    for (let attempt = 0; attempt < 1024; attempt += 1) {
      const hash = sha256Hex(`${salt}:college_code:${seed}:${attempt}`);
      const length = 6 + (hashToInt(hash, 0) % 3);
      let candidate = digitsFromHex(hash, length);
      if (candidate[0] === "0") {
        candidate = `${(hashToInt(hash, 2) % 9) + 1}${candidate.slice(1)}`;
      }
      if (usedCollegeCodes.has(candidate)) {
        continue;
      }
      code = candidate;
      usedCollegeCodes.add(candidate);
      break;
    }

    if (!code) {
      throw new Error(`Failed to allocate college code for seed=${seed}`);
    }

    let name = null;
    for (let attempt = 0; attempt < COLLEGE_NAME_POOL.length * 4; attempt += 1) {
      const hash = sha256Hex(`${salt}:college_name:${seed}:${attempt}`);
      const index = (hashToInt(hash, 1) + attempt) % COLLEGE_NAME_POOL.length;
      const candidate = COLLEGE_NAME_POOL[index];
      if (usedCollegeNames.has(candidate)) {
        continue;
      }
      name = candidate;
      usedCollegeNames.add(candidate);
      break;
    }

    if (!name) {
      const fallbackHash = sha256Hex(`${salt}:college_name_fallback:${seed}`);
      const codeSuffix = digitsFromHex(fallbackHash, 2);
      name = `现代应用学院${codeSuffix}`;
    }

    const alias = {
      college_code: code,
      college_name: name,
    };
    mappedColleges.push(alias);
    return alias;
  }

  function mapCollege(collegeCode, collegeName) {
    const codeKey = normalizeText(collegeCode);
    const nameKey = normalizeText(collegeName);

    if (codeKey && collegeAliasByCode.has(codeKey)) {
      return collegeAliasByCode.get(codeKey);
    }
    if (!codeKey && nameKey && collegeAliasByName.has(nameKey)) {
      return collegeAliasByName.get(nameKey);
    }

    const seed = `${codeKey ?? ""}|${nameKey ?? ""}`;
    const alias = createCollegeAlias(seed || "unknown_college");

    if (codeKey) {
      collegeAliasByCode.set(codeKey, alias);
    }
    if (nameKey) {
      collegeAliasByName.set(nameKey, alias);
    }
    return alias;
  }

  function pickExistingCollege(seed) {
    if (mappedColleges.length === 0) {
      return createCollegeAlias(`seedless:${seed}`);
    }
    const hash = sha256Hex(`${salt}:pick_college:${seed}`);
    return mappedColleges[hashToInt(hash, 0) % mappedColleges.length];
  }

  function detectMajorCategory(majorName) {
    const value = String(majorName || "");
    if (/海洋|水产|渔业|航海|船舶/.test(value)) {
      return "marine";
    }
    if (/计算机|软件|数据|人工智能|网络|信息|数字|电子|通信|空间/.test(value)) {
      return "computing";
    }
    if (
      /机械|自动化|电气|机器人|测控|动力|能源|土木|交通|材料|工业|建筑|工程/.test(
        value
      )
    ) {
      return "engineering";
    }
    if (/会计|金融|经济|营销|管理|物流|贸易|财务|工商/.test(value)) {
      return "business";
    }
    if (/英语|日语|外语|翻译|文学|新闻|传播|媒体/.test(value)) {
      return "language";
    }
    if (/食品|生物|生态|化学|药|环境/.test(value)) {
      return "life";
    }
    if (/法|社会|公共|政治|关系|保障/.test(value)) {
      return "social";
    }
    return "general";
  }

  function mapMajorName(value, { seed = null } = {}) {
    const sourceMajor = normalizeText(value);
    const sourceKey = sourceMajor ?? normalizeText(seed);
    if (!sourceKey) {
      return "数据科学与大数据技术";
    }

    if (majorMap.has(sourceKey)) {
      return majorMap.get(sourceKey);
    }

    const category = detectMajorCategory(sourceMajor ?? sourceKey);
    const pool = MAJOR_POOLS[category] ?? MAJOR_POOLS.general;
    const hash = sha256Hex(`${salt}:major:${sourceKey}:${category}`);
    const major = pool[hashToInt(hash, 0) % pool.length].slice(0, 128);
    majorMap.set(sourceKey, major);
    return major;
  }

  function mapClassName(grade, className) {
    const normalizedGrade = normalizeText(grade) ?? "2024";
    const normalizedClass = normalizeText(className) ?? "缺省班级";
    const sourceKey = `${normalizedGrade}|${normalizedClass}`;
    if (classNameMap.has(sourceKey)) {
      return classNameMap.get(sourceKey);
    }

    if (!classNameUsedByGrade.has(normalizedGrade)) {
      classNameUsedByGrade.set(normalizedGrade, new Set());
    }
    const used = classNameUsedByGrade.get(normalizedGrade);

    for (let attempt = 0; attempt < 4096; attempt += 1) {
      const hash = sha256Hex(`${salt}:class_name:${sourceKey}:${attempt}`);
      const seq = String((hashToInt(hash, 0) % 999) + 1).padStart(3, "0");
      const candidate = `${normalizedGrade}级${seq}班`;
      if (used.has(candidate)) {
        continue;
      }
      used.add(candidate);
      classNameMap.set(sourceKey, candidate);
      return candidate;
    }

    throw new Error(`Failed to build class_name for ${sourceKey}`);
  }

  function pickGrade(seed, gradeCandidates) {
    const normalized = Array.from(
      new Set(
        (gradeCandidates || [])
          .map((grade) => normalizeText(grade))
          .filter((grade) => !!grade)
      )
    );
    const pool = normalized.length > 0 ? normalized : ["2022", "2023", "2024", "2025"];
    const hash = sha256Hex(`${salt}:grade:${seed}`);
    return pool[hashToInt(hash, 0) % pool.length];
  }

  return {
    mapToken,
    mapLabel,
    mapStudentNo,
    mapCounselorNo,
    mapStudentName: (value) =>
      mapChineseName("student_name", value, {
        maxLength: 64,
      }),
    mapCounselorName: (value) =>
      mapChineseName("counselor_name", value, {
        maxLength: 64,
      }),
    mapCollege,
    pickExistingCollege,
    mapMajorName,
    mapClassName,
    pickGrade,
  };
}

async function runCommand(command, args, env = {}) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: {
        ...process.env,
        ...env,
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
          `Command failed: ${[command, ...args].join(" ")}, exit code=${code ?? "unknown"}`
        )
      );
    });
  });
}

async function ensureDatabaseExists(demoDatabaseUrl) {
  const demoUrl = new URL(demoDatabaseUrl);
  const demoDbName = demoUrl.pathname.replace(/^\//, "");
  if (!demoDbName) {
    throw new Error("DEMO_DATABASE_URL must include a database name.");
  }

  const adminUrl = new URL(demoDatabaseUrl);
  adminUrl.pathname = "/postgres";
  adminUrl.search = "";

  const adminClient = new Client({
    connectionString: adminUrl.toString(),
    statement_timeout: 0,
    query_timeout: 0,
  });

  await adminClient.connect();
  try {
    const existsResult = await adminClient.query(
      "SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = $1) AS exists",
      [demoDbName]
    );
    if (!existsResult.rows?.[0]?.exists) {
      await adminClient.query(`CREATE DATABASE ${quoteIdent(demoDbName)}`);
      console.log(`[anonymize] created demo database: ${demoDbName}`);
    }
  } finally {
    await adminClient.end();
  }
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

async function truncateTargetTables(client, tableNames) {
  if (tableNames.length === 0) {
    return;
  }

  const qualified = tableNames.map(
    (tableName) => `${quoteIdent("public")}.${quoteIdent(tableName)}`
  );

  console.log(
    `[anonymize] truncating demo tables (${tableNames.length}): ${tableNames.join(", ")}`
  );
  await client.query(
    `TRUNCATE TABLE ${qualified.join(", ")} RESTART IDENTITY CASCADE`
  );
}

async function insertRows(client, tableName, columns, rows) {
  if (rows.length === 0) {
    return;
  }

  const values = [];
  const placeholders = rows.map((row, rowIndex) => {
    const rowPlaceholders = columns.map((columnName, columnIndex) => {
      let value = row[columnName];
      if (value === undefined) {
        value = null;
      }

      // pg treats JS Array as postgres array literal by default. For JSON columns
      // that contain top-level arrays, force JSON text to avoid invalid syntax.
      if (
        value !== null &&
        (Array.isArray(value) ||
          (typeof value === "object" &&
            !(value instanceof Date) &&
            !Buffer.isBuffer(value)))
      ) {
        value = JSON.stringify(value);
      }

      values.push(value);
      return `$${rowIndex * columns.length + columnIndex + 1}`;
    });
    return `(${rowPlaceholders.join(", ")})`;
  });

  const quotedColumns = columns.map(quoteIdent).join(", ");
  await client.query(
    `INSERT INTO ${quoteIdent("public")}.${quoteIdent(
      tableName
    )} (${quotedColumns}) VALUES ${placeholders.join(", ")}`,
    values
  );
}

async function syncSerialSequence(client, tableName, idColumn = "id") {
  const sequenceResult = await client.query(
    "SELECT pg_get_serial_sequence($1, $2) AS sequence_name",
    [`public.${tableName}`, idColumn]
  );
  const sequenceName = sequenceResult.rows?.[0]?.sequence_name;
  if (!sequenceName) {
    return;
  }

  await client.query(
    `
      SELECT setval(
        $1,
        (SELECT MAX(${quoteIdent(idColumn)}) FROM ${quoteIdent("public")}.${quoteIdent(
          tableName
        )}),
        true
      )
    `,
    [sequenceName]
  );
}

async function copyConfigTable(sourceClient, targetClient, tableName) {
  const [sourceColumns, targetColumns] = await Promise.all([
    getTableColumns(sourceClient, tableName),
    getTableColumns(targetClient, tableName),
  ]);

  if (sourceColumns.length === 0 || targetColumns.length === 0) {
    console.log(`[anonymize] config table skipped (not found): ${tableName}`);
    return;
  }

  const targetColumnSet = new Set(targetColumns);
  const sharedColumns = sourceColumns.filter((column) =>
    targetColumnSet.has(column)
  );
  if (sharedColumns.length === 0) {
    console.log(`[anonymize] config table skipped (no shared columns): ${tableName}`);
    return;
  }

  const quotedColumns = sharedColumns.map(quoteIdent).join(", ");
  const sourceRowsResult = await sourceClient.query(
    `SELECT ${quotedColumns} FROM ${quoteIdent("public")}.${quoteIdent(tableName)}`
  );
  const sourceRows = sourceRowsResult.rows;

  if (sourceRows.length === 0) {
    console.log(`[anonymize] config table copied: ${tableName} rows=0`);
    return;
  }

  const batchLimit = getInsertBatchLimit(sharedColumns.length);
  for (let offset = 0; offset < sourceRows.length; offset += batchLimit) {
    const chunk = sourceRows.slice(offset, offset + batchLimit);
    await insertRows(targetClient, tableName, sharedColumns, chunk);
  }

  if (sharedColumns.includes("id")) {
    await syncSerialSequence(targetClient, tableName, "id");
  }

  console.log(
    `[anonymize] config table copied: ${tableName} rows=${sourceRows.length}`
  );
}

async function copyConfigTables(sourceClient, targetClient) {
  for (const tableName of CONFIG_TABLES) {
    await copyConfigTable(sourceClient, targetClient, tableName);
  }
}

async function importStudents(sourceClient, targetClient, anonymizer) {
  const result = await sourceClient.query(`
    SELECT
      student_no,
      name,
      college_code,
      college_name,
      major_name,
      grade,
      class_name,
      status,
      mz,
      jg,
      created_at,
      updated_at
    FROM public.students
    ORDER BY student_no
  `);

  const gradeCandidates = Array.from(
    new Set(
      result.rows
        .map((row) => normalizeText(row.grade))
        .filter((grade) => !!grade)
    )
  );

  const transformed = result.rows.map((row) => ({
    student_no: anonymizer.mapStudentNo(row.student_no),
    name: anonymizer.mapStudentName(row.name),
    ...anonymizer.mapCollege(row.college_code, row.college_name),
    major_name: anonymizer.mapMajorName(row.major_name),
    grade: row.grade,
    class_name: anonymizer.mapClassName(row.grade, row.class_name),
    status: row.status,
    mz:
      row.mz === null
        ? null
        : anonymizer.mapLabel("student_mz", row.mz, {
            labelPrefix: "民族",
            maxLength: 255,
            tokenLength: 8,
          }),
    jg:
      row.jg === null
        ? null
        : anonymizer.mapLabel("student_jg", row.jg, {
            labelPrefix: "籍贯",
            maxLength: 255,
            tokenLength: 10,
          }),
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  const columns = [
    "student_no",
    "name",
    "college_code",
    "college_name",
    "major_name",
    "grade",
    "class_name",
    "status",
    "mz",
    "jg",
    "created_at",
    "updated_at",
  ];

  const batchLimit = getInsertBatchLimit(columns.length);
  for (let offset = 0; offset < transformed.length; offset += batchLimit) {
    const chunk = transformed.slice(offset, offset + batchLimit);
    await insertRows(targetClient, "students", columns, chunk);
  }

  console.log(`[anonymize] students imported: ${transformed.length}`);
  return {
    gradeCandidates,
  };
}

async function importCounselorClasses(sourceClient, targetClient, anonymizer) {
  const result = await sourceClient.query(`
    SELECT
      id,
      counselor_no,
      counselor_name,
      grade,
      class_name,
      is_active,
      created_at,
      updated_at
    FROM public.counselor_classes
    ORDER BY id
  `);

  const transformed = result.rows.map((row) => ({
    id: anonymizer.mapToken("counselor_class_id", row.id, {
      prefix: "cc_",
      maxLength: 200,
    }),
    counselor_no: anonymizer.mapCounselorNo(row.counselor_no),
    counselor_name: anonymizer.mapCounselorName(row.counselor_name),
    grade: row.grade,
    class_name: anonymizer.mapClassName(row.grade, row.class_name),
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));

  const columns = [
    "id",
    "counselor_no",
    "counselor_name",
    "grade",
    "class_name",
    "is_active",
    "created_at",
    "updated_at",
  ];

  const batchLimit = getInsertBatchLimit(columns.length);
  for (let offset = 0; offset < transformed.length; offset += batchLimit) {
    const chunk = transformed.slice(offset, offset + batchLimit);
    await insertRows(targetClient, "counselor_classes", columns, chunk);
  }

  console.log(`[anonymize] counselor_classes imported: ${transformed.length}`);
}

async function importSupplementalStudentsFromTransactions(
  sourceClient,
  targetClient,
  anonymizer,
  gradeCandidates
) {
  const result = await sourceClient.query(`
    SELECT
      t.student_no,
      MIN(t.created_at) AS created_at,
      MAX(t.created_at) AS updated_at
    FROM public.card_transactions t
    LEFT JOIN public.students s
      ON s.student_no = t.student_no
    WHERE s.student_no IS NULL
    GROUP BY t.student_no
    ORDER BY t.student_no
  `);

  if (result.rows.length === 0) {
    console.log("[anonymize] supplemental students imported from transactions: 0");
    return;
  }

  const transformed = result.rows.map((row) => {
    const sourceStudentNo = normalizeText(row.student_no);
    const seed = `txn_orphan:${sourceStudentNo}`;
    const grade = anonymizer.pickGrade(seed, gradeCandidates);
    const college = anonymizer.pickExistingCollege(seed);
    return {
      student_no: anonymizer.mapStudentNo(sourceStudentNo),
      name: anonymizer.mapStudentName(seed),
      college_code: college.college_code,
      college_name: college.college_name,
      major_name: anonymizer.mapMajorName(null, {
        seed,
      }),
      grade,
      class_name: anonymizer.mapClassName(grade, seed),
      status: "ACTIVE",
      mz: null,
      jg: null,
      created_at: row.created_at ?? new Date(),
      updated_at: row.updated_at ?? row.created_at ?? new Date(),
    };
  });

  const columns = [
    "student_no",
    "name",
    "college_code",
    "college_name",
    "major_name",
    "grade",
    "class_name",
    "status",
    "mz",
    "jg",
    "created_at",
    "updated_at",
  ];

  const batchLimit = getInsertBatchLimit(columns.length);
  for (let offset = 0; offset < transformed.length; offset += batchLimit) {
    const chunk = transformed.slice(offset, offset + batchLimit);
    await insertRows(targetClient, "students", columns, chunk);
  }

  console.log(
    `[anonymize] supplemental students imported from transactions: ${transformed.length}`
  );
}

async function importCardTransactions(sourceClient, targetClient, anonymizer) {
  const columns = [
    "id",
    "source_txn_id",
    "student_no",
    "txn_time",
    "amount",
    "terminal_name",
    "txn_type",
    "txn_status",
    "created_at",
  ];
  const batchLimit = Math.max(
    1,
    Math.min(BATCH_SIZE, getInsertBatchLimit(columns.length))
  );

  await sourceClient.query("BEGIN READ ONLY");
  await sourceClient.query(`
    DECLARE tx_cursor NO SCROLL CURSOR FOR
    SELECT
      id,
      source_txn_id,
      student_no,
      txn_time,
      amount,
      terminal_name,
      txn_type,
      txn_status,
      created_at
    FROM public.card_transactions
  `);

  let rowCount = 0;

  try {
    while (true) {
      const fetchResult = await sourceClient.query(
        `FETCH FORWARD ${batchLimit} FROM tx_cursor`
      );
      if (fetchResult.rows.length === 0) {
        break;
      }

      const transformed = fetchResult.rows.map((row) => ({
        id: anonymizer.mapToken("card_txn_id", row.id, {
          prefix: "txn_",
          maxLength: 200,
        }),
        source_txn_id: anonymizer.mapToken("source_txn_id", row.source_txn_id, {
          prefix: "src_",
          maxLength: 200,
        }),
        student_no: anonymizer.mapStudentNo(row.student_no),
        txn_time: row.txn_time,
        amount: row.amount,
        terminal_name:
          row.terminal_name === null
            ? null
            : anonymizer.mapLabel("terminal_name", row.terminal_name, {
                labelPrefix: "终端",
                maxLength: 128,
                tokenLength: 10,
              }),
        txn_type: row.txn_type,
        txn_status: row.txn_status,
        created_at: row.created_at,
      }));

      await insertRows(targetClient, "card_transactions", columns, transformed);

      rowCount += fetchResult.rows.length;
      if (rowCount % PROGRESS_EVERY === 0) {
        console.log(`[anonymize] card_transactions imported: ${rowCount}`);
      }
    }

    await sourceClient.query("CLOSE tx_cursor");
    await sourceClient.query("COMMIT");
  } catch (error) {
    await sourceClient.query("ROLLBACK");
    throw error;
  }

  console.log(`[anonymize] card_transactions imported: ${rowCount}`);
}

async function printVerification(sourceClient, targetClient) {
  console.log("[anonymize] verification summary:");
  for (const tableName of CORE_TABLES) {
    const [sourceCountResult, targetCountResult] = await Promise.all([
      sourceClient.query(
        `SELECT COUNT(*)::bigint AS count FROM ${quoteIdent("public")}.${quoteIdent(
          tableName
        )}`
      ),
      targetClient.query(
        `SELECT COUNT(*)::bigint AS count FROM ${quoteIdent("public")}.${quoteIdent(
          tableName
        )}`
      ),
    ]);
    const sourceCount = Number(sourceCountResult.rows[0].count);
    const targetCount = Number(targetCountResult.rows[0].count);
    console.log(`  - ${tableName}: source=${sourceCount} demo=${targetCount}`);
  }

  const [orphanTxnInSource, orphanTxnInDemo] = await Promise.all([
    sourceClient.query(`
      SELECT COUNT(*)::bigint AS count
      FROM public.card_transactions t
      LEFT JOIN public.students s
        ON s.student_no = t.student_no
      WHERE s.student_no IS NULL
    `),
    targetClient.query(`
      SELECT COUNT(*)::bigint AS count
      FROM public.card_transactions t
      LEFT JOIN public.students s
        ON s.student_no = t.student_no
      WHERE s.student_no IS NULL
    `),
  ]);

  const sourceOrphanTxnCount = Number(orphanTxnInSource.rows[0].count);
  const demoOrphanTxnCount = Number(orphanTxnInDemo.rows[0].count);
  console.log(
    `  - txn_student_link: source_orphan=${sourceOrphanTxnCount} demo_orphan=${demoOrphanTxnCount}`
  );
}

async function main() {
  const sourceDatabaseUrl = requireEnv("DATABASE_URL");
  const demoDatabaseUrl = requireEnv("DEMO_DATABASE_URL");
  const anonymizeSalt = requireEnv("ANONYMIZE_SALT");
  requireEnv("INITIAL_ADMIN_EMAIL");
  requireEnv("INITIAL_ADMIN_PASSWORD");

  if (
    normalizeDbIdentity(sourceDatabaseUrl) ===
    normalizeDbIdentity(demoDatabaseUrl)
  ) {
    throw new Error(
      "DATABASE_URL and DEMO_DATABASE_URL point to the same database. Refuse to continue."
    );
  }

  await ensureDatabaseExists(demoDatabaseUrl);

  console.log("[anonymize] running migrations on demo database...");
  await runCommand("npx", ["prisma", "migrate", "deploy"], {
    DATABASE_URL: demoDatabaseUrl,
  });

  const sourceClient = new Client({
    connectionString: sourceDatabaseUrl,
    statement_timeout: 0,
    query_timeout: 0,
  });
  const targetClient = new Client({
    connectionString: demoDatabaseUrl,
    statement_timeout: 0,
    query_timeout: 0,
  });

  await sourceClient.connect();
  await targetClient.connect();

  try {
    const allTargetTables = await getPublicTables(targetClient);
    const truncateTables = allTargetTables.filter(
      (tableName) => !RESET_EXCLUDE_TABLES.has(tableName)
    );

    await targetClient.query("SET session_replication_role = replica");
    try {
      await truncateTargetTables(targetClient, truncateTables);

      const anonymizer = createAnonymizer(anonymizeSalt);
      const { gradeCandidates } = await importStudents(
        sourceClient,
        targetClient,
        anonymizer
      );
      await importSupplementalStudentsFromTransactions(
        sourceClient,
        targetClient,
        anonymizer,
        gradeCandidates
      );
      await importCounselorClasses(sourceClient, targetClient, anonymizer);
      await importCardTransactions(sourceClient, targetClient, anonymizer);
      await copyConfigTables(sourceClient, targetClient);
    } finally {
      await targetClient.query("SET session_replication_role = DEFAULT");
    }

    console.log("[anonymize] seeding demo admin user...");
    await runCommand(process.execPath, ["scripts/seed-admin.mjs"], {
      DATABASE_URL: demoDatabaseUrl,
    });

    console.log("[anonymize] seeding default rule...");
    await runCommand(process.execPath, ["scripts/seed-default-rule.mjs"], {
      DATABASE_URL: demoDatabaseUrl,
    });

    await printVerification(sourceClient, targetClient);
    console.log("[anonymize] demo database is ready.");
  } finally {
    await Promise.allSettled([sourceClient.end(), targetClient.end()]);
  }
}

main().catch((error) => {
  console.error("[anonymize] failed:", error);
  process.exit(1);
});
