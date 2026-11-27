import { useEffect, useRef, useState } from "react";

/** Demostración tocable de la tabla de series de la app. Datos de ejemplo: no llama a ningún servidor ni guarda nada. */
interface Row { prev: string; kg: number; reps: number; done: boolean }

const START: Row[] = [
  { prev: "40 × 10", kg: 42.5, reps: 10, done: false },
  { prev: "40 × 9", kg: 42.5, reps: 9, done: false },
  { prev: "40 × 8", kg: 42.5, reps: 8, done: false },
];
const REPS_MIN = 6;
const REPS_MAX = 10;
const NEXT_KG = 45;
const REST_SECONDS = 150;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const kgText = (n: number) => String(n).replace(".", ",");

export default function SetTableDemo() {
  const [rows, setRows] = useState<Row[]>(START);
  const [hint, setHint] = useState(false);          // «¡Objetivo alcanzado!» visible
  const [raised, setRaised] = useState(false);      // ya se aceptó subir de peso
  const [rest, setRest] = useState(0);              // segundos de descanso que quedan
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const startRest = () => {
    if (timer.current) clearInterval(timer.current);
    setRest(REST_SECONDS);
    timer.current = setInterval(() => setRest((s) => {
      if (s <= 1) { if (timer.current) clearInterval(timer.current); return 0; }
      return s - 1;
    }), 1000);
  };

  const toggle = (i: number) => {
    const row = rows[i];
    const next = rows.map((r, j) => (j === i ? { ...r, done: !r.done } : r));
    setRows(next);
    if (row.done) { if (i === 0) setHint(false); return; }     // deshacer
    startRest();
    // llegar al tope del rango con la primera serie ofrece subir de peso, como en la app
    if (row.reps >= REPS_MAX && !raised) setHint(true);
  };

  const accept = () => {
    setHint(false);
    setRaised(true);
    setRows((rs) => rs.map((r) => (r.done ? r : { ...r, kg: NEXT_KG, reps: REPS_MIN })));
  };

  const reset = () => {
    if (timer.current) clearInterval(timer.current);
    setRows(START); setHint(false); setRaised(false); setRest(0);
  };

  const pristine = rows.every((r) => !r.done) && !raised;

  return (
    <section className="lp-demo" aria-label="Demostración interactiva de la tabla de series">
      <header className="lp-demo-head">
        <div>
          <h3>Press de banca con barra</h3>
          <p>3 series de {REPS_MIN} a {REPS_MAX} · RIR 2</p>
        </div>
        <span className="lp-tag">Principal</span>
      </header>

      <div className="lp-table" role="group" aria-label="Series">
        <div className="lp-row lp-row-head" aria-hidden="true">
          <span>#</span><span>Anterior</span><span>Kg</span><span>Reps</span><span>RIR</span><span />
        </div>
        {rows.map((r, i) => (
          <div key={i} className={`lp-row${r.done ? " done" : ""}`} role="group" aria-label={`serie ${i + 1} ${r.done ? "hecha" : "pendiente"}`}>
            <span className="lp-n">{i + 1}</span>
            <span className="lp-prev">{r.prev}</span>
            <span className="lp-cell">{kgText(r.kg)}</span>
            <span className="lp-cell">{r.reps}</span>
            <span className="lp-cell">2</span>
            <button
              type="button"
              className={`lp-check${r.done ? " on" : ""}${i === 0 && pristine ? " invite" : ""}`}
              aria-pressed={r.done}
              aria-label={r.done ? `Deshacer serie ${i + 1}` : `Registrar serie ${i + 1}`}
              onClick={() => toggle(i)}
            >
              <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          </div>
        ))}
      </div>

      {hint && (
        <div className="lp-hint" role="status">
          <p><strong>¡Objetivo alcanzado!</strong> Has llegado a {REPS_MAX} repeticiones. Prueba {kgText(NEXT_KG)} kg en la siguiente serie y vuelve a {REPS_MIN}–{REPS_MAX}.</p>
          <div className="lp-hint-actions">
            <button type="button" className="lp-btn lp-btn-primary" onClick={accept}>Subir a {kgText(NEXT_KG)} kg</button>
            <button type="button" className="lp-btn lp-btn-quiet" onClick={() => setHint(false)}>Ahora no</button>
          </div>
        </div>
      )}
      {raised && !hint && <p className="lp-note" role="status">Las próximas series están a {kgText(NEXT_KG)} kg. Tú decides siempre.</p>}

      <footer className="lp-demo-foot">
        {rest > 0
          ? <span className="lp-rest" role="timer" aria-label="Descanso">Descanso <b>{mmss(rest)}</b></span>
          : <span className="lp-muted">{pristine ? "Toca ✓ para registrar la primera serie." : "Descanso terminado."}</span>}
        {!pristine && <button type="button" className="lp-link" onClick={reset}>Empezar de nuevo</button>}
      </footer>
    </section>
  );
}
