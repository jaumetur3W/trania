import { Icon, type IconName } from "./Icon";

export interface SegmentItem<T extends string> {
  key: T;
  label: string;
  icon?: IconName;
  badge?: number | string;
}

export function SegmentedNav<T extends string>({
  items,
  activeKey,
  onChange,
  ariaLabel = "Subsecciones",
  className,
}: {
  items: SegmentItem<T>[];
  activeKey: T;
  onChange: (key: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <nav
      className={`segmented-nav ${className ?? ""}`.trim()}
      aria-label={ariaLabel}
      role="tablist"
    >
      {items.map((item) => {
        const active = item.key === activeKey;
        return (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={active}
            className={`segmented-nav-btn ${active ? "active" : ""}`}
            onClick={() => onChange(item.key)}
          >
            {item.icon && <Icon name={item.icon} size={16} />}
            <span className="segmented-nav-label">{item.label}</span>
            {item.badge != null && (
              <span className="segmented-nav-badge">{item.badge}</span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
