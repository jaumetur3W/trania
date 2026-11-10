# ADR 0004 – Motores algorítmicos aislados
Los algoritmos de entrenamiento vivirán en `engines/` como funciones puras y explicables, sin dependencias web/BD, para poder probarlos con datos sintéticos y evolucionarlos sin tocar la API. La IA generativa nunca decidirá cargas, progresión ni seguridad.
