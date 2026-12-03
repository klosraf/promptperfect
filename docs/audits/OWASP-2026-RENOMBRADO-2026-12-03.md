# Renombrado OWASP LLM Top 10 a la edición 2026 y re-chequeo de LLM06:2026 / LLM08:2026 — acta del 2026-12-03

- **Segmento:** F8 del diseño `docs/DISENO-EXPLORACION-2026-12-03.md` (patrón C9): higiene de citas OWASP a la edición 2026 con sufijo de edición, más re-chequeo con evidencia de código de los dos controles cuya posición cambió de forma material — LLM06:2026 Unbounded Consumption y LLM08:2026 Hidden Context Exposure.
- **Alcance ejecutado:** barrido de citas en todo el repo, una única línea editada (un documento), cero ficheros de código tocados, y esta acta. Los huecos detectados en el re-chequeo se registran como hallazgos; **ninguno se corrige en este segmento** (una corrección es su propio segmento).
- **Fuentes de la renumeración:** la tabla 2025→2026 procede del artículo de Security Boulevard «OWASP Top 10 for LLM Applications 2026, Mapped to Controls», que declara haberla verificado contra el documento oficial de OWASP el 2026-10-29, corroborada por la guía de Modulos (ambas fuentes secundarias: la página principal de OWASP seguía mostrando la lista 2025 a finales de octubre de 2026, de ahí la regla del sufijo). Los cuatro mapeos sobre los que se apoya el diseño (LLM03, LLM06, LLM08, LLM10) coinciden exactamente en ambas fuentes.

## 1. Tabla de renumeración aplicada (2025 → 2026)

| ID 2026 | Riesgo 2026 | ID 2025 |
|---|---|---|
| LLM01:2026 | Prompt Injection | LLM01:2025 |
| LLM02:2026 | Sensitive Information Disclosure | LLM02:2025 |
| LLM03:2026 | Excessive Agency | LLM06:2025 |
| LLM04:2026 | Supply Chain | LLM03:2025 |
| LLM05:2026 | Data and Model Poisoning | LLM04:2025 |
| LLM06:2026 | Unbounded Consumption | LLM10:2025 |
| LLM07:2026 | Misinformation | LLM09:2025 |
| LLM08:2026 | Hidden Context Exposure | LLM07:2025 (System Prompt Leakage, renombrado y ampliado) |
| LLM09:2026 | Vector and Embedding Weaknesses | LLM08:2025 |
| LLM10:2026 | Improper Output Handling | LLM05:2025 |

El caso que obliga al sufijo: **LLM06 sin edición es ambiguo** — en 2025 nombra Excessive Agency y en 2026 nombra Unbounded Consumption. Toda cita sin sufijo se trata como ambigua a partir de esta acta.

## 2. Barrido de citas

Universo: `git grep -i "owasp"` y `git grep "LLM[0-9][0-9]"` sobre todo el repo (docs/, src/, supabase/, extension/, .claude/).

### 2.1 Cita actualizada (1)

| Fichero | Antes | Después | Por qué no cambia el significado |
|---|---|---|---|
| `docs/EXPLORACION-GLOBAL-PROMPTPERFECT-2026-11-12.md` (PP-14) | `OWASP LLM01` | `OWASP LLM01:2026 Prompt Injection` | LLM01 es Prompt Injection en ambas ediciones, con el mismo control citado (delimitar, validar salida, mínimo privilegio). La conclusión del documento queda intacta. |

### 2.2 Citas dejadas deliberadamente, con causa

| Fichero | Cita | Causa |
|---|---|---|
| `docs/EXPLORACION-GLOBAL-PROMPTPERFECT-2026-11-12.md` (PP-05) | «Red-teaming OWASP LLM Top 10» | Mención a nivel de lista, **sin ID de riesgo**: no puede leerse como otro riesgo. Se deja verbatim y la cubre la regla en adelante (§5). |
| `docs/EXPLORACION-GLOBAL-PROMPTPERFECT-2026-11-12.md` (PP-27) | «OWASP API Top 10» | Es el **OWASP API Security Top 10**, una lista distinta que la edición LLM 2026 no renumera. Fuera del alcance de este segmento. |
| `docs/audits/ENDURECIMIENTO-SAAS-2026-11-13.md` | «grounding en el anexo H8: … OWASP» | Mención genérica sin ID de riesgo; sin ambigüedad posible. Se deja. |
| `src/lib/promptTemplates.ts` (plantilla de auto-revisión) | «Walk OWASP Top 10 (2021)» | Es el **OWASP Top 10 de aplicaciones web**, ya calificado con su edición (2021) en el propio texto; es una plantilla de cara al usuario, no una cita LLM. Se deja. |
| `docs/DISENO-EXPLORACION-2026-12-03.md` | Edición 2026 | Ya cita la edición 2026 (es el documento que origina este segmento). Sin cambio. |

