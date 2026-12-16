import type { InputHTMLAttributes, ReactNode } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  icon?: ReactNode;
}

export function Input({ icon, className = '', ...rest }: InputProps) {
  return (
    <div className="apple-input-wrap">
      {icon && (
        <span
          style={{
            position: 'absolute',
            left: 12,
            color: 'var(--text-tertiary)',
            display: 'flex',
            pointerEvents: 'none',
          }}
        >
          {icon}
        </span>
      )}
      <input
        className={`apple-input ${icon ? 'with-icon' : ''} ${className}`.trim()}
        {...rest}
      />
    </div>
  );
}
