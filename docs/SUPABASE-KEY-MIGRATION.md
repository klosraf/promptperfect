# Migración de claves Supabase: legadas → publishable/secret (F7)

**Estado: PREPARADA en código (segmento F7, 2026-12-03). Ejecución pendiente
de la ventana de producción del titular.** Ninguna clave real se creó,
rotó, desactivó ni usó al preparar este segmento.

## Por qué

Supabase retira las claves JWT legadas `anon` / `service_role` a favor de
las claves **publishable** (`sb_publishable_…`, visibles en el cliente) y
**secret** (`sb_secret_…`, solo servidor), con borrado de las legadas
previsto para finales de 2026. El diseño está en
`docs/DISENO-EXPLORACION-2026-12-03.md` (patrón C8, disposición «APTO
como preparación»).

## Qué dejó listo F7 en el código

Resolución dual en **todos** los puntos donde la app lee claves de
Supabase: el nombre nuevo gana cuando está presente y el nombre legado
queda como fallback. Con solo claves legadas, el comportamiento es
idéntico al anterior (mismos valores resueltos, mismo orden entre
alias legados en cada call site).

| Clave | Nombre nuevo (gana) | Fallbacks legados |
| --- | --- | --- |
| Cliente (publishable) | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `NEXT_PUBLIC_SUPABASE_ANON_KEY` |
| Servidor (secret) | `SUPABASE_SECRET_KEY` | `SUPABASE_SERVICE_ROLE_KEY`, alias `SUPABASE_SERVICE_KEY` |

Puntos de resolución:

- `src/lib/env.ts` — `getSupabasePublishableKey()` y
  `getSupabaseSecretKey()` (resolvers compartidos; un valor nuevo vacío
  o solo-espacios cae al legado, vía `normalizeEnvValue`).
- `src/lib/server/supabase.ts` — cliente de route handler (publishable),
  `getServiceClient()` y `getSupabaseAdminClient()` (secret; en
  `getServiceClient` el orden histórico entre alias legados se conserva:
  `SUPABASE_SERVICE_KEY` antes que `SUPABASE_SERVICE_ROLE_KEY`).
- `src/lib/server/supabaseRequestIdentity.ts` — `getAnonKey()` delega en
  el resolver compartido (nombre y contrato `null` intactos).
- `src/lib/client/supabase.ts` y `src/lib/client/supabaseBrowser.ts` —
  clientes de navegador (publishable).
- `src/lib/config.ts` — `getConfig()` / `configIssues()` (ambas claves).
- Rutas que construían su propio cliente anon: `src/app/auth/callback`,
  `src/app/api/auth/login`, `src/app/api/auth/forgot-password`,
  `src/app/api/auth/signup` (esta también antepone `SUPABASE_SECRET_KEY`
  en su cliente de servicio) y el middleware `src/proxy.ts`.
- Páginas cliente `src/app/login` y `src/app/signup` (publishable).

### Auditoría de fetch manual (paso 2 de F7)

Ninguna llamada directa a endpoints REST/Auth de Supabase pasa una clave
como `Authorization: Bearer` manual: todo el tráfico hacia Supabase va
por los clientes `supabase-js` / `@supabase/ssr`, que colocan la clave
en la cabecera `apikey` como corresponde a las claves nuevas.
Disposición de cada hallazgo con `Authorization` manual:

| Hallazgo | Destino real | Disposición |
| --- | --- | --- |
| `src/app/api/verify-key/route.ts` | APIs de OpenAI / Anthropic / Google con la clave **del proveedor LLM del usuario** | No es Supabase; sin cambios |
| `src/lib/client/promptPerfectAuthHeaders.ts` | API de la propia app, con el **access token de sesión del usuario** | Patrón correcto (JWT de usuario, no clave de API); sin cambios |
| `src/lib/server/supabaseRequestIdentity.ts` (`getDbForIdentity`) | Cliente `supabase-js` con `Authorization: Bearer <token de sesión>` y la clave publishable/anon como clave del cliente | Correcto: el Bearer es el JWT del usuario y la clave la gestiona la librería; sin cambios |
| `src/hooks/useOptimizeRunner.ts` | API de la propia app con la clave BYOK del proveedor LLM | No es Supabase; sin cambios |

