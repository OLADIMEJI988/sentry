import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { hintCls, inputCls, labelCls } from "./ui";

/**
 * Labelled password input with a show/hide toggle, for dialogs (the Sign In page has its own icon-led Field).
 * The label is tied by id, so the toggle never becomes part of the label's text.
 */
export default function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  error,
  hint,
  disabled,
  autoFocus,
  inputRef,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete: "current-password" | "new-password";
  error?: string;
  hint?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  const [show, setShow] = useState(false),
    note = `${id}-note`;
  return (
    <div>
      <label htmlFor={id} className={`block ${labelCls}`}>
        {label}
      </label>
      <div className="relative mt-2">
        <input
          id={id}
          ref={inputRef}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          disabled={disabled}
          autoFocus={autoFocus}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? note : undefined}
          className={`${inputCls} mt-0! pr-11`}
        />
        <button
          type="button"
          aria-label={show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={show}
          onClick={() => setShow((s) => !s)}
          className="absolute right-1.5 top-1/2 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-icon transition-colors hover:text"
        >
          {show ? (
            <EyeOff aria-hidden className="size-icon-lg" />
          ) : (
            <Eye aria-hidden className="size-icon-lg" />
          )}
        </button>
      </div>
      {error ? (
        <p id={note} role="alert" className="mt-1.5 text-xs text-error">
          {error}
        </p>
      ) : hint ? (
        <span id={note} className={hintCls}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}
