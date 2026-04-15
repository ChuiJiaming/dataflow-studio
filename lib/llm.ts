import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ENCRYPTION_VERSION = "v1";
const ENCRYPTION_ALGORITHM = "aes-256-gcm";
const ENCRYPTION_IV_BYTE_LENGTH = 12;
const ENCRYPTION_TAG_BYTE_LENGTH = 16;

export const LLM_MODEL_CONFIG_SINGLETON_KEY = "default";

function getEncryptionSecret() {
  const explicit = process.env.LLM_CONFIG_ENCRYPTION_KEY?.trim();
  if (explicit) {
    return explicit;
  }

  const fallback = process.env.BETTER_AUTH_SECRET?.trim();
  if (fallback) {
    return fallback;
  }

  throw new Error("LLM_CONFIG_ENCRYPTION_KEY is not configured.");
}

function getEncryptionKey() {
  return createHash("sha256").update(getEncryptionSecret()).digest();
}

export function sha256Hex(input: string) {
  return createHash("sha256").update(input).digest("hex");
}

export function maskApiKey(value?: string | null) {
  const normalized = value?.trim();
  if (!normalized) {
    return null;
  }

  if (normalized.length <= 6) {
    return "*".repeat(normalized.length);
  }

  const left = normalized.slice(0, 3);
  const right = normalized.slice(-2);
  const middle = "*".repeat(Math.max(6, normalized.length - left.length - right.length));
  return `${left}${middle}${right}`;
}

export function normalizeOpenAICompatibleBaseUrl(input: string) {
  const normalized = input.trim();
  if (!normalized) {
    throw new Error("API 地址不能为空。");
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error("API 地址格式不正确。");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("API 地址仅支持 http 或 https 协议。");
  }

  const pathname = parsed.pathname
    .replace(/\/(chat\/completions|completions|responses|models)\/?$/i, "")
    .replace(/\/+$/, "");
  parsed.pathname = pathname || "/";
  parsed.search = "";
  parsed.hash = "";

  return parsed.toString().replace(/\/$/, "");
}

export function maskApiBaseUrl(value?: string | null) {
  const normalized = value?.trim();
  if (!normalized) {
    return null;
  }

  try {
    const parsed = new URL(normalized);
    const segments = parsed.pathname.split("/").filter(Boolean);
    const lastSegment = segments.length > 0 ? `/${segments[segments.length - 1]}` : "";
    return `${parsed.protocol}//***${lastSegment}`;
  } catch {
    const protocol = normalized.startsWith("https://")
      ? "https://"
      : normalized.startsWith("http://")
        ? "http://"
        : "";
    return `${protocol}***`;
  }
}

export function encryptSecret(plainText: string) {
  const value = plainText.trim();
  if (!value) {
    throw new Error("密钥内容不能为空。");
  }

  const iv = randomBytes(ENCRYPTION_IV_BYTE_LENGTH);
  const cipher = createCipheriv(ENCRYPTION_ALGORITHM, getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTION_VERSION,
    iv.toString("base64url"),
    encrypted.toString("base64url"),
    authTag.toString("base64url"),
  ].join(":");
}

export function decryptSecret(cipherText?: string | null) {
  const value = cipherText?.trim();
  if (!value) {
    return null;
  }

  const [version, ivText, encryptedText, authTagText] = value.split(":");
  if (
    version !== ENCRYPTION_VERSION ||
    !ivText ||
    !encryptedText ||
    !authTagText
  ) {
    throw new Error("密钥密文格式不受支持。");
  }

  const iv = Buffer.from(ivText, "base64url");
  const encrypted = Buffer.from(encryptedText, "base64url");
  const authTag = Buffer.from(authTagText, "base64url");

  if (iv.byteLength !== ENCRYPTION_IV_BYTE_LENGTH) {
    throw new Error("密钥密文格式异常。");
  }
  if (authTag.byteLength !== ENCRYPTION_TAG_BYTE_LENGTH) {
    throw new Error("密钥密文校验信息异常。");
  }

  const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString("utf8");
}

export function buildModelsEndpoint(baseUrl: string) {
  const normalized = normalizeOpenAICompatibleBaseUrl(baseUrl);
  return `${normalized}/models`;
}
