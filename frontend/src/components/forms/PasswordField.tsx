import {
  CheckIcon,
  EyeIcon,
  EyeOffIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { translate as t, useI18n } from "../../i18n";
import "./PasswordField.css";

const COMMON = [
  "password",
  "passw0rd",
  "qwerty",
  "123456",
  "12345678",
  "111111",
  "abc123",
  "letmein",
  "welcome",
  "admin",
  "iloveyou",
  "пароль",
  "йцукен",
];

export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

/**
 * A rough, local guide to password strength (0 = empty). The server's
 * validators still decide: they also reject common and similar passwords.
 */
export function passwordStrength(
  password: string,
  context: Array<string | null | undefined> = [],
): StrengthLevel {
  if (!password) return 0;
  if (password.length < 8) return 1;
  const lower = password.toLowerCase();
  const classes = [/[a-zа-яё]/, /[A-ZА-ЯЁ]/, /\d/, /[^\p{L}\d]/u].filter(
    (pattern) => pattern.test(password),
  ).length;
  const personal = context
    .map((value) => (value ?? "").split("@")[0].trim().toLowerCase())
    .filter((value) => value.length >= 3);
  if (
    /^\d+$/.test(password) ||
    /^(.)\1+$/.test(password) ||
    COMMON.some((word) => lower.includes(word)) ||
    personal.some((value) => lower.includes(value))
  )
    return 1;
  if ((password.length >= 14 && classes >= 3) || password.length >= 20)
    return 4;
  if ((password.length >= 12 && classes >= 3) || password.length >= 16)
    return 3;
  return classes >= 2 ? 2 : 1;
}

const LABELS: Record<Exclude<StrengthLevel, 0>, string> = {
  1: "Weak",
  2: "Fair",
  3: "Good",
  4: "Strong",
};

export function PasswordStrength({
  id,
  password,
  context,
}: {
  id: string;
  password: string;
  context?: Array<string | null | undefined>;
}) {
  useI18n();
  const level = passwordStrength(password, context);
  const label =
    level === 0
      ? null
      : password.length < 8
        ? t("Too short")
        : t(LABELS[level as Exclude<StrengthLevel, 0>]);
  return (
    <div className="password-strength" id={id} data-level={level}>
      <span className="password-strength-bars" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="password-strength-text" aria-live="polite">
        {label
          ? t("Strength: {level}", { level: label })
          : t("At least 8 characters. Mix words, numbers and symbols.")}
      </span>
    </div>
  );
}

export function PasswordMatch({
  id,
  password,
  confirmation,
}: {
  id: string;
  password: string;
  confirmation: string;
}) {
  useI18n();
  if (!confirmation) return null;
  const same = password === confirmation;
  return (
    <span
      className="password-match"
      id={id}
      data-match={same}
      aria-live="polite"
    >
      {same ? (
        <>
          <CheckIcon aria-hidden="true" /> {t("Passwords match.")}
        </>
      ) : (
        t("Passwords do not match yet.")
      )}
    </span>
  );
}

/** A password input with a show/hide toggle and a Caps Lock warning. */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  name,
  placeholder,
  minLength,
  disabled,
  invalid,
  describedBy,
  inputRef,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  name: string;
  placeholder?: string;
  minLength?: number;
  disabled?: boolean;
  invalid?: boolean;
  describedBy?: string;
  inputRef?: Ref<HTMLInputElement>;
  children?: ReactNode;
}) {
  useI18n();
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const capsId = id + "-caps";
  const noteCaps = (event: KeyboardEvent<HTMLInputElement>) => {
    if (typeof event.getModifierState === "function")
      setCapsLock(event.getModifierState("CapsLock"));
  };
  const described =
    [describedBy, capsLock ? capsId : null].filter(Boolean).join(" ") ||
    undefined;
  return (
    <div className="account-field">
      <label htmlFor={id}>{label}</label>
      <div className="password-input" data-disabled={disabled}>
        <input
          id={id}
          ref={inputRef}
          name={name}
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={noteCaps}
          onKeyUp={noteCaps}
          onBlur={() => setCapsLock(false)}
          minLength={minLength}
          maxLength={128}
          required
          disabled={disabled}
          spellCheck={false}
          autoCapitalize="off"
          aria-invalid={Boolean(invalid)}
          aria-describedby={described}
          placeholder={placeholder}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? t("Hide password") : t("Show password")}
          aria-pressed={visible}
          aria-controls={id}
          disabled={disabled}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? (
            <EyeOffIcon aria-hidden="true" />
          ) : (
            <EyeIcon aria-hidden="true" />
          )}
        </button>
      </div>
      {capsLock && (
        <span className="password-caps" id={capsId} role="status">
          <TriangleAlertIcon aria-hidden="true" /> {t("Caps Lock is on.")}
        </span>
      )}
      {children}
    </div>
  );
}