Ninguna cita del repo nombra un ID LLM distinto de LLM01, así que ninguna conclusión de auditoría previa cambia de significado con la renumeración: el riesgo de mala lectura era prospectivo (cuestionarios y auditorías de 2027 citarán la numeración 2026), no retrospectivo.

## 3. Re-chequeo LLM06:2026 — Unbounded Consumption

Verificado contra el código actual (rama `feat/db-production-hardening`, HEAD `a862492` más el working tree donde se indica).

### (a) Rate limiting por ruta e identidad de red — PRESENTE y por capas

Módulo: `src/lib/auth/rateLimit.ts` — ventana fija de 60 s, clave `ruta + IP` (`rateLimitKey`, para que agotar un endpoint no bloquee los demás), tope duro del propio mapa de claves (`MAX_TRACKED_KEYS = 10_000` con poda de ventanas expiradas: ni el limitador es un vector de consumo), presupuesto por defecto 5/min. El propio módulo documenta que `x-forwarded-for` es falsificable y se trata como clave débil, nunca como entrada de autorización.

Aplicación (presupuesto/minuto, verificado ruta a ruta):

| Ruta | Límite | Evidencia |
|---|---|---|
| `/api/optimize` | 20 | `src/app/api/optimize/route.ts:26,42` |
| `/api/optimize-sync` | 30 | `src/app/api/optimize-sync/route.ts:66` |
| `/api/translate` | 30 | `src/app/api/translate/route.ts:30` |
| `/api/verify-key` | 20 | `src/app/api/verify-key/route.ts:39` |
| `/api/local-scan` | 10, antes de tocar el sistema de ficheros | `src/app/api/local-scan/route.ts:28,43` |
| `/api/feedback` · `/api/feedback/status` | 30 · 60 | `feedback/route.ts:18`, `feedback/status/route.ts:13,20` |
| `/api/history` · `/api/save-history` | 60 · 30 | `history/route.ts:17,41`, `save-history/route.ts:13,16` |
| `/api/saved-prompts` (+ `versions`, `status`) | 60 lectura · 30 escritura | `saved-prompts/route.ts:23,91,245,298`, `versions/route.ts:25,59`, `status/route.ts:18` |
| `/api/guest-usage` | 30 | `src/app/api/guest-usage/route.ts:13,27,153` |
| `/api/stats` · `/api/share/generate` · `/api/profile` | 60 · 30 · 20 | `stats/route.ts:12,22`, `share/generate/route.ts:13,16`, `profile/route.ts:337` |
| `/api/auth/login` · `/api/auth/signup` | 5 (defecto del módulo) | `auth/login/route.ts:10`, `auth/signup/route.ts:35` |
| `/api/auth/forgot-password` · `/api/auth/update-user` · `/api/auth/claim-guest-history` | 8 · 20 · 20 | `auth/forgot-password/route.ts:37`, `auth/update-user/route.ts:10`, `auth/claim-guest-history/route.ts:9,13` |

Sin limitador, por diseño y sin coste de proveedor: `/api/config` (GET público que devuelve solo booleanos de capacidad — su propio comentario: «Booleans only — never leaks keys») y `/api/healthz` (sonda de vida). Ninguna de las dos alcanza un proveedor ni gasta cuota.

### (b) Topes de tamaño de entrada — PRESENTES

