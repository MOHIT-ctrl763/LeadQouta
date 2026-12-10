import {
  forwardRef,
  useId,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

interface BaseFieldProps {
  label?: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  containerClassName?: string;
}

const baseControlClass =
  'w-full rounded-lg border bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 transition-colors focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 disabled:bg-slate-50 disabled:text-slate-500 disabled:cursor-not-allowed';

function getBorderClass(hasError: boolean): string {
  return hasError
    ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20'
    : 'border-slate-300 hover:border-slate-400';
}

export interface FormInputProps
  extends InputHTMLAttributes<HTMLInputElement>,
    BaseFieldProps {}

export const FormInput = forwardRef<HTMLInputElement, FormInputProps>(
  function FormInput(
    {
      label,
      error,
      helperText,
      required,
      id,
      className = '',
      containerClassName = '',
      ...props
    },
    ref
  ) {
    const autoId = useId();
    const inputId = id ?? autoId;
    const messageId = `${inputId}-message`;

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
        {label && (
          <label
            htmlFor={inputId}
            className="text-sm font-medium text-slate-700"
          >
            {label}
            {required && <span className="ml-0.5 text-rose-600">*</span>}
          </label>
        )}
        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`${baseControlClass} ${getBorderClass(Boolean(error))} ${className}`}
          {...props}
        />
        {error ? (
          <p id={messageId} role="alert" className="text-xs text-rose-600">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-slate-500">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

export interface SelectOption {
  label: string;
  value: string;
  disabled?: boolean;
}

export interface FormSelectProps
  extends SelectHTMLAttributes<HTMLSelectElement>,
    BaseFieldProps {
  options: SelectOption[];
  placeholder?: string;
}

export const FormSelect = forwardRef<HTMLSelectElement, FormSelectProps>(
  function FormSelect(
    {
      label,
      error,
      helperText,
      required,
      options,
      placeholder,
      id,
      className = '',
      containerClassName = '',
      ...props
    },
    ref
  ) {
    const autoId = useId();
    const selectId = id ?? autoId;
    const messageId = `${selectId}-message`;

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
        {label && (
          <label
            htmlFor={selectId}
            className="text-sm font-medium text-slate-700"
          >
            {label}
            {required && <span className="ml-0.5 text-rose-600">*</span>}
          </label>
        )}
        <select
          ref={ref}
          id={selectId}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`${baseControlClass} ${getBorderClass(Boolean(error))} ${className}`}
          {...props}
        >
          {placeholder && (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          )}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} disabled={opt.disabled}>
              {opt.label}
            </option>
          ))}
        </select>
        {error ? (
          <p id={messageId} role="alert" className="text-xs text-rose-600">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-slate-500">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);

export interface FormTextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement>,
    BaseFieldProps {}

export const FormTextarea = forwardRef<HTMLTextAreaElement, FormTextareaProps>(
  function FormTextarea(
    {
      label,
      error,
      helperText,
      required,
      id,
      rows = 3,
      className = '',
      containerClassName = '',
      ...props
    },
    ref
  ) {
    const autoId = useId();
    const textareaId = id ?? autoId;
    const messageId = `${textareaId}-message`;

    return (
      <div className={`flex flex-col gap-1.5 ${containerClassName}`}>
        {label && (
          <label
            htmlFor={textareaId}
            className="text-sm font-medium text-slate-700"
          >
            {label}
            {required && <span className="ml-0.5 text-rose-600">*</span>}
          </label>
        )}
        <textarea
          ref={ref}
          id={textareaId}
          rows={rows}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={error || helperText ? messageId : undefined}
          className={`${baseControlClass} resize-y ${getBorderClass(Boolean(error))} ${className}`}
          {...props}
        />
        {error ? (
          <p id={messageId} role="alert" className="text-xs text-rose-600">
            {error}
          </p>
        ) : helperText ? (
          <p id={messageId} className="text-xs text-slate-500">
            {helperText}
          </p>
        ) : null}
      </div>
    );
  }
);
