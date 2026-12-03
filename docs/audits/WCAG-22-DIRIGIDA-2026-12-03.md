# Auditoría WCAG 2.2 dirigida — F10 (2026-12-03)

Auditoría acotada a tres criterios de WCAG 2.2 AA, en la app web y en el
popup de la extensión, en ambos temas (claro/oscuro comparten geometría:
todos los tamaños son px/rem, independientes del esquema de color).

**Nota de idioma.** La interfaz de la app y del popup se sirve solo en
inglés (no existe capa de i18n de UI en el proyecto; el eje EN/ES aplica
al contenido — plantillas y prompts —, no a los controles). Por tanto no
hay varianza geométrica por expansión de texto ES en estos controles; se
declara así en lugar de fingir una pasada ES de UI que no existe.

**Convención de medida (2.5.8).** Tamaños calculados desde el CSS/clases
Tailwind del código (spacing: 0.5=2px, 1=4px, 1.5=6px, 2=8px, 2.5=10px,
3=12px, 4=16px; borde `border` = 1px por lado; line-height heredado =
factor 1.5 de preflight salvo `leading-*` explícito; en el popup, factor
≈1.2 del UA). Cuando un control concreto es alcanzable en un navegador
real, la medida calculada se contrasta con `boundingBox()` en e2e
(`e2e/wcag22.spec.ts`). Política aplicada: todo objetivo interactivo
< 24px se corrige con un tamaño mínimo de 24px aunque la excepción de
espaciado pudiera salvarlo (la excepción depende del layout vecino y es
frágil ante rediseños); solo se invoca la excepción *inline* (enlaces
dentro de una frase) y la de espaciado donde se documenta expresamente.

---

## 2.4.11 Focus Not Obscured (Minimum)

| # | Superficie | Chequeo y método | Resultado |
|---|---|---|---|
| 1 | `/app`: header fijo `h-14` (56px, `WorkspaceHeader.tsx:34`) | `main` es un contenedor de scroll propio con `mt-14` (`app/page.tsx:121`): su scrollport empieza en y=56, exactamente bajo el header; al recibir foco, un elemento solo puede alinearse dentro de ese scrollport, nunca bajo el header. Inspección de código + e2e (foco en el textarea principal y caja ≥ 56px del top del viewport). | **PASS** |
| 2 | `/app`: aside fijo `HistoryPanel` (`top-14 right-0 w-72`, `app/page.tsx:273`) | El contenedor raíz aplica `md:pr-72` con usuario (`app/page.tsx:111`): el contenido de `main` nunca pasa bajo el aside, y el aside empieza bajo el header. Inspección de código. | **PASS** |
| 3 | `/s/[shareId]`: header `sticky top-0` (~65px: `py-4` 32 + contenido 32 + borde 1, `s/[shareId]/page.tsx:91`) | Sin `scroll-margin`/`scroll-padding` en ningún sitio: al recibir foco por teclado, el `CopyButton` (32px) y los enlaces CTA pueden alinearse al borde superior del viewport y quedar **totalmente cubiertos** por el header sticky. Inspección de código + e2e del mecanismo (la página compartida exige datos de BD; se verifica en navegador real que la regla global queda aplicada y computada, y la altura del header se mide desde el código). | **FIXED** — `html { scroll-padding-top: 5rem; }` (80px > 65px) en `globals.css`. Efecto colateral aceptado: los anclajes de `/docs` suman su `scroll-mt-6` existente (aterrizan 24px más abajo; cosmético, sin regresión funcional). |
| 4 | Landing, `/docs`, `/library`, `/profile`, `/login`, `/signup` | Headers en flujo normal (no sticky/fixed): `LandingHeader` en flujo, header de docs en flujo. Sin barras fijas superiores. Inspección de código. | **PASS** |
| 5 | Diálogos `ui/Modal.tsx` | El modal atrapa el foco dentro del panel visible (trap en `Modal.tsx:54`); ningún elemento enfocado queda tras el backdrop. Inspección de código. | **PASS** |
| 6 | `AppSettingsPanel`: sheet fijo `z-50` + backdrop `z-40` (`AppSettingsPanel.tsx:230-237`) | El sheet **no** atrapa el foco ni lo mueve dentro al abrirse: tabulando desde el fondo se puede enfocar contenido tras el backdrop, totalmente cubierto. Inspección de código (sin trap, sin `inert`, sin gestión de foco en el fichero). | **FAIL con causa** — la remediación es gestión de foco (trap + foco inicial), un cambio de comportamiento fuera del alcance CSS/componente-menor fijado para F10. Queda como hallazgo para un segmento posterior; no se maquilla como PASS. |

## 2.5.8 Target Size (Minimum) — app web

