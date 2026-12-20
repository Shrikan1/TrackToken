import type { ReactNode } from 'react';

export function FormField({ id, label, help, error, children }: {
  id: string;
  label: string;
  help?: string;
  error?: string;
  children: (attributes: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
}) {
  const description = [help && `${id}-help`, error && `${id}-error`].filter(Boolean).join(' ');

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': description || undefined, 'aria-invalid': error ? true : undefined })}
      {help && <p id={`${id}-help`} className="form-help">{help}</p>}
      {error && <p id={`${id}-error`} className="form-error">{error}</p>}
    </div>
  );
}
