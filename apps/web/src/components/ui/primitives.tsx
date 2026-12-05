import Link from "next/link";
import { CountUp } from "./motion";
import type {
  ButtonHTMLAttributes,
  ComponentProps,
  HTMLAttributes,
  InputHTMLAttributes,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
  ReactNode,
  TableHTMLAttributes,
} from "react";
import { useId } from "react";
import { SearchIcon } from "./icons";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

// ------------------------------------------------------------------ Button
type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "inverse";
interface ButtonStyleProps {
  variant?: ButtonVariant;
  block?: boolean;
  iconOnly?: boolean;
}
const buttonClass = ({ variant = "primary", block, iconOnly }: ButtonStyleProps, extra?: string) =>
  cx("btn", `btn--${variant}`, block && "btn--block", iconOnly && "btn--icon", extra);

export function Button({
  variant,
  block,
  iconOnly,
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & ButtonStyleProps) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, block, iconOnly }, className)}
      {...props}
    />
  );
}

export function ButtonLink({
  variant,
  block,
  iconOnly,
  className,
  ...props
}: ComponentProps<typeof Link> & ButtonStyleProps) {
  return <Link className={buttonClass({ variant, block, iconOnly }, className)} {...props} />;
}

// ------------------------------------------------------------------ Form
interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  hint?: string;
  error?: string | null;
}
export function TextField({ label, hint, error, className, ...props }: TextFieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className={cx("input", className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...props}
      />
      {hint && !error && (
        <span className="field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field__error" id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

interface TextAreaFieldProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label: string;
  hint?: string;
  error?: string | null;
}
export function TextAreaField({ label, hint, error, className, ...props }: TextAreaFieldProps) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        className={cx("input input--area", className)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        {...props}
      />
      {hint && !error && (
        <span className="field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="field__error" id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  hint?: string;
  /** Hide the label visually (it stays available to screen readers). */
  compact?: boolean;
}
export function SelectField({
  label,
  hint,
  compact,
  className,
  children,
  ...props
}: SelectFieldProps) {
  const id = useId();
  return (
    <div className="field">
      <label className={compact ? "sr-only" : "field__label"} htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        className={cx("input input--select", className)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...props}
      >
        {children}
      </select>
      {hint && (
        <span className="field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
    </div>
  );
}

interface SearchFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label: string;
}
/** Search input with a visually hidden label (the placeholder is not a label). */
export function SearchField({ label, className, ...props }: SearchFieldProps) {
  const id = useId();
  return (
    <div className="search" role="search">
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <SearchIcon className="search__icon" />
      <input id={id} type="search" className={cx("input", className)} {...props} />
    </div>
  );
}

// ------------------------------------------------------------------ Card
interface CardProps extends HTMLAttributes<HTMLElement> {
  flush?: boolean;
  as?: "section" | "article" | "div";
}
export function Card({ flush, as: Tag = "section", className, ...props }: CardProps) {
  return <Tag className={cx("card", flush && "card--flush", className)} {...props} />;
}
export function CardHeader({ title, actions }: { title: ReactNode; actions?: ReactNode }) {
  return (
    <div className="card__header">
      <h2>{title}</h2>
      {actions}
    </div>
  );
}
export function StatCard({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <Card as="div" className="stat">
      <div>
        <p className="stat__label">{label}</p>
        <p className="stat__value">
          {typeof value === "number" ? <CountUp value={value} /> : value}
        </p>
      </div>
      {icon && <span className="icon-chip">{icon}</span>}
    </Card>
  );
}

// ------------------------------------------------------------------ Badge
export type BadgeTone = "neutral" | "primary" | "success" | "warning" | "error";
export function Badge({
  tone = "neutral",
  dot,
  children,
  title,
}: {
  tone?: BadgeTone;
  dot?: boolean;
  children: ReactNode;
  title?: string;
}) {
  return (
    <span className={cx("badge", tone !== "neutral" && `badge--${tone}`)} title={title}>
      {dot && <span className="badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

// ------------------------------------------------------------------ Table
export function Table({
  caption,
  className,
  children,
  ...props
}: TableHTMLAttributes<HTMLTableElement> & { caption: string }) {
  return (
    <div className="table-wrap">
      <table className={cx("table", className)} {...props}>
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export { cx };
