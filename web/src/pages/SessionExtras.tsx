import type { CardioBlock, WarmupMove } from "../api";

/** Calentamiento y activación antes de las series de fuerza. Es una guía: no se registra. */
export function WarmupSection({ items }: { items?: WarmupMove[] }) {
  if (!items?.length) return null;
  return (
    <details className="session-extra">
      <summary>Calentamiento y activación</summary>
      <ul>{items.map((m) => <li key={m.name}><strong>{m.name}</strong> · <span className="muted">{m.detail}</span></li>)}</ul>
    </details>
  );
}

/** Cardio al terminar la fuerza, con el tiempo que sobra de la sesión. Es una guía: no se registra. */
export function CardioSection({ cardio }: { cardio?: CardioBlock | null }) {
  if (!cardio) return null;
  return (
    <details className="session-extra">
      <summary>Cardio final · {cardio.minutes} min, intensidad {cardio.intensity}</summary>
      <p>{cardio.how}</p>
      <p className="muted">Elige uno: {cardio.options.join(", ")}.</p>
    </details>
  );
}
