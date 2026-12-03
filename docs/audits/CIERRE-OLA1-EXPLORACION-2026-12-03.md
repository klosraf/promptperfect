# Cierre de la ola 1 — exploración global 2026-12-03

Diseño rector: `docs/DISENO-EXPLORACION-2026-12-03.md` (veredicto
APTO CON CAMBIOS). Exploración: informe delta del 2026-12-03 contra
el paisaje del 2026-11-22 (informe y notas en el espacio de
investigación del titular). Rama `feat/db-production-hardening`;
cada segmento con commit propio, puertas completas y push verificado
por `ls-remote`. El árbol arrastró durante todo el programa un frente
sin confirmar ajeno (~43 entradas): ningún segmento lo tocó; los
commits son acotados por ruta o por hunks, verificados en cada caso.

## Segmentos y evidencia

| Seg. | Contenido | Commit | Puertas |
| --- | --- | --- | --- |
| F1 | Salidas estructuradas con esquema para el contrato de cambios; el objeto se renderiza al texto canónico y todo el pipeline queda intacto; fallback al texto ante cualquier error; `generationPath` en observabilidad | `81f1992` | 629/629 |
| F5 | Línea de tiempo de versiones en la biblioteca: cabeza «Current» como puntero, resúmenes de cambios desde los parsers reales, restaurar = mover el puntero | `272de60` | 635/635 |
| F6 | Estimación de coste previa y post-run con una sola fuente de tasas fechada (2026-12-03) y anulable por el usuario; sin tasa fundamentable no hay número | `516c79d` | 656/656 |
| F4 | Pasada reflectiva de reparación desde los fallos propios (lint, variables caídas, tramos no coincidentes); una llamada por clic, sin bucle; mismo camino autenticado | `9732e4b` | 670/670 |
| F2 | Protocolo de calibración de juez + instrumento con auto-test estadístico; barra pre-registrada en la cota inferior del IC; **ninguna puntuación publicada** y ninguna tarjeta creada | `7c71abe` | self-test 25/25; suite 670/670 |
| F3 | Puerta CI de regresión para cambios del contrato/meta-prompts con el arnés propio; comparador validado contra la evidencia real asentada; sin configurar, informa y nunca bloquea | `b4ff114` | self-test 20/20; suite 670/670 |
| F7 | Soporte dual de claves Supabase publishable/secret (precedencia nueva, fallback legado, comportamiento idéntico solo-legado) + checklist de ventana; ninguna clave real tocada | `a862492` | 684/684 |
| F8 | Renumeración OWASP LLM Top 10 edición 2026 con sufijo; re-chequeos LLM06:2026 y LLM08:2026 con evidencia de código | `94a6934` | 684/684 |
| F10 | Auditoría WCAG 2.2 dirigida (2.4.11, 2.5.8, 3.3.7): 13 correcciones de tamaño, 1 de oscurecimiento de foco, 3.3.7 PASS; 1 FAIL declarado (foco del sheet) | `dbdccbc` | 684/684; e2e 15/15 |
| F9 | Ensayos medidos de plataforma: React Compiler y Cache Components, **ambos NO ADOPTADOS** con medición antes/después y reversión verificada | `3cc4ffe` | acta con tablas |
| F11 | Cierre de los dos defectos hallados por la propia ola: tope de salida 16.000 en los tres proveedores (F8-G2) y trampa de foco del sheet de ajustes (FAIL de F10), con adendas en ambas actas | `f64798f` | 689/689; e2e 15/15 |

Suite final de la ola: **689/689 tests en 105 ficheros**, typecheck y
lint en 0, build en 0, presupuesto de rendimiento en verde
(chunk máx. 121/200 KB gz, payload 686/800).

## Queda abierto, con causa

- **Ola 2 (decisión del titular, por diseño)**: C4 candidatos con
  frente de Pareto (disparador cumplido: F6 asentado) y C10 sets
  dorados generados desde el prompt del usuario (disparadores
  cumplidos: F2 y F6). Se presentan por separado antes de diseñar.
- **F8-G1** — el limitador de velocidad es por instancia (memoria de
  proceso): la partida diferida permanente del proyecto; solo se
  aborda si se acredita despliegue multi-instancia.
- **F8-G3 / PP-28** — presupuesto por cuenta en rutas autenticadas:
  hallazgo abierto desde noviembre; requiere diseño propio.
- **i18n de interfaz** — la app no tiene capa de traducción de UI
  (las cadenas son literales en inglés; lo bilingüe vive en prompts,
  plantillas y evaluación). Candidato registrado; sería un segmento
  propio que introduce el mecanismo para toda la app.
- **Ventana de producción (acto del titular, sin cambios)**: la
  conexión real a la BD la coloca él en la Mac. El runbook asentado
  suma ahora, preparadas y en orden: las tres migraciones pendientes,
  la convergencia `guest_usage`, las versiones de biblioteca, la
  guard BYOK a los 14 días y el intercambio de claves de F7 como
  paso de solo configuración.
