import { useId, useState } from "react";
import { HELP_QUESTION, HELP_SHORT, HELP_TOPICS, explain, type HelpCtx, type HelpTopic } from "../explain";
import { Icon } from "../ui";

/** Los «?» de un ejercicio: botones con las dudas de siempre (por qué este ejercicio, series y repeticiones, RIR, descanso, peso).
 *  Al pulsar uno se abre su respuesta debajo; pulsarlo de nuevo la cierra. Con `collapsible` empieza como un solo «?». */
export function ExerciseHelp({ name, ctx, topics = HELP_TOPICS, collapsible = false }: { name: string; ctx: HelpCtx; topics?: HelpTopic[]; collapsible?: boolean }) {
  const [shown, setShown] = useState(!collapsible);
  const [open, setOpen] = useState<HelpTopic | null>(null);
  const id = useId();

  if (!shown) {
    return (
      <button type="button" className="help-chip help-chip-icon" aria-label={`Ayuda sobre ${name}`} aria-expanded={false} onClick={() => setShown(true)}>
        <Icon name="help" size={14} />
      </button>
    );
  }

  return (
    <div className="help">
      <div className="help-row" role="group" aria-label={`Ayuda sobre ${name}`}>
        {topics.map((t) => (
          <button
            key={t}
            type="button"
            className={`help-chip${open === t ? " on" : ""}`}
            aria-expanded={open === t}
            aria-controls={`${id}-${t}`}
            aria-label={`${HELP_QUESTION[t]} (${name})`}
            onClick={() => setOpen(open === t ? null : t)}
          >
            <Icon name="help" size={14} />
            <span>{HELP_SHORT[t]}</span>
          </button>
        ))}
        {collapsible && (
          <button type="button" className="help-chip help-chip-icon" aria-label={`Ocultar la ayuda sobre ${name}`} onClick={() => { setShown(false); setOpen(null); }}>
            <Icon name="x" size={14} />
          </button>
        )}
      </div>
      {open && (
        <div id={`${id}-${open}`} className="help-panel" role="region" aria-label={HELP_QUESTION[open]}>
          <strong>{HELP_QUESTION[open]}</strong>
          {explain(open, ctx).map((p, i) => <p key={i}>{p}</p>)}
        </div>
      )}
    </div>
  );
}
