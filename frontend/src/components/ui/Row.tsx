import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';

import { cx } from './cx';

interface BaseProps {
  icon?: ReactNode;
  label: ReactNode;
  sublabel?: ReactNode;
  value?: ReactNode;
  trailing?: ReactNode;
  className?: string;
  destructive?: boolean;
}

interface AsLinkProps extends BaseProps {
  to: string;
  onClick?: never;
  href?: never;
}
interface AsButtonProps extends BaseProps {
  onClick: () => void;
  to?: never;
  href?: never;
}
interface AsExternalProps extends BaseProps {
  href: string;
  to?: never;
  onClick?: never;
}
interface AsStaticProps extends BaseProps {
  to?: undefined;
  onClick?: undefined;
  href?: undefined;
}

type RowProps = AsLinkProps | AsButtonProps | AsExternalProps | AsStaticProps;

export function Row(props: RowProps) {
  const { icon, label, sublabel, value, trailing, className, destructive } = props;
  const isInteractive = 'to' in props || 'onClick' in props || 'href' in props;
  const showChevron = isInteractive && trailing === undefined;

  const inner = (
    <div className={cx('flex min-h-[44px] items-center gap-3 px-4 py-2.5', className)}>
      {icon ? (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center text-primary-deep">
          {icon}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <div
          className={cx(
            'text-body font-medium break-words hyphens-auto',
            destructive ? 'text-danger' : 'text-label',
          )}
        >
          {label}
        </div>
        {sublabel ? <div className="text-caption break-words text-tertiary">{sublabel}</div> : null}
      </div>
      {value !== undefined && value !== null ? (
        <div className="num shrink-0 text-body text-secondary">{value}</div>
      ) : null}
      {trailing}
      {showChevron ? <ChevronRight size={18} className="shrink-0 text-tertiary" /> : null}
    </div>
  );

  const wrapClass = cx(
    'block w-full text-left transition-colors',
    isInteractive && 'cursor-pointer hover:bg-fill/40 active:bg-fill/70',
  );

  if ('to' in props && props.to) {
    return (
      <Link to={props.to} className={wrapClass}>
        {inner}
      </Link>
    );
  }
  if ('href' in props && props.href) {
    return (
      <a href={props.href} className={wrapClass}>
        {inner}
      </a>
    );
  }
  if ('onClick' in props && props.onClick) {
    return (
      <button type="button" onClick={props.onClick} className={wrapClass}>
        {inner}
      </button>
    );
  }
  return <div className={wrapClass}>{inner}</div>;
}

export function RowGroup({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-separator">{children}</div>;
}
