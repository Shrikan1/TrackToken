import type { ReactNode } from 'react';

export function FormField({ id, label, help, note, error, children }: {
  id: string;
  label: string;
  help?: string;
  note?: ReactNode;
  error?: string;
  children: (attributes: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode;
}) {
  const description = [help && `${id}-help`, note && `${id}-note`, error && `${id}-error`].filter(Boolean).join(' ');

  return (
    <div className="form-field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-describedby': description || undefined, 'aria-invalid': error ? true : undefined })}
      {help && <p id={`${id}-help`} className="form-help">{help}</p>}
      {note && <p id={`${id}-note`} className="form-help">{note}</p>}
      {error && <p id={`${id}-error`} className="form-error">{error}</p>}
    </div>
  );
}
