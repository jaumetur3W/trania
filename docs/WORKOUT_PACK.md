# Smart Workout & UX Pack

Seis funcionalidades para la app del socio. La lógica deportiva vive en `engines/` (funciones puras, sin BD ni web); los endpoints orquestan y filtran por `gym_id`; las pantallas solo presentan.

## Equivalencias con el enunciado original
| Enunciado | Implementación | Motivo |
|---|---|---|
| `gym_equipment_inventory` con `status = 'OPERATIONAL'` | Tabla existente `equipment` (`status = 'available'`; `out_of_order`/`maintenance` = no operativo) | Ya existía el inventario con su gestión de averías; no se duplica |
| `pattern_id` | `exercises.movement_pattern` | Es el patrón biomecánico del catálogo |
| `POST /api/v1/sessions/active/swap-options` | `POST /me/workouts/current/swap-options` | La API no usa prefijo `/api/v1`; "sesión activa" = `/me/workouts/current` |
| `POST /api/v1/profile/import-history` | `POST /me/history/import` y `GET /me/history/export` | Misma razón: convención `/me/...` |

## 1. Smart Swap
- **Motor** `trania_engines.swap.rank_swap_options(actual, candidatos, material_operativo, …)`: devuelve alternativas ordenadas por patrón (100/70/40 puntos) y tipo de material (+20 mismo material, +10 comparte), con **motivos** en español. Si el material del ejercicio actual no está operativo, prefiere peso libre (+15) y luego máquinas operativas (+5). Excluye limitaciones articulares, dificultad superior al nivel y material no operativo.
- **Disponibilidad** (`facilities/availability.py`): una etiqueta de material (`machine`, `cable`→`pulley`, `barbell`, `dumbbell`, `bench`) queda *bloqueada* solo si el gimnasio tiene equipos activos de esa categoría y **ninguno** operativo. Si no hay equipos registrados de esa categoría se asume disponible (gimnasios con inventario sin rellenar no pierden sugerencias). `rack` y `bodyweight` no se inventarían.
- **Endpoint**: filtra por el gimnasio del socio, exige sesión abierta y ejercicio sin series (404/409 si no). Se restringe a su perfil de material y limitaciones, igual que `substitute`, y a **mismo músculo principal**, para que lo sugerido se pueda aplicar con `POST /me/workouts/{log}/exercises/{el}/substitute`.
- `ExerciseLogOut.equipment_issue` avisa a la app de averías sin preguntar.
- **Mobile**: botón "Smart Swap" en cada ejercicio sin series (destacado si hay incidencia) con las alternativas y sus motivos.

## 2. Live Workout Mode (mobile)
- **Autocompletado** (`lib/liveWorkout.ts → nextSetDefaults`): peso = última serie de hoy (o carga aceptada por el motor / misma serie de la sesión anterior); repeticiones = las de la misma serie de la sesión anterior, para batirla.
- **Descanso** (`lib/restTimer.ts`): basado en una *marca de tiempo*, no en un contador, así sigue correcto en segundo plano; el aviso es una **notificación local** (`expo-notifications`). Configurable (automático sí/no, fijo 60/90/120/180 s o el del ejercicio) y persistido en `expo-secure-store`. Si se deniega el permiso, el temporizador funciona sin aviso del sistema.
- **Calculadora de discos**: peso total + barra (20/15/10 kg) → discos por lado con el redondeo disponible (discos 25 a 1,25 kg).

## 3. Mapa de calor y volumen efectivo
- **Motor** (`analytics.py`): una serie es *efectiva* si no es calentamiento y RIR ≤ 4 (sin RIR anotado cuenta). Principal = 1, secundarios = 0,5 (misma convención que el generador de rutinas). `volume_vs_plan` clasifica cada músculo: `low` < 0,5 · `below` < 0,85 · `on_target` ≤ 1,25 · `above`; `unplanned`/`none` sin plan.
- **Planificado**: `weekly_sets` de la rutina activa × factor de la semana del mesociclo (`periodization.volume_factor_for_week`, verificado contra `generate_mesocycle`); el mesociclo se repite cada 5 semanas desde la creación de la rutina.
- **API**: `GET /me/volume/weekly?week=AAAA-MM-DD` (socio) y `GET /members/{id}/volume/weekly` (entrenador; 404 fuera de su ámbito). **Web** (`ProgressPanel`, vista de socio y de entrenador) y **mobile** (pestaña Evolución) muestran el mapa como una cuadrícula de grupos musculares coloreada por nivel, con navegación semana a semana. No es una silueta anatómica.

## 4. Entrenamiento libre
`POST /me/workouts/start-free` (sin rutina ni mesociclo, `source='free'`), `POST /me/workouts/{id}/exercises` y `DELETE …/exercises/{el}` para gestionar ejercicios. Las series y las marcas personales se registran con el mismo código que una sesión pautada, y el historial, los PRs y el volumen semanal lo incluyen. Mobile: botón "Iniciar Entrenamiento Libre" en Inicio y en Entrenar.

## 5. Portabilidad (Hevy / Strong, RGPD art. 20)
- **Importar** `POST /me/history/import` (multipart: `file`, `unit` = `kg`|`lb`, `exercise_map` opcional `{nombre_csv: id_ejercicio}`). Reconoce columnas de Hevy y Strong (también en español), separadores `,` `;` tab y fechas ISO, «5 Mar 2026, 18:30» y dd/mm/aaaa (hora tomada como UTC). RPE → RIR = 10 − RPE. Límite 2 MB y 20.000 filas.
- Los nombres se casan con el catálogo del gimnasio (nombre, slug y alias en inglés de `portability/aliases.py`). Lo que no encaja se **devuelve en `unmatched_exercises`** para resolverlo con `exercise_map`; no se crean ejercicios automáticamente.
- **Idempotente**: cada sesión importada lleva una clave (`workout_logs.external_key`, único por socio); reimportar el mismo archivo no duplica. Los PRs se calculan en orden cronológico con la fecha de la serie.
- **Exportar** `GET /me/history/export?format=json|csv`. El CSV usa columnas de Hevy y se puede reimportar; neutraliza fórmulas (`= + - @`) para hojas de cálculo.
- Todo se guarda con el `gym_id` del socio y se consulta filtrando por él.

## 6. Resumen post-entrenamiento (mobile)
Volumen total, duración, series y PRs (calculados en servidor: `WorkoutLogOut.volume_kg/working_sets/duration_seconds`) y una **tarjeta 4:5** con el nombre, logo y colores del tenant (Brand System). "Compartir tarjeta" la captura como PNG (`react-native-view-shot`) y abre el menú nativo (`expo-sharing`); si no está disponible, comparte un texto.

## Pendiente / límites
- No verificado en dispositivo real: notificaciones locales, captura/compartir de imagen y segundo plano (los tests de Jest los simulan). Hay que probarlo en un build de desarrollo de Expo.
- La importación solo admite series por repeticiones; las de tiempo/distancia se rechazan con motivo.
- Migración `0018`: `workout_logs.source` y `external_key`.
