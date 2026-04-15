type PasswordPolicyOptions = {
  minLength?: number;
  maxLength?: number;
  requiredCategoryCount?: number;
};

type PasswordValidationResult = {
  isValid: boolean;
  message: string;
};

const LETTER_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const NUMBER_CHARS = "23456789";
const SYMBOL_CHARS = "!@#$%^&*()-_=+[]{}:;,.?";
const DEFAULT_MIN_LENGTH = 8;
const DEFAULT_MAX_LENGTH = 128;
const DEFAULT_REQUIRED_CATEGORY_COUNT = 3;

export const PASSWORD_COMPLEXITY_HINT = "至少 8 位，且必须包含字母、数字、符号";

function randomIndex(max: number) {
  if (max <= 0) {
    return 0;
  }

  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const array = new Uint32Array(1);
    crypto.getRandomValues(array);
    return array[0]! % max;
  }

  return Math.floor(Math.random() * max);
}

function pickRandomChar(chars: string) {
  return chars[randomIndex(chars.length)] || chars[0] || "";
}

function shuffleChars(chars: string[]) {
  const result = [...chars];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = randomIndex(index + 1);
    const current = result[index];
    result[index] = result[swapIndex] || "";
    result[swapIndex] = current || "";
  }
  return result;
}

export function generateStrongPassword(length = 12) {
  const targetLength = Math.max(DEFAULT_MIN_LENGTH, length);
  const seed = [
    pickRandomChar(LETTER_CHARS),
    pickRandomChar(NUMBER_CHARS),
    pickRandomChar(SYMBOL_CHARS),
  ];
  const allChars = `${LETTER_CHARS}${NUMBER_CHARS}${SYMBOL_CHARS}`;

  while (seed.length < targetLength) {
    seed.push(pickRandomChar(allChars));
  }

  return shuffleChars(seed).join("");
}

export function validatePasswordPolicy(
  rawPassword: string,
  options: PasswordPolicyOptions = {}
): PasswordValidationResult {
  const password = rawPassword.trim();
  const minLength = options.minLength ?? DEFAULT_MIN_LENGTH;
  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH;
  const requiredCategoryCount =
    options.requiredCategoryCount ?? DEFAULT_REQUIRED_CATEGORY_COUNT;

  if (!password) {
    return {
      isValid: false,
      message: "请输入密码",
    };
  }

  if (password.length < minLength) {
    return {
      isValid: false,
      message: `密码至少 ${minLength} 位，且需包含字母、数字、符号三种类型。`,
    };
  }

  if (password.length > maxLength) {
    return {
      isValid: false,
      message: `密码最多 ${maxLength} 位。`,
    };
  }

  const categoryCount = [
    /[A-Za-z]/.test(password),
    /[0-9]/.test(password),
    /[^A-Za-z0-9]/.test(password),
  ].filter(Boolean).length;

  if (categoryCount < requiredCategoryCount) {
    return {
      isValid: false,
      message: `密码至少 ${minLength} 位，且需包含字母、数字、符号三种类型。`,
    };
  }

  return {
    isValid: true,
    message: "",
  };
}