PASS por cálculo (≥24px en ambas dimensiones; extracto de los
principales): sistema `Button` sm/md/lg/icon = 32/40/44/36px ·
`ThemeToggle` 36×36 · enlaces de nav del workspace 33px · `Sign up`
33px · `SegmentedToggle` ≈30px · botón Optimize 48px · `ShareButton`
39px · `TranslateButton` 32px · pulgares de `FeedbackButtons` 28px
(18 icono + 8 padding + 2 borde) · `HistoryPanel`: «New prompt» 32px,
fila de historial ≥57px, borrar 32×36 · cierre de `AppSettingsPanel`
36px · menú de cuenta: disparador 40px, ítems 41px · botón utilitario
de `PromptInput` 28px · botón de andamio de `PromptAnalysisPanel` 28px ·
botón de `RepairActions` 28px · botón de `StreamingPromptOutput` 28px ·
chips de filtro de biblioteca 32px · conmutador de tarjeta de guardado
≥47px · «Save (snapshots a version)» ≈29px · «Load more» 41.5px ·
«Use template» 35.5px · `ProjectLinker`: botón principal 37.5px,
Scan/Audit 32px · inputs de auth y botones ≈45px · botones de perfil
35–37px · `CopyButton` de la página compartida 32px · CTAs de la página
compartida ≈41px.

| # | Control | Medida antes | Resultado |
|---|---|---|---|
| W1 | `ExplanationPanel`: conmutador de cabecera «What changed and why» (`ExplanationPanel.tsx:108`) | ≈19.5px de alto (texto 13px × 1.5) | **FIXED** — `min-h-6` (24px). Sin impacto visual: la fila ya mide ≈30px por el `SegmentedToggle` vecino. |
| W2 | `ExplanationPanel`: botón **Revert** por cambio (`ExplanationPanel.tsx:178`) | ≈23.6px (11px × 1.6 = 17.6 + 4 padding + 2 borde) — bajo el mínimo por 0.4px y a merced del render de fuente | **FIXED** — `inline-flex min-h-6 items-center` (24px). |
| W3 | `PromptAnalysisPanel`: conmutador de cabecera (`PromptAnalysisPanel.tsx:48`) | ≈22.5px (la insignia de puntuación manda: 16.5 + 4 + 2) | **FIXED** — `min-h-6` (24px). |
| W4 | `SavedPromptsTab`: botón **Restore** de versión (`SavedPromptsTab.tsx:369`) | ≈23.25px (11.5px × 1.5 + 4 + 2) | **FIXED** — `inline-flex min-h-6 items-center` (24px). |
| W5 | `SavedPromptsTab`: acciones de texto Re-optimize / Delete / Edit (`SavedPromptsTab.tsx:214-243`) | 21px (14px × 1.5, sin padding) | **FIXED** — `min-h-6` (24px). |
| W6 | `SavedPromptsTab`: «Cancel» del formulario de edición (`SavedPromptsTab.tsx:283`) | ≈18.75px (12.5px × 1.5) | **FIXED** — `inline-flex min-h-6 items-center` (24px). |
| W7 | `TemplatesTab`: «Save template» (`TemplatesTab.tsx:170`) | 21px | **FIXED** — `min-h-6` (24px). |
| W8 | `HistoryPanel`: «Dismiss» de error (`HistoryPanel.tsx:79`) | 15px (10px × 1.5) | **FIXED** — `inline-flex min-h-6 items-center px-1` (24px). |
| W9 | `SavePromptButton`: disparador «Save to Library» y botones Save/Cancel de la fila de título (`SavePromptButton.tsx`) | 21px | **FIXED** — `min-h-6` / `inline-flex min-h-6 items-center` (24px). El botón «Saved!» está `disabled`: no es un objetivo activable y queda fuera del criterio. |
| W10 | `ProjectLinker`: conmutador «Scan a local-disk path» (`ProjectLinker.tsx:245`) | 18px (12px × 1.5) | **FIXED** — `min-h-6` (24px). |
| W11 | `profile/page.tsx`: «Sign out» (`profile/page.tsx:298`) | 21px | **FIXED** — `inline-flex min-h-6 items-center` (24px). |
| W12 | `login/page.tsx:393` y `signup/page.tsx:242`: botón de mostrar/ocultar contraseña | **16×16px** (solo el icono, sin padding) — el defecto más claro de la pasada | **FIXED** — `flex h-6 w-6 items-center justify-center` (24×24). Cabe en el `pr-10` (40px) del input: 12 (right-3) + 24 = 36 ≤ 40. |
| W13 | Enlaces de navegación de `/docs` («On this page», 21px) | 21px de alto, en lista con `gap-2` (8px) | **PASS por excepción de espaciado** — el círculo de 24px sobresale 1.5px por lado y no alcanza a ningún otro objetivo (hueco de 8px entre filas/columnas). Se documenta; no se corrige por ser lista de navegación en prosa fuera del alcance dirigido. |
| W14 | Enlace «Beagle» en `LandingHeader` | dentro de la frase «by Beagle» | **PASS por excepción *inline*** (objetivo dentro de una frase de texto no-objetivo). |

