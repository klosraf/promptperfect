# Ensayos medidos de plataforma — F9 (2026-12-03)

Dos ensayos de plataforma Next 16.4.6 / React 19.2.3, adjudicados por
medición según el patrón C11 del diseño
(`docs/DISENO-EXPLORACION-2026-12-03.md`): nada se adopta por fe; cada
ensayo se mide contra el presupuesto de bundle y las suites completas,
y se adopta solo si las cifras se mantienen o mejoran y todas las
puertas quedan en verde. **Resultado: ningún ensayo se adopta.** Este
acta es el único artefacto del segmento; no sobrevive ningún cambio de
configuración.

## Entorno y método

- Rama `feat/db-production-hardening`, HEAD `dbdccbc`. El árbol arrastra
  el frente paralelo sin confirmar (43 entradas; diffstat 29 ficheros,
  +476/−224), idéntico antes y después de los ensayos.
- `next.config.ts` y `package.json` traían cambios ajenos. Los ensayos
  se midieron sobre el árbol tal cual, y las reversiones dejaron ambos
  ficheros con exactamente su diff ajeno (verificado: 0 menciones a
  `reactCompiler`, `cacheComponents` o `babel-plugin-react-compiler` en
  los diffs finales). `package-lock.json` no traía cambios ajenos y
  quedó restaurado a HEAD.
- Método por medición: build limpio (`npm run clean` + `npm run build`)
  cronometrado, `npm run perf:budget`, Vitest completo
  (`npm run test:run`), e2e completo (`npm run test:e2e`), `typecheck`
  y `lint`.

## Línea base (antes de todo ensayo)

| Métrica | Valor |
|---|---|
| Build | 31 s, exit 0 |
| Chunk JS máx. | 121 KB gz (presupuesto 200) |
| JS total | 494 KB gz (presupuesto 550) |
| CSS total | 15 KB gz (presupuesto 40) |
| Fuentes | 190 KB gz (presupuesto 260) |
| Payload | 699 KB gz (presupuesto 800) |
| Typecheck / Lint | exit 0 / exit 0 |
| Vitest | 105 ficheros, 684/684 tests (237 s) |
| E2E | 15/15 |

**Nota de reconciliación de `node_modules`.** El ciclo
install/uninstall del Trial A reconcilió `node_modules` contra el
lockfile (el lock no cambió; cambió el árbol instalado). Tras la
reversión, el build de restauración midió 120/481/14/190/686 KB gz con
hash de chunk estable y reproducible en dos builds consecutivos. Es la
segunda línea base posible, y se declara porque contra **ambas** el
veredicto del Trial A es el mismo.

## Trial A — React Compiler

Cambio ensayado: `reactCompiler: true` en `next.config.ts` +
`babel-plugin-react-compiler` 1.0.0 exacta como devDependency (la vía
que prescribe Next 16.4).

| Métrica | Base | Con compilador | Δ |
|---|---|---|---|
| Build | 31 s | 40 s (×2 builds, idénticos) | +9 s (≈ +29 %) |
| Chunk JS máx. | 121 KB gz | 129 KB gz | **+8** |
| JS total | 494 KB gz | 495 KB gz | **+1** |
| CSS total | 15 KB gz | 14 KB gz | −1 |
| Fuentes | 190 KB gz | 190 KB gz | = |
| Payload | 699 KB gz | 699 KB gz | = |
| Vitest | 684/684 | 684/684 | = |
| E2E | 15/15 | 15/15 | = |

La segunda build reprodujo las cifras con el mismo hash de chunk
(`1yklncqsbx-0k`): la regresión es determinista, no ruido. El runtime
del compilador se inlinea en los chunks (el chunk mayor crece 8 KB gz)
y la memoización automática no se traduce en ninguna mejora medible
del presupuesto en esta app. Ningún test se rompió: el compilador no
reveló ningún defecto de código.

**Veredicto: NO ADOPTAR.** La regla de adopción (chunk/total/payload en
la misma KB redondeada o mejor) falla en chunk (+8 KB gz) y en total
(+1 KB gz) frente a la línea base inicial; frente a la base reconciliada
tras la reversión (120/481/686) el retroceso es mayor (+9/+14/+13).
Reversión completa: flag retirado, dependencia desinstalada,
`package-lock.json` restaurado a HEAD.

## Trial B — Cache Components

Superficies candidatas, verificadas por inspección: `/` (landing) y
`/docs` ya salen prerenderizadas estáticas (○) en la línea base, sin
fetch de datos en servidor ni APIs dinámicas (sin `cookies()`,
`headers()`, `searchParams` ni `fetch` de servidor; el único `fetch(`
de `/docs` es una cadena dentro de un ejemplo de código). La galería
de plantillas vive en `/library`, superficie de usuario dinámica:
fuera de alcance por diseño.

**Paso 1 — solo el flag `cacheComponents: true`: el build falla** en
19 s con 9 errores, todos de la misma clase: la configuración de
segmento `runtime` (y `maxDuration` en dos ficheros) «is not compatible
with `nextConfig.cacheComponents`». Ficheros afectados, todos rutas API:

- `src/app/api/optimize/route.ts`
- `src/app/api/optimize-sync/route.ts`
- `src/app/api/translate/route.ts`
- `src/app/api/local-scan/route.ts`
- `src/app/api/feedback/route.ts`
- `src/app/api/feedback/status/route.ts`
- `src/app/api/healthz/route.ts`

Continuar el ensayo exigiría retirar esas configuraciones de segmento
de las rutas API: cambios forzados sobre superficies dinámicas/API,
exactamente la condición de parada del diseño («superficie a
superficie o no adoptar»).

**Veredicto: NO ADOPTAR — detenido en el paso 1.** No se aplicó
`use cache` en ningún fichero. El beneficio esperado era además
especulativo: las únicas superficies puramente estáticas ya son
estáticas sin el nuevo modelo de caché.

## Estado final tras las reversiones (verificación de cierre)

| Métrica | Valor |
|---|---|
| Build | 37 s, exit 0 |
| Chunk JS máx. / JS total / CSS / Fuentes / Payload | 120 / 481 / 14 / 190 / 686 KB gz |
| Typecheck / Lint | exit 0 / exit 0 |
| E2E | 15/15 |
| Vitest | 105 ficheros, 684/684 tests (201 s) |

Las cifras de bundle reproducen el build de restauración con el mismo
hash de chunk (`3at9855cm_w4c`): el árbol queda byte a byte en su
estado previo a los ensayos, con las 43 entradas del frente paralelo
intactas.

## Veredictos

| Ensayo | Veredicto | Causa |
|---|---|---|
| A — React Compiler | **NO ADOPTAR** | Regresión determinista del presupuesto: chunk +8 KB gz, JS total +1 KB gz; build +29 %; sin mejora medible que la compense |
| B — Cache Components | **NO ADOPTAR** (stop en el paso 1) | El flag global es incompatible con la config de segmento de 7 rutas API; adoptarlo forzaría cambios en superficies dinámicas, fuera del alcance del ensayo |
