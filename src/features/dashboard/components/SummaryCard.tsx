
import type { ReactNode } from "react";

interface SummaryCardProps {
  title: string;
  value: number;
  icon: ReactNode;
  iconBg?: string;
  helper?: string;
  onClick: () => void;
}

function SummaryCard({
  title,
  value,
  icon,
  onClick,
}: SummaryCardProps) {
  const isZero = value === 0;

  return (
    <button
      type="button"
      className={`summary-card ${isZero ? "summary-card--zero" : ""}`}
      aria-label={`Open ${title}`}
      onClick={onClick}
    >
      <span className="summary-card__icon" aria-hidden="true">
        {icon}
      </span>

      <div className="summary-card__content">
        <p className="summary-card__label">{title}</p>

        <div className="summary-card__value">
          {new Intl.NumberFormat().format(value)}
        </div>
      </div>
    </button>
  );
}

export default SummaryCard;
