import type { HTMLAttributes, ReactNode } from 'react';

interface CardProps extends HTMLAttributes<HTMLDivElement> {
  interactive?: boolean;
  children: ReactNode;
}

export function Card({
  interactive = false,
  children,
  className = '',
  ...rest
}: CardProps) {
  return (
    <div
      className={`apple-card ${interactive ? 'interactive' : ''} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