Contraste en navegador real (e2e `wcag22.spec.ts`): `ThemeToggle`
(landing y workspace), botón Optimize, botones de `ProjectLinker`
(principal y conmutador de escaneo local, este último medido tras la
corrección) y el botón de contraseña de `/login` se miden con
`boundingBox()` ≥ 24px en la build de producción. Los controles que
exigen sesión y datos (Restore de versiones, Revert por cambio) no son
alcanzables sin backend en e2e: su veredicto descansa en el cálculo
desde el código, declarado como tal.

## 2.5.8 Target Size (Minimum) — popup de la extensión

Medido control a control sobre `extension/popup/popup.html` (CSS del
propio fichero; line-height del UA ≈1.2):

| Control | Medida | Resultado |
|---|---|---|
| Enlaces «App» / «Docs» (`.links a`) | ≈14.5px de alto (11px, sin padding) | **FIXED** — `display:inline-flex; align-items:center; min-height:24px` en `.links a`. |
| `#optimizeBtn` | ≈29.6px (13px + 14 padding) | PASS |
| `#copyBtn` | ≈25.2px (11px × 1.2 = 13.2 + 10 padding + 2 borde) | PASS (marginal, calculado) |
| `summary` (Settings) | ≈29.2px (13.2 + 16 padding) | PASS |
| `select#mode` / `select#provider` | ≈31.6 / 33.6px | PASS |
| inputs de ajustes | ≈32.4px | PASS |
| `#save` | ≈31.6px | PASS |
| textareas | ≥80px | PASS |
| Enlace del footer (beaglecorp.com) | dentro de la frase del footer | PASS por excepción *inline* |

## 3.3.7 Redundant Entry

| # | Tramo del flujo | Chequeo y método | Resultado |
|---|---|---|---|
| 1 | Optimize → Save | `SavePromptButton` recibe `originalPrompt`, `optimizedPrompt`, `explanation`, `mode` y `provider` por props desde el estado de la corrida (`RunActions.tsx:61`): el texto optimizado **nunca** se vuelve a teclear. El único campo pedido es un título — información que el usuario no ha introducido antes en el proceso (3.3.7 cubre re-introducir datos ya introducidos, no datos nuevos). Inspección de código. | **PASS** |
| 2 | Optimize/Save → Share | `ShareButton` actúa solo con `historyId`; la URL se genera en servidor desde la fila almacenada. Sin re-entrada de texto ni de título. Inspección de código. | **PASS** |
| 3 | Plantilla → Biblioteca | `saveTemplate` reutiliza `tpl.title` y los textos almacenados de la plantilla (`useSavedLibrary.ts:264-280`). Sin formulario intermedio. Inspección de código. | **PASS** |
| 4 | Edición en biblioteca | El formulario de edición se inicializa con `row.title` y `row.optimized_prompt` de la fila (`SavedPromptsTab.tsx`, `setEditState({...})`); nada se re-teclea desde cero. Inspección de código. | **PASS** |
| 5 | Re-optimize desde biblioteca | La fila almacenada viaja por props al workspace (`onReoptimize(row)`); sin re-entrada. Inspección de código. | **PASS** |

Sin defectos reales de re-entrada: no se ha tocado código por este
criterio.

---

## Resumen

- **2.4.11**: 5 PASS · 1 FIXED (header sticky de la página compartida,
  vía `scroll-padding-top` global) · 1 FAIL con causa (sheet de ajustes
  sin gestión de foco; remediación fuera del alcance de F10, registrada
  como hallazgo).
- **2.5.8**: 12 correcciones en la web (W1–W12) + 1 en el popup; el
  resto del inventario, PASS por cálculo ≥24px, por excepción *inline*
  o por excepción de espaciado documentada.
- **3.3.7**: PASS en los cinco tramos trazados; sin cambios.

Puertas: typecheck, lint, Vitest dirigido y completo, build,
presupuesto de bundle y e2e (incluida la spec nueva `wcag22.spec.ts`)
en verde sobre la build resultante; las cifras concretas quedan
asentadas en el mensaje de commit y en el informe del segmento.


## Adenda de cierre (F11, 2026-12-03)

El **FAIL de 2.4.11** sobre `AppSettingsPanel` (fila 6 de §2.4.11) queda corregido en el segmento F11: el sheet aplica ahora la misma gestión de foco que el `Modal` compartido — foco inicial dentro del panel al abrirse, trap de Tab/Shift+Tab mientras está abierto, cierre con Escape y restauración del foco al elemento que lo abrió al cerrarse — con tests de componente que lo cubren (`AppSettingsPanel.test.tsx`, bloque «focus management»). El veredicto original se conserva como registro histórico; esta adenda no lo reescribe.
