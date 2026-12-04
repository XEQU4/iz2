import { useId, type FormEvent } from "react";
import {
  ArrowRightIcon,
  Cross2Icon,
  MagnifyingGlassIcon,
} from "@radix-ui/react-icons";
import { translate } from "../../i18n";
import { cx } from "../../lib/utils";
import "./SearchField.css";

export interface SearchFieldProps {
  /** Accessible label for the input (visually hidden). */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Receives the current draft; the caller decides how to trim or apply it. */
  onSubmit: (value: string) => void;
  placeholder?: string;
  buttonLabel?: string;
  maxLength?: number;
  className?: string;
  id?: string;
}

/** One bordered field: icon, input, optional clear button and a submit button. */
export function SearchField({
  label,
  value,
  onChange,
  onSubmit,
  placeholder,
  buttonLabel,
  maxLength = 100,
  className,
  id,
}: SearchFieldProps) {
  const fallbackId = useId();
  const inputId = id ?? `${fallbackId}-search`;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit(value);
  };
  return (
    <form
      role="search"
      className={cx("iz2-search-field", className)}
      onSubmit={submit}
    >
      <label className="sr-only" htmlFor={inputId}>
        {label}
      </label>
      <MagnifyingGlassIcon
        aria-hidden="true"
        className="iz2-search-field__icon"
      />
      <input
        id={inputId}
        className="iz2-search-field__input"
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
      />
      {value && (
        <button
          type="button"
          className="iz2-search-field__clear"
          aria-label={translate("Clear search text")}
          onClick={() => onChange("")}
        >
          <Cross2Icon aria-hidden="true" />
        </button>
      )}
      <button type="submit" className="iz2-search-field__submit">
        {buttonLabel ?? translate("Search")}
        <ArrowRightIcon aria-hidden="true" />
      </button>
    </form>
  );
}