- Confirmado en HEAD: `src/lib/apiSchemas.ts:13,15` — `MAX_PROMPT_CHARS = 100_000` (rutas de optimización y guardado de historial) y `MAX_TEXT_CHARS = 50_000` (traducción), rechazados en los parsers (`apiSchemas.ts:76,139,399`).
- `src/app/api/saved-prompts/route.ts:14` — truncado de campos a `MAX_TEXT = 100_000` al persistir.
- En el working tree (frente paralelo, **aún sin confirmar**): `src/lib/httpBody.ts:23` — `MAX_JSON_BODY_BYTES = 1_000_000` aplicado en `src/proxy.ts` a todo `/api/*`, con doble capa (cabecera declarada + medición del cuerpo leído). Se cita como control en curso, no como control asentado.

### (c) Cuota guest — PRESENTE y atómica en servidor

- `src/lib/guest.ts:2,19` — `GUEST_LIMIT = 5` optimizaciones por invitado (configurable por `NEXT_PUBLIC_GUEST_TOKEN_LIMIT`).
- Migración `supabase/migrations/20261112000001_atomic_guest_usage.sql:20,39` — RPC `increment_guest_usage` con `UPDATE … WHERE optimization_count < p_limit`: el incremento y el tope son una sola operación atómica, ejecutable solo por `service_role` (GRANT en la misma migración). La ruta conserva una vía legada que aplica el mismo tope (`guest-usage/route.ts:116`).

### (d) Cotas por llamada a proveedor — PRESENTES

- `optimize-sync`: `AbortSignal.timeout(45_000)` y `maxRetries: 1` en ambas vías de generación (`route.ts:145-167`).
- `optimize` (streaming): `maxDuration = 60` (`route.ts:18`) y `maxRetries: 1`.
- `translate`: timeout de 45 s y `maxRetries: 1` (`route.ts:30` y llamada al proveedor).
- `verify-key`: cada sonda a proveedor con `AbortSignal.timeout(5_000)` (`route.ts:5,14,19,34`).
- Salida: `getProviderCallOptions` fija `maxOutputTokens: 16000` en la vía OpenAI (`src/lib/providers.ts`, consumido en `optimize/route.ts:104` y `optimize-sync/route.ts:151,167`).

### Hallazgos (registrados, NO corregidos en este segmento)

- **F8-G1 — El limitador es memoria de proceso.** El estado vive en un `Map` a nivel de módulo (`rateLimit.ts`): los presupuestos son por instancia, no globales. En un despliegue multi-instancia el límite efectivo se multiplica por el número de instancias. Es la partida diferida permanente del proyecto (rate-limit distribuido solo si se acredita despliegue multi-instancia); se deja constancia de que, hasta entonces, el control es por instancia.
- **F8-G2 — Tope explícito de tokens de salida solo en OpenAI.** Para Gemini y Anthropic la cota de salida descansa en el tope de entrada + las cotas de tiempo (45 s / 60 s) + los defectos del proveedor, no en un `maxOutputTokens` explícito de este código. El coste por petición queda acotado de forma indirecta, no declarado.
- **F8-G3 — Sin presupuesto por cuenta sobre las rutas autenticadas.** Las claves de limitación son IP (débiles por diseño, ver §a). La vía guest sí tiene cuota por identidad (§c); una sesión autenticada que optimiza con la clave del servidor queda bajo el límite por IP y la exigencia de sesión-o-BYOK de `optimize-sync`, sin un presupuesto por cuenta adicional. La fila PP-28 de la exploración del 2026-11-12 ya pedía limitación por cuenta además de por IP; sigue abierta como hallazgo para su propio segmento.

**Veredicto LLM06:2026:** controles presentes y en capas (tasa por ruta, tamaño de entrada, cuota guest atómica, tiempo y reintentos por llamada). Tres observaciones registradas arriba; ninguna se corrige aquí.

## 4. Re-chequeo LLM08:2026 — Hidden Context Exposure

La edición 2026 renombra y amplía el antiguo System Prompt Leakage: el riesgo es que contexto oculto (secretos, credenciales, lógica de autorización) viva en prompts o plantillas y quede expuesto al modelo o a través de él. Verificación:

