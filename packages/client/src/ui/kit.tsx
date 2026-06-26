import type { CSSProperties, ReactNode } from 'react';

export function Button({
  children,
  onClick,
  variant = 'primary',
  disabled,
  style,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'ok';
  disabled?: boolean;
  style?: CSSProperties;
}) {
  const bg =
    variant === 'primary'
      ? 'var(--accent)'
      : variant === 'danger'
        ? 'var(--danger)'
        : variant === 'ok'
          ? 'var(--ok)'
          : 'transparent';
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        background: disabled ? 'var(--panel-2)' : bg,
        color: variant === 'ghost' ? 'var(--text)' : '#fff',
        border: variant === 'ghost' ? '1px solid var(--border)' : 'none',
        borderRadius: 10,
        padding: '11px 16px',
        fontWeight: 600,
        minHeight: 44,
        opacity: disabled ? 0.5 : 1,
        ...style,
      }}
    >
      {children}
    </button>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div
      style={{
        background: 'var(--panel)',
        border: '1px solid var(--border)',
        borderRadius: 16,
        padding: 20,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

export function TextInput({
  value,
  onChange,
  placeholder,
  maxLength,
  style,
  onEnter,
  autoCapitalize,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  style?: CSSProperties;
  onEnter?: () => void;
  autoCapitalize?: string;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      maxLength={maxLength}
      autoCapitalize={autoCapitalize}
      onKeyDown={(e) => e.key === 'Enter' && onEnter?.()}
      style={{
        background: 'var(--panel-2)',
        border: '1px solid var(--border)',
        borderRadius: 10,
        color: 'var(--text)',
        padding: '12px 14px',
        fontSize: 16,
        width: '100%',
        ...style,
      }}
    />
  );
}

export function Centered({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        minHeight: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div style={{ width: '100%', maxWidth: 460 }}>{children}</div>
    </div>
  );
}
