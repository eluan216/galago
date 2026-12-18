/**
 * Shared password policy for signup, reset, and in-app password changes.
 * Sign-in does not use this helper, so existing accounts keep working.
 */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 72;

/** Symbols accepted by Supabase Auth password requirements. */
export const PASSWORD_SYMBOLS = "!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~";

const SYMBOL_SET = new Set(PASSWORD_SYMBOLS.split(""));

const TRIVIAL_PASSWORDS = new Set(
  [
    "password",
    "password1",
    "password12",
    "password123",
    "password123!",
    "passw0rd",
    "passw0rd!",
    "qwerty",
    "qwerty123",
    "qwertyuiop",
    "1234567890",
    "123456789",
    "12345678",
    "1111111111",
    "0000000000",
    "abcdefghij",
    "abcdefghi",
    "letmein",
    "welcome",
    "welcome1",
    "admin123",
    "admin1234",
    "galago",
    "galago123",
    "galago123!",
    "iloveyou",
    "monkey123",
    "football",
    "baseball",
    "sunshine",
    "princess",
    "dragon123",
    "master123",
    "login1234",
    "changeme",
    "changeme1",
  ].map((value) => value.toLowerCase())
);

export type PasswordRuleId =
  | "length"
  | "uppercase"
  | "lowercase"
  | "number"
  | "symbol"
  | "whitespace"
  | "trivial";

export type PasswordRule = {
  id: PasswordRuleId;
  label: string;
  ok: boolean;
};

export type PasswordCheck = {
  ok: boolean;
  password: string;
  rules: PasswordRule[];
  error: string | null;
};

function hasSymbol(password: string): boolean {
  for (const char of password) {
    if (SYMBOL_SET.has(char)) return true;
  }
  return false;
}

function isRepeatedChar(password: string): boolean {
  return password.length > 0 && [...password].every((char) => char === password[0]);
}

function isSequential(password: string): boolean {
  const lower = password.toLowerCase();
  const sequences = ["0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop"];
  return sequences.some(
    (sequence) => sequence.includes(lower) || sequence.split("").reverse().join("").includes(lower)
  );
}

export function passwordRules(password: string): PasswordRule[] {
  const trimmed = password.trim();
  return [
    {
      id: "length",
      label: `At least ${MIN_PASSWORD_LENGTH} characters`,
      ok: password.length >= MIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH,
    },
    {
      id: "uppercase",
      label: "One uppercase letter",
      ok: /[A-Z]/.test(password),
    },
    {
      id: "lowercase",
      label: "One lowercase letter",
      ok: /[a-z]/.test(password),
    },
    {
      id: "number",
      label: "One number",
      ok: /[0-9]/.test(password),
    },
    {
      id: "symbol",
      label: "One symbol (for example ! @ # $)",
      ok: hasSymbol(password),
    },
    {
      id: "whitespace",
      label: "No leading or trailing spaces",
      ok: password.length > 0 && password === trimmed,
    },
    {
      id: "trivial",
      label: "Not a common or trivial password",
      ok:
        password.length > 0 &&
        !TRIVIAL_PASSWORDS.has(password.toLowerCase()) &&
        !isRepeatedChar(password) &&
        !isSequential(password),
    },
  ];
}

export function checkPassword(value: unknown): PasswordCheck {
  if (typeof value !== "string") {
    return {
      ok: false,
      password: "",
      rules: passwordRules(""),
      error: "Enter a password.",
    };
  }

  const rules = passwordRules(value);
  const failed = rules.find((rule) => !rule.ok);
  if (!failed) {
    return { ok: true, password: value, rules, error: null };
  }

  if (value.length > MAX_PASSWORD_LENGTH) {
    return {
      ok: false,
      password: value,
      rules,
      error: `Use at most ${MAX_PASSWORD_LENGTH} characters.`,
    };
  }

  return {
    ok: false,
    password: value,
    rules,
    error: failed.label + ".",
  };
}

export function validateStrongPassword(
  value: unknown
): { ok: true; password: string } | { ok: false; error: string } {
  const checked = checkPassword(value);
  if (!checked.ok) {
    return { ok: false, error: checked.error || "Choose a stronger password." };
  }
  return { ok: true, password: checked.password };
}

export function passwordsMatch(password: unknown, confirm: unknown): boolean {
  return typeof password === "string" && typeof confirm === "string" && password === confirm;
}
