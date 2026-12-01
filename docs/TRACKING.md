# Fase 4 · Seguimiento y progresión

## Flujo
1. El socio (o su rutina activa) → **Empezar sesión** (`POST /me/workouts/start`). Se crea un `workout_log` con una instantánea de lo previsto (series, repeticiones, descanso, RIR). Solo una sesión abierta por socio; empezar la misma dos veces devuelve la abierta.
2. **Registrar series** (`POST …/exercises/{id}/sets`): repeticiones, peso, RIR/RPE, calentamiento. Se pueden corregir o borrar mientras la sesión esté abierta. Cada serie de trabajo se compara con las marcas personales (peso máximo, 1RM estimado de Epley hasta 12 reps, repeticiones máximas sin carga).
3. **Consultar la última vez**, la mejor marca y la carga sugerida al abrir cada ejercicio. **Temporizador de descanso** visible tras cada serie (parte del descanso de la rutina: +30 s si la serie fue al fallo, −15 s si sobraba margen con RIR ≥ 3, y corto tras el calentamiento); control con botones grandes (±) y contraste alto.
4. **Sustituir ejercicio** (antes de registrar series): mismo músculo principal, compatible con el material y las limitaciones del perfil; queda constancia de cuál sustituye.
5. **Terminar** (sensación 1–5 + notas) → el motor de progresión evalúa cada ejercicio y se guardan **recomendaciones**. Abandonar conserva lo anotado pero no evalúa.

## Motor de progresión (`trania_engines.progression`, `progression-1.0`)
Doble progresión con reglas prudentes y explicadas. Recomienda, nunca aplica solo:
| Situación | Recomendación |
|---|---|
| Tope de repeticiones en todas las series **dos sesiones seguidas**, sin fatiga y sin esfuerzo excesivo | Subir carga (+2,5 % tren superior / +5 % inferior, redondeado al salto disponible) |
| Tope en una sola sesión | Mantener («una más y subimos») |
| Dentro del rango | Más repeticiones (+1 por serie) |
| Por debajo del mínimo | Mantener; si ocurre dos sesiones seguidas → bajar ~5 % |
| Señales de fatiga (sensación baja ×2, RIR ≥2 por debajo del objetivo ×2, caída del 1RM estimado ≥5 % ×2) | Menos volumen / descarga (−10 %, −1 serie). **Nunca subir carga** |
| Demasiado fácil (RIR ≥2 por encima del objetivo ×2) | Subir carga |
| Sin mejora del 1RM estimado en 4 sesiones | Cambiar rango de repeticiones; en 6 sesiones, sustituir ejercicio |
| Adherencia < 75 % en 2 semanas (planes con ≥14 días) | Revisar la frecuencia del plan |
Cada recomendación incluye **motivos** y **confianza** (1 sesión baja, 2 media, ≥3 alta). Los ejercicios con peso corporal progresan por repeticiones/variantes.

## Aceptar o descartar
`POST /recommendations/{id}/apply|dismiss` (el socio o su entrenador). Aceptar un cambio de carga lo propone como peso inicial en la siguiente sesión; queda en auditoría con motivo y cifras. Una recomendación nueva sustituye (`superseded`) a la pendiente anterior del mismo ejercicio.

**Sugerencia inmediata de peso.** Al registrar (`POST .../sets`) o corregir (`PATCH .../sets/{id}`) una serie de trabajo con carga que llega al tope del rango de repeticiones del ejercicio, sin que el RIR quede más de 1 por debajo del objetivo, la respuesta incluye `next_load_hint` (`from_kg`, `to_kg`, `reps_min`, `reps_max`, `message`) con la subida de carga de `progression.evaluate_set` (2,5 % tren superior, 5 % inferior, redondeada al salto de carga). Es solo una pista: no se guarda nada; las apps la muestran con «Subir a X kg» / «Ahora no» y, si se acepta, rellenan las series siguientes con el peso nuevo y el mínimo del rango. La evaluación al terminar la sesión (dos sesiones seguidas al tope) no cambia.

**Tabla de series.** El runner (web y móvil) muestra una fila por serie, estilo Hevy: `# · Anterior · Kg · Reps · RIR · ✓`. El ✓ registra la serie; pulsarlo en una serie hecha la deshace; lo escrito en una serie hecha se corrige con `PATCH` al salir del campo; «Añadir serie» y «Calentamiento» añaden filas. La lógica de filas y valores por defecto es la misma en `web/src/setTable.ts` y `mobile/src/lib/setTable.ts`.

## Datos
`workout_logs`, `exercise_logs`, `sets`, `personal_records` (historial de marcas), `recommendations` (migración 0007). El personal consulta sesiones, marcas, recomendaciones y progreso de sus socios (un TRAINER, solo sus clientes).

## Limitaciones
- Reglas generales sin validar por un especialista; los porcentajes y umbrales son configurables en el código del motor pero no por gimnasio.
- No hay offline en la web (el móvil aún no registra series).
- El 1RM estimado pierde fiabilidad por encima de ~12 repeticiones y no se calcula.
- La «carga» nunca se prescribe al generar la rutina: nace de las primeras sesiones.

## Editar la rutina (lápiz)

En **Entrenar → Mis rutinas**, cada sesión tiene un botón de lápiz que abre el editor: **día de la semana**, **ejercicios** (añadir del catálogo, quitar, subir/bajar) y **series y repeticiones** de cada uno. Se guarda con `PUT /workout-plans/{plan}/sessions/{sesión}` (`weekday` solo si cambia; `null` = sin día fijo; cada ejercicio con `id` si ya estaba —se actualiza en su sitio y conserva su historial— o con `exercise_id` si es nuevo). Si el día elegido lo tenía otra sesión, las dos se intercambian. El servidor recalcula la duración (`est_minutes`), los músculos de la sesión y las series semanales. Solo la rutina activa se puede editar; un ejercicio añadido entra como accesorio con descanso y RIR calculados por el motor. Límites: 1–14 ejercicios, 1–10 series, 1–100 repeticiones, mínimo ≤ máximo, sin repetir ejercicio en la sesión.

## «Última vez» y los «?» de ayuda

**Memoria:** al abrir un ejercicio el runner recuerda lo último que se hizo (peso, repeticiones y RIR, serie a serie) y precarga la tabla con ello. Cuenta la última sesión con series de trabajo **aunque no se cerrara** (abandonada o dejada abierta): si registraste series y no pulsaste «Terminar», la próxima vez se acuerda igualmente; el calentamiento no cuenta. Cada serie se guarda en el servidor al pulsar ✓. La progresión (evaluación al terminar, estancamientos) sigue usando solo sesiones completadas. **Ayuda:** cada ejercicio, en el entrenamiento y en la rutina (web y móvil), trae botones «?» que responden: ¿por qué este ejercicio y por qué ahora?, ¿por qué estas series y repeticiones?, ¿qué es el RIR?, ¿por qué este descanso? y ¿por qué este peso? (los textos salen de `explain.ts`, que solo afirma lo que hacen las reglas del motor). El backend añade a cada ejercicio de la sesión su `role` y la `justification` del generador (`null` en entrenos libres).
