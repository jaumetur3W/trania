/** Tres ilustraciones de las funciones de TranIA, cada una con su forma: lista, gráfica y medidor. Datos de ejemplo. */

export function DecisionsVisual() {
  const lines = [
    { t: "Estructura semanal: torso y pierna, elegida para 4 días y nivel intermedio.", k: "Estructura" },
    { t: "Press de banca: 3 series de 6 a 10 y 150 s de descanso, porque es un básico pesado.", k: "Descanso" },
    { t: "Sin sentadilla con barra: marcaste una molestia en la rodilla.", k: "Limitaciones" },
    { t: "Volumen de pecho: 12 series a la semana, dentro del objetivo de 10 a 16.", k: "Volumen" },
  ];
  return (
    <figure className="lp-visual" aria-label="Ejemplo de «Por qué esta rutina»">
      <ul className="lp-reasons">
        {lines.map((l) => (
          <li key={l.k}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>{l.t}</span>
          </li>
        ))}
      </ul>
      <figcaption>Ejemplo de «Por qué esta rutina»</figcaption>
    </figure>
  );
}

export function ProgressVisual() {
  // carga máxima de cada semana en el press de banca (kg)
  const data = [37.5, 37.5, 40, 40, 42.5, 42.5, 45];
  const W = 320, H = 150, pad = 18;
  const min = 35, max = 47;
  const x = (i: number) => pad + (i * (W - pad * 2)) / (data.length - 1);
  const y = (v: number) => H - pad - ((v - min) / (max - min)) * (H - pad * 2);
  const path = data.map((v, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const last = data.length - 1;
  return (
    <figure className="lp-visual" aria-label="Ejemplo de evolución de la carga en el press de banca">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="La carga sube de 37,5 a 45 kilos en siete semanas" className="lp-chart">
        {[40, 45].map((g) => <line key={g} x1={pad} x2={W - pad} y1={y(g)} y2={y(g)} stroke="var(--color-border)" strokeDasharray="3 4" />)}
        <path d={path} fill="none" stroke="var(--color-secondary)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r={i === last ? 6 : 3.5} fill={i === last ? "var(--color-primary)" : "var(--color-surface)"} stroke={i === last ? "var(--color-primary)" : "var(--color-secondary)"} strokeWidth="2" />)}
        <text x={x(last) - 10} y={y(data[last]) - 14} textAnchor="end" className="lp-chart-label">45 kg</text>
        <text x={pad} y={H - 2} className="lp-chart-axis">7 semanas atrás</text>
        <text x={W - pad} y={H - 2} textAnchor="end" className="lp-chart-axis">Hoy</text>
      </svg>
      <figcaption>Carga máxima semanal en el press de banca (ejemplo)</figcaption>
    </figure>
  );
}

export function RecoveryVisual() {
  const score = 78;
  const r = 52, c = 2 * Math.PI * r;
  return (
    <figure className="lp-visual lp-recovery" aria-label="Ejemplo de puntuación de recuperación">
      <svg viewBox="0 0 140 140" role="img" aria-label={`Recuperación ${score} de 100`} className="lp-ring">
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--color-border)" strokeWidth="12" />
        <circle cx="70" cy="70" r={r} fill="none" stroke="var(--color-primary)" strokeWidth="12" strokeLinecap="round"
          strokeDasharray={`${(score / 100) * c} ${c}`} transform="rotate(-90 70 70)" />
        <text x="70" y="76" textAnchor="middle" className="lp-ring-n">{score}</text>
        <text x="70" y="96" textAnchor="middle" className="lp-ring-l">de 100</text>
      </svg>
      <dl className="lp-facts">
        <div><dt>Sueño</dt><dd>7,5 h</dd></div>
        <div><dt>Agujetas</dt><dd>2 de 5</dd></div>
        <div><dt>Estrés</dt><dd>2 de 5</dd></div>
        <div className="lp-verdict"><dt>Hoy</dt><dd>Buena recuperación: mantén las cargas del plan.</dd></div>
      </dl>
      <figcaption>Ejemplo de tu recuperación diaria</figcaption>
    </figure>
  );
}