- **Los system prompts no contienen secretos ni lógica de autorización.** `src/lib/prompts.ts` (218 líneas, leído íntegro) contiene los 12 modos (better, shorter, longer, specific, cot, developer, research, beginner, product, marketing, production, repair) y son exclusivamente instrucciones de ingeniería de prompts más el contrato de salida. Ninguna clave, credencial, token ni regla de autorización aparece en ellos. El modo `production` *menciona* «secrets handling, auth boundaries» como temas que el prompt maestro del usuario debe cubrir en **su** proyecto: es materia de estudio para el directorio del usuario, no un secreto ni lógica embebida.
- **La autorización se decide en código, nunca en un prompt.** Las rutas resuelven identidad y sesión en TypeScript (p. ej. `optimize-sync` exige sesión cuando no hay clave BYOK; las rutas de `saved-prompts` acotan por usuario vía identidad + RLS). Ningún prompt pide a un modelo conceder o denegar nada, y en ningún punto se trata el system prompt como control de seguridad — que es exactamente la postura que la edición 2026 prescribe.
- **Las claves BYOK viajan solo como credenciales de transporte.** Cliente → app: cabecera `Authorization: Bearer …` (`src/hooks/useOptimizeRunner.ts:420,517`) o campo `apiKey` del cuerpo dirigido a la propia API de la app (`src/lib/client/optimizeApi.ts:9`). Servidor → proveedor: `createProvider` entrega la clave al cliente SDK del proveedor (`src/lib/providers.ts`). **Ninguna ruta de código interpola una clave en el texto de un prompt**: la llamada al modelo es `generateText`/`generateObject({ system: getSystemPrompt(mode), prompt: promptRaw })` (`optimize-sync/route.ts:129,145-162`) — el `system` es el prompt estático del modo y el `prompt` es el texto del propio usuario.
- **La pasada de reparación (F4) tampoco expone contexto.** `buildRepairRequest` (`src/lib/repair.ts`) incrusta solo el prompt original del usuario, el prompt mejorado y las descripciones deterministas de fallo; sin claves ni configuración del servidor.
- **Las plantillas no esconden credenciales ni lógica.** `src/lib/promptTemplates.ts` (1 334 líneas) es la biblioteca de prompts de cara al usuario. Las únicas coincidencias con vocabulario de secretos son temas de revisión dentro de plantillas («secret handling», «secret inventory (where keys live, rotation)») y marcadores que rellena el usuario al usarlas (`{{SECRETS_STORE}}` en las plantillas de hardening). No hay ninguna credencial real, ningún endpoint con credencial ni lógica de autorización embebida.
- **La extensión no contiene prompts de sistema ni secretos de la app.** Guarda la clave BYOK **del propio usuario** en `chrome.storage.local` (migrada fuera de `chrome.storage.sync`: `extension/background/service-worker.js:43-51`) y la envía como cabecera `Authorization: Bearer …` a la API de la app (`service-worker.js:94`). Los textos que optimiza son la selección del usuario.

**Veredicto LLM08:2026:** ningún contexto oculto (secretos, credenciales o lógica de autorización) vive en prompts ni plantillas, y ningún secreto se interpola en texto de prompt en ninguna ruta. Sin hallazgos.

## 5. Regla en adelante

Toda cita nueva al OWASP LLM Top 10 lleva sufijo de edición (`LLMnn:YYYY`) y nombre del riesgo en esa edición. Si una edición futura vuelve a renumerar, las citas se traducen con la tabla de §1 (o su sucesora), nunca se reinterpretan en silencio.

## 6. Puertas

Segmento documental: la única edición es una línea en un fichero de `docs/`; no se ha tocado ningún fichero de código. Aun así se ejecutaron las puertas completas sobre el árbol con el frente paralelo presente: `npm run typecheck` exit 0, `npm run lint` (`--max-warnings=0`) limpio, y suite Vitest completa **105 ficheros, 684/684 tests en verde**.


## Adenda de cierre (F11, 2026-12-03)

**F8-G2 corregido** en el segmento F11: `getProviderCallOptions` (`src/lib/providers.ts`) devuelve ahora el tope explícito `maxOutputTokens: 16000` para los tres proveedores — la opción de nivel SDK se mapea al parámetro nativo de cada uno (`generationConfig.maxOutputTokens` en Google, `max_tokens` en Anthropic, verificado en el SDK instalado) — con tests unitarios por proveedor en `src/lib/providers.test.ts`. El hallazgo original queda como registro histórico; esta adenda no lo reescribe.
