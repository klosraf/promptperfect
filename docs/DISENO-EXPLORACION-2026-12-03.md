# Exploración global 2026-12-03 — diseño y veredicto

Orden del titular (2026-12-03, chat principal): exploración global y
perfeccionamiento refinado extremo, con el método del proyecto —
exploración y diseño con veredicto antes de implementar. Este
documento es el diseño; la implementación es un acto posterior que se
ejecuta por segmentos con puertas y checkpoint.

Fuentes: informe de exploración en
`~/workspace/research_notes/promptperfect-exploracion-2026-12-03/report.md`
(delta verificado contra el informe del 2026-11-22, con notas y nivel
de confianza por hallazgo) y auditoría propia del repo del 2026-12-03.

## Hallazgos que mueven el diseño

1. **Las plataformas abandonaron esta superficie.** Anthropic retiró
   su Workbench e improver (2026-08-17) y OpenAI cerró Evals, su
   optimizador con datasets y los prompt objects (2026-11-30),
   remitiendo a promptfoo y a «los prompts viven en tu código». La
   arquitectura propia del proyecto (prompts en el repo, BYOK,
   evaluación propia) queda validada por el movimiento del mercado.
2. **Microsoft productizó el bucle GEPA** (Foundry Agent Optimizer):
   reflexión sobre fallos, candidatos evaluados en minibatch, frente
   de Pareto y aprobación humana del líder. Es la referencia viva del
   patrón «candidatos entre los que el usuario elige».
3. **La evaluación maduró a disciplina de calibración**: sin set
   humano etiquetado, kappa de Cohen y matriz de confusión leída en la
   fila de fallos, ninguna cifra de juez es defendible. El arnés
   propio ya mide cumplimiento determinista; le falta la vía de juez
   calibrado antes de publicar cualquier puntuación de calidad.
4. **Salidas estructuradas GA en los tres proveedores** (OpenAI,
   Anthropic, Gemini): el contrato de cambios puede pasar de
   «parseo tolerante» a «forma garantizada por esquema» donde el
   proveedor lo soporte, conservando el parseo como fallback.
5. **Supabase retira las claves legadas** (`anon`/`service_role`) a
   favor de claves publishable/secret con reloj de fin de 2026: hay
   una migración de claves que preparar para la ventana de producción.
6. **OWASP publicó la edición 2026** de su Top 10 LLM con
   renumeración pesada: las citas del proyecto deben pasar a la
   edición 2026 con sufijo de edición.
7. **La revisión por cambio ya es el estándar** (editores, octubre
   2026) y el coste legible antes de ejecutar es el patrón de
   confianza vigente: estimación junto al botón, unidades consistentes,
   estimación etiquetada como estimación.

## Adjudicación de patrones candidatos (C1–C12 del informe)

| # | Patrón | Disposición |
| --- | --- | --- |
| C1 | Salidas estructuradas por proveedor para el contrato de cambios, con el parser tolerante como fallback | **APTO** — segmento F1 |
| C2 | Protocolo de calibración de juez para el arnés (set humano 100–200, doble etiquetado, kappa, matriz, tarjeta de calibración con hash de configuración) | **APTO como protocolo y tooling** — F2; ninguna puntuación de juez se publica hasta existir el set etiquetado |
| C3 | Puerta CI para cambios en los meta-prompts: arnés determinista en CI con tabla delta por caso en el PR; bloqueo solo sobre aserciones deterministas offline | **APTO** — F3; el job informa «no configurado» si falta el endpoint secreto, nunca bloquea por infraestructura ausente |
| C4 | Candidatos con frente de Pareto («optimiza ×N») | **APTO CON CAMBIOS** — ola 2, tras F6 (sin estimación de coste previa no se multiplica el gasto del usuario) |
| C5 | Segunda pasada reflectiva desde los fallos propios (lint/checks alimentan la reparación, una por clic) | **APTO** — F4 |
| C6 | Línea de tiempo de versiones con puntero «actual» móvil y resumen de cambios por versión | **APTO** — F5, capa de presentación sobre la historia de versiones ya construida |
| C7 | Estimación de coste previa a la ejecución (tasas fechadas y editables por el usuario, una sola unidad, EN/ES) | **APTO** — F6 |
| C8 | Migración de claves Supabase publishable/secret | **APTO como preparación** — F7: soporte dual en código (nombres nuevos con fallback a legados) y checklist en el runbook; la ejecución va en la ventana de producción del titular |
| C9 | Renumeración OWASP 2026 y re-chequeo de LLM06 (consumo sin límites) y LLM08 (exposición de contexto oculto) | **APTO** — F8 |
| C10 | Set dorado inicial generado desde el prompt del usuario («eval init») | **DIFERIDO con disparador**: tras F2 y F6; los casos generados jamás entran en el set de contrato de la app sin aprobación |
| C11 | Moneda de plataforma: React Compiler y Cache Components tras medición | **APTO COMO ENSAYO MEDIDO** — F9; se adopta solo si el presupuesto de rendimiento mejora o se mantiene |
| C12 | Auditoría WCAG 2.2 dirigida (2.4.11, 2.5.8, 3.3.7) en web y extensión, ambos temas e idiomas | **APTO** — F10 |

## Orden de la ola 1

F1 (contrato garantizado) → F5 (línea de tiempo) → F6 (coste) →
F4 (pasada reflectiva) → F2 (tooling de calibración) → F3 (puerta CI)
→ F7 (claves, preparación) → F8 (OWASP) → F10 (WCAG) → F9 (ensayos de
plataforma medidos). Cada segmento: implementación, puertas completas
(typecheck, lint, build, presupuesto, Vitest, e2e donde aplique),
commit propio y verificación de CI. La ola 2 (C4, C10) exige sus
disparadores cumplidos y se presenta por separado.

## Coordinación

El árbol arrastra un frente sin confirmar ajeno a este programa
(43 entradas a 2026-12-03). Este programa trabaja con commits
acotados por ruta sobre la rama vigente y jamás barre ficheros de ese
frente; si un segmento necesita un fichero ocupado por él, el
segmento espera o se reordena, y el hecho se notifica.

## Límites intactos

La conexión real a la base de datos de producción la coloca el
titular en la Mac; F7 prepara el terreno y no ejecuta claves ni
migraciones. Ninguna cifra de evaluación se publica sin su protocolo
o con la etiqueta de provisional. Coste cero: ningún segmento de la
ola 1 requiere gasto; las llamadas BYOK de F4/C4 son del usuario en
su uso normal de la app, siempre con la estimación visible de F6
cuando aplique.

## Veredicto

**APTO CON CAMBIOS** — los cambios son las condiciones ya integradas
arriba: C4 y C10 fuera de la ola 1 con disparadores explícitos, C2
sin publicación de puntuaciones hasta calibrar, C3 sin bloqueo por
infraestructura ausente y C11 solo tras medición. Con esas
condiciones, el diseño está listo para implementarse por segmentos.
