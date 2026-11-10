# ADR 0006: revocación de JWT con jti en memoria

- Estado: aceptado
- Fecha: 2026-11-09

## Contexto
La plataforma necesita poder cerrar sesión de forma inmediata sin borrar usuarios ni depender de un provider externo. El backend usa JWT propios y validación local; un logout simple sin revocación dejaría tokens válidos hasta expirar.

## Decisión
Se añade un claim `jti` a cada JWT y se mantiene una lista de tokens revocados en memoria. Cuando el usuario hace POST /auth/logout, se lee el bearer actual, se valida el token y se añade su `jti` a la denylist. La validación del token extrae el `jti` y rechaza 401 si aparece en la denylist.

## Consecuencias
- Ventajas: cierra la sesión inmediatamente, sin cambios de esquema ni migración de base de datos, y mantiene la API compatible.
- Limitaciones: la revocación vive en la memoria de la instancia actual; no se comparte entre nodos ni se conserva tras reinicio. Por tanto, es adecuada para entornos locales o un único proceso, no para despliegues multiinstancia con balanceador. Para producción se recomienda un store distribuido (Redis, tabla de revocación o provider de sesión) y, si procede, refresh tokens con rotación.