## Inventario: dónde vive cada clave

| Lugar | Qué contiene | Nota para el swap |
| --- | --- | --- |
| Supabase Dashboard → Project Settings → API Keys | Origen de ambas claves (legadas y nuevas conviven hasta desactivar) | Crear ahí la publishable y la secret |
| Entorno de la app (`.env.local` en la Mac / variables del hosting) | `NEXT_PUBLIC_SUPABASE_URL`, clave publishable/anon, clave secret/service-role, alias `SUPABASE_URL` | Añadir los nombres nuevos; no borrar los legados hasta el paso final |
| Bundle del navegador | La clave publishable/anon queda **incrustada en build** (`NEXT_PUBLIC_…`) | El swap exige **rebuild + redeploy**, no solo reinicio |
| Extensión (`extension/`) | **Ninguna clave de Supabase** (verificado: sin referencias; se autentica contra la API de la app con la sesión del usuario) | Sin acción |
| CI (`.github/workflows/`) | Solo un `DATABASE_URL` local de test en `db.yml`; **ninguna clave de API de Supabase** | Sin acción |
| Scripts de migración (`supabase/migrate.js`) | Solo `DATABASE_URL` (acto del titular, nunca por chat) | Sin acción |

## Orden del swap (ventana de producción)

1. **Crear** en el Dashboard la clave publishable y la clave secret.
   Las legadas siguen activas: a partir de aquí ambos sistemas conviven.
2. **Configurar** los nombres nuevos en el entorno de la app
   (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`),
   dejando los legados intactos.
3. **Rebuild + redeploy** (obligatorio: la clave de cliente va en el
   bundle) y reinicio del servidor.
4. **Smoke checks** con la app ya sirviendo las claves nuevas:
   - Login/logout y sesión por cookie (cliente de route handler).
   - Cuota guest: la RPC `increment_guest_usage` responde vía el
     cliente de servicio (ruta `/api/guest-usage`).
   - Biblioteca: lectura y escritura de `saved-prompts` (listar, guardar,
     editar) con usuario autenticado.
   - `GET /api/healthz` y `configIssues()` sin avisos de configuración.
5. **Desactivar las claves legadas** en el Dashboard (paso final y único
   irreversible del proceso).
6. Retirar los nombres legados del entorno en el siguiente despliegue
   (opcional; el fallback simplemente deja de usarse).

## El borde afilado

Una clave **secret** enviada como `Authorization: Bearer` es rechazada
por Supabase: las claves nuevas viajan en la cabecera `apikey`, que es
lo que hacen los clientes oficiales. La auditoría de arriba ya dejó el
código limpio de ese patrón — no hay ningún fetch manual contra
Supabase que corregir el día del swap.

## Rollback

Hasta el paso 5 no hay nada irreversible: las claves legadas siguen
activas y tienen precedencia en cuanto se retira el nombre nuevo.
Rollback = quitar `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` /
`SUPABASE_SECRET_KEY` del entorno y rebuild + redeploy. Después del
paso 5, el rollback es recrear claves nuevas en el Dashboard (las
legadas desactivadas no vuelven).

## Su lugar en el runbook de producción

Esta migración **no necesita `DATABASE_URL`** ni toca la base de datos,
pero por diseño se ejecuta dentro de la misma ventana de producción que
el titular abre para las migraciones pendientes (runbook en
`docs/audits/APLICACION-PRODUCCION-2026-11-13.md`), **después** de los
pasos de migración y de la comprobación de la app (pasos 3–6 de ese
runbook), como bloque propio con su propio rebuild y su propia pasada
de smoke checks. Si la ventana se cierra antes, el swap puede esperar:
el código dual hace que el orden entre ambos procesos no sea crítico.
