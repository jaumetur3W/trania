# Fase 5 · Antropometría, recuperación y adaptación

> Todo son **indicadores orientativos**. No hay diagnóstico ni consejo médico, y ninguna función cambia cargas
> ni planes por sí sola: devuelve sugerencias que acepta la persona o su entrenador.

## Datos (migración 0008)
- `body_measurements`: peso, % graso medido, cintura, cadera, cuello, pecho, brazo, muslo. Una fila por socio y día;
  reenviar el mismo día actualiza solo las medidas enviadas.
- `recovery_checkins`: sueño (horas y calidad), agujetas, estrés, energía y pulso en reposo opcional. Una por socio y día;
  guarda la puntuación calculada en ese momento.

## Privacidad
- Son datos de salud: solo se guardan si el socio tiene **perfil deportivo** (que exige consentimiento explícito); si no, 409.
- Aislamiento por gimnasio (404 cruzado). Un entrenador solo ve a sus clientes asignados.
- La auditoría registra la acción y los campos tocados, **nunca los valores**.
- El socio puede borrar sus medidas (`DELETE /me/measurements/{id}`).

## Motor (`trania_engines.analytics`, `analytics-1.0`)
| Función | Qué hace | Limitaciones |
|---|---|---|
| `bmi`, `waist_hip_ratio`, `waist_height_ratio` | Cocientes simples | El IMC no distingue músculo de grasa |
| `navy_body_fat` | Estimación del % graso (fórmula de la Marina) | Error típico de varios puntos; solo con medidas coherentes |
| `trend_per_week` | Pendiente semanal por mínimos cuadrados | Exige ≥3 medidas repartidas en ≥14 días; confianza según nº de puntos |
| `weight_goal_feedback` | Compara la tendencia con el objetivo | Avisa si el ritmo es muy rápido; no prescribe dietas |
| `readiness` | Puntuación 0–100 (sueño 30 %, calidad 15 %, agujetas 20 %, estrés 15 %, energía 20 %, −10 si el pulso sube ≥7 ppm sobre su media; −5 / −10 si la HRV baja a ≤90 % / ≤80 % de su mediana de 14 días, solo con ≥5 días de base) | Banda buena ≥70, intermedia ≥45, baja <45. En «baja» remite a un profesional si hay dolor o persiste |
| `adaptation` | Estado: `adapting`, `plateau`, `accumulating_fatigue`, `deload_due` o `insufficient_data` | Necesita ≥3 semanas con entrenos; sin datos de fuerza dice «datos insuficientes» |

Reglas de `adaptation`: fatiga acumulada si (fuerza −2 % o peor) y (sensación media ≤2,5 o recuperación <50), o ambas bajas;
descarga recomendada tras ≥6 semanas seguidas sin una semana ≤70 % del volumen; aviso si el volumen sube >30 % de golpe.
La fuerza se mide con el 1RM estimado (Epley) por ejercicio comparando la primera y la última semana de la ventana de 8 semanas.

## API
Socio (`workouts:self`): `PUT/GET /me/measurements`, `DELETE /me/measurements/{id}`, `GET /me/body-summary`,
`PUT/GET /me/recovery`, `GET /me/adaptation`.
Personal (`workouts:read`, y `sport:write` para escribir medidas): `GET /members/{id}/measurements|body-summary|recovery|adaptation`,
`PUT /members/{id}/measurements`.

## Pendiente
Gráficas de evolución, la app móvil, y que la recuperación baja ajuste la sesión del día (hoy solo se aconseja).
