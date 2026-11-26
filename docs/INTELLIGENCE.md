# TranIA Intelligence · Fase 3

## Qué hace
1. **Biblioteca de ejercicios** (`exercises`): catálogo global de 53 ejercicios (`engines/trania_engines/data/exercises.json`, sembrado con `python -m app.cli seed-exercises`, idempotente) más ejercicios propios de cada gimnasio. Cada uno incluye músculo principal y secundarios, patrón de movimiento, tipo, material, dificultad, articulaciones que carga, técnica, errores frecuentes y valores orientativos de series/repeticiones/descanso/RIR. Añadir ejercicios **no requiere tocar el motor**.
2. **Perfil deportivo** (`sport_profiles`): objetivo, experiencia, disponibilidad, material, limitaciones declaradas, preferencias, antropometría básica e historial. **Exige consentimiento explícito** (datos de salud); la auditoría no registra los valores.
3. **Generador de rutinas** (`trania_engines.routine`): reglas deportivas deterministas y explicables. Cada rutina guarda la instantánea de entradas, el motor/versión, las **decisiones razonadas** y los avisos.

## Cómo decide el motor (`rules-1.0`)
- **Estructura**: cuerpo completo (1–3 días), torso/pierna (4), híbrido (5), empuje/tirón/pierna (6). Principiantes: máximo 4 días.
- **Selección**: filtra por material, dificultad según nivel, articulaciones limitadas y ejercicios no deseados; prioriza compuestos en los principales, aislamiento en accesorios y preferidos; evita repetir ejercicios en el plan.
- **Volumen**: series semanales por músculo dentro de rangos por objetivo/nivel (los secundarios cuentan 0,5), ajustadas al tiempo por sesión; se retiran accesorios antes que principales.
- **Prescripción**: repeticiones y RIR por objetivo; principiante RIR +1; edad ≥ 50 más conservador (RIR +1 y +15 s de descanso).
- **Descanso** (`engines/trania_engines/rest.py`): parte del descanso del objetivo y el papel (fuerza: principal 3 min; hipertrofia: principal 2,5 min, aislamiento 1–1,5 min; pérdida de grasa y reacondicionamiento: máx. 90 s), se promedia con el que pide el propio ejercicio en el catálogo (el peso muerto pide más que un curl), suma 30 s en series pesadas (≤ 5 repeticiones) y resta 15 s en las ligeras (≥ 12); múltiplos de 15 s entre 45 s y 4 min.
- **Textos legibles**: los identificadores internos (`lower_back`, `horizontal_push`, slugs de ejercicio…) nunca se enseñan; `catalog.prettify` los sustituye por su etiqueta en castellano al servir decisiones, avisos y justificaciones (también las ya guardadas).
- **No prescribe cargas**: la carga inicial se ajustará con el RIR en el seguimiento (Fase 4).
- Si faltan ejercicios para un hueco (material/limitaciones), lo **avisa** en lugar de inventar.

## Seguridad y alcance
No es consejo médico: las limitaciones solo excluyen ejercicios; toda rutina incluye el aviso correspondiente. Un TRAINER solo trabaja con sus clientes asignados; el socio gestiona su propio perfil y rutinas (`workouts:self`).

## API principal
`GET /exercises` (filtros) · `GET /exercises/{id}/alternatives` · `POST/PATCH/DELETE /exercises` · `PUT/GET /members/{id}/sport-profile` y `/me/sport-profile` · `POST /members/{id}/workout-plans/generate` y `/me/workout-plans/generate` · `GET /workout-plans/{id}`.

## Limitaciones
- Sin sustitución de ejercicios dentro de una rutina ni registro de series (Fase 4).
- Reglas no validadas por un especialista en ciencias del deporte: los rangos de volumen y descanso son criterios generales de la literatura y deben revisarse antes de uso comercial.
- Sin periodización a varias semanas (la rutina es un bloque semanal repetible).

## Explicabilidad determinista (sin LLM)
Desde la revisión `0017` el Coach IA basado en LLM fue eliminado. La explicación al socio la generan los propios motores, que ya devuelven el *porqué* de cada decisión:

| Qué se explica | Motor | Endpoint |
|---|---|---|
| Por qué esta rutina (estructura, volumen por músculo, prescripción) | `routine.generate_plan` → `rationale` | `GET /me/explain/routine` (también `rationale` en `GET /workout-plans/{id}`) |
| Por qué subir/mantener/bajar carga, descarga, adherencia | `progression.evaluate_exercise` → `reasons` + `confidence` | `GET /me/recommendations`, respuesta de `POST /me/workouts/{id}/finish` |
| Progreso/estancamiento de un ejercicio (1RM Epley, ≥ 3 sesiones sin subir) | `progression` | `GET /me/explain/exercises/{exercise_id}` |
| Estado de adaptación (fatiga acumulada, descarga, meseta) | `analytics.adaptation` → `reasons` | `GET /me/adaptation` |
| Readiness diario y ajuste de la sesión de hoy | `analytics.readiness`, `autoregulation` | `PUT /me/recovery` (`factors`), `GET /me/autoregulation` |

- **Planes**: `explainability` (y `intelligence`) están en Pro y Elite; en Free los endpoints `/me/explain/*` devuelven 403. Se eliminó la flag `coach`.
- **Garantías**: misma entrada → misma explicación; sin datos personales enviados a terceros; sin coste por consulta.
- **Límite**: el motor no responde preguntas en lenguaje libre. Solo explica las decisiones que calcula.
