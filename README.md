# Don Big · Coach de entretenimiento de Big Bola

Implementación en React + Vite del diseño `project/BETO Coach Chat.dc.html` (Claude Design).
El chat de Don Big va dentro de una maqueta de bigbola.mx, junto con el sistema gráfico y el "cerebro" de Don Big.

## Correr

```bash
npm install
npm run dev          # http://localhost:5173 — sin IA: usa respuestas armadas
npx netlify dev      # con la función /api/beto (requiere ANTHROPIC_API_KEY)
npm run build        # dist/
```

## Ajustes

| Ajuste | URL (pruebas) | Variable de compilación | Default |
|---|---|---|---|
| IA en preguntas libres | `?ia=0` | `VITE_BETO_LIVE_AI` | encendida |
| Tono | `?tono=suave\|normal\|rudo` | `VITE_BETO_INTENSITY` | `normal` |
| Sonido del silbato | `?sonido=0` | `VITE_BETO_SOUND` | encendido |
| Endpoint de IA | — | `VITE_BETO_ENDPOINT` | `/api/beto` |

Servidor (Netlify → Environment variables):

| Variable | Para qué | Default |
|---|---|---|
| `ANTHROPIC_API_KEY` (o `beto_key1`) | IA de Don Big (obligatoria para respuestas libres) | — |
| `API_FOOTBALL_KEY` (o `API_FOOTBALL`) | Partidos reales de Liga MX (api-sports.io). Sin ella, datos de ejemplo | — |
| `BETO_MODEL` | Modelo de Claude | `claude-sonnet-5-5` |
| `BETO_LEAGUE_ID` | Liga de API-Football | `262` (Liga MX) |
| `BETO_SEASON` | Forzar temporada (si el plan no da la actual) | la actual |
| `BETO_LIVE_TTL_MIN` | Minutos de caché con partidos en vivo | `5` |
| `THESPORTSDB_KEY` | Clave de TheSportsDB (respaldo gratis) | `123` (pública) |

Deportes: Liga MX, Premier League, NFL y MLB (estos tres siempre de TheSportsDB). Fuentes de Liga MX, en orden: **API-Football** (si hay clave y el plan da la temporada actual; el plan gratis no la da), **TheSportsDB** (gratis, sin registro: la jornada completa, con el pronóstico de `src/server/pronosticos`) y, si ambas fallan, **datos de ejemplo**.

`/api/partidos` devuelve el Dataset que usa el sitio. Si `source` es `demo`, el campo `notice` explica por qué (falta la clave, plan sin acceso a la temporada, cuota agotada…). La insignia del sitio dice **DATOS REALES** o **DATOS DE EJEMPLO**. Los botones de deporte filtran los partidos.

Don Big explica juegos de casino paso a paso (tarjeta "Cómo se juega", datos en `CASINO` de `src/beto/data.ts`) y termina sus respuestas con una pregunta y respuestas rápidas (en la IA, la línea `OPCIONES:`).

### Cuota de API-Football (plan gratis ≈ 100 consultas/día)

Todo pasa por una caché en Netlify Blobs: temporada 24 h, partidos 30 min (5 min si hay uno en vivo), pronósticos 6 h, goleadores 12 h. Una actualización completa cuesta ~7 consultas; si algo falla, se sirve lo último guardado y no se reintenta en 10 min.

## Secciones de la página

1. **Sitio + Don Big** — maqueta de bigbola.mx con el chat de Don Big. El primer mensaje es la nota de voz de bienvenida (`public/assets/beto-bienvenida.mp3`, `WELCOME_VOICE` en `src/beto/useVoice.ts`); mientras suena, Don Big "habla" en el encabezado.
2. **Don Big en WhatsApp** (simulación) — `src/components/WhatsAppSim.tsx`, guion y retos en `src/beto/coachWa.ts`. Don Big despierta al usuario a las 6:30, le manda una nota de voz con audio real (`public/assets/beto-coach.mp3`; duración y onda en `VOICE` de `coachWa.ts`, con campo `transcript` para su texto), le pregunta por el partido de la semana y lo reta con encuestas (datos reales, reglas de casino, bono). Si falla o se duerme, le pone lagartijas; con 5 retos sube a "Especialista Don Big". El texto libre va a la IA con `channel: "whatsapp"` (la IA puede asignar lagartijas con la línea `LAGARTIJAS: +N`).
3. **Don Big en X** (simulación) — `src/components/XFeed.tsx`, posts en `src/beto/xposts.ts`. Perfil, posts con onomatopeyas armados con los partidos reales, encuestas, likes, tendencias y botón para que la IA publique (`channel: "x"`, máx. 280 caracteres).
4. Sistema gráfico · 5. Cerebro de Don Big.

Los retos de lagartijas son por no saber datos o dormirse, nunca por no apostar, no depositar o no activar el bono. Las burlas de X son a jugadas y marcadores, nunca a personas ni aficiones.

## Pronósticos de Liga MX (reales, con aprobación)

Panel: `/panel.html`. Página pública: `/pronosticos.html`. Dos veces al día se arman los borradores de las próximas 72 horas y se califican los partidos terminados. **Nada se publica solo**: una persona aprueba con su nombre el texto exacto que ve y elige las redes.

### Encenderlo, en orden

| Paso | Variables en Netlify | Qué logra |
|---|---|---|
| 1 | `BETO_PANEL_TOKEN` (12 caracteres o más) | Abre el panel. Todo queda en modo prueba |
| 2 | `ODDS_API_KEY` (the-odds-api.com, gratis hasta 500 créditos al mes) | Pronósticos con momios reales de varias casas |
| 3 | `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Canal de Telegram (el bot debe ser administrador del canal) |
| 4 | `X_API_KEY`, `X_API_SECRET`, `X_ACCESS_TOKEN`, `X_ACCESS_SECRET` | X. App con permiso de lectura y escritura, y saldo prepagado |
| 5 | `THREADS_USER_ID`, `THREADS_TOKEN` · `FB_PAGE_ID`, `FB_PAGE_TOKEN` · `IG_USER_ID`, `IG_TOKEN` | Threads, Facebook e Instagram (cuentas profesionales y app de Meta) |
| 6 | `PRON_MODO=real` | Enciende la publicación. Cualquier otro valor es modo prueba |

WhatsApp y TikTok no tienen conexión aquí: el panel da el texto para copiar y la imagen para bajar. Los tokens de Meta caducan; al vencer, el panel muestra el error de la red y no publica.

| Ajuste | Para qué | Default |
|---|---|---|
| `PRON_VOZ` | `independiente` (no nombra marcas) o `bigbola` (exige `BETO_SEGOB_PERMIT`) | `independiente` |
| `PRON_NOMBRE` | Nombre del asesor en textos e imagen | `Don Big` |
| `PRON_MOMIOS` | `no` quita del texto el momio de mercado | se muestra |
| `BETO_X_DISCLAIMER` | Aviso legal de cada publicación | `+18. Es una opinión, no una garantía. Juega responsablemente.` |
| `BETO_SEGOB_PERMIT` | Número de permiso, obligatorio en voz Big Bola | — |
| `META_GRAPH_VERSION`, `IG_API_HOST` | Versión y servidor de la API de Meta | `v26.0`, `graph.instagram.com` |

### De dónde sale cada número

1. **Mercado**: promedio de al menos 3 casas en The Odds API, sin su margen. Es la fuente principal cuando hay clave.
2. **Modelo propio** (`modelo.ts`): goles esperados con los resultados de Liga MX desde julio de 2025, más los que trae TheSportsDB. Es el respaldo.
3. **API-Football**: su predicción se guarda para comparar, si el plan incluye la temporada.

`npm run backtest` mide el modelo con partidos que no conocía. En el Apertura 2026 (144 partidos) acertó 41.7%; elegir siempre al local acertaba 37.5% y la estimación anterior del sitio 35.6%. Es una ventaja pequeña: no la anuncies como certeza. La efectividad pública aparece como porcentaje solo a partir de 30 partidos y cuenta los fallos.

### Candados

- Cada cambio sube la revisión. Si alguien más tocó el pronóstico, aprobar falla en vez de publicar otra cosa.
- La red se aparta en el almacén antes de llamar a su API: dos clics o dos personas no publican dos veces.
- Si una red no contesta, el envío queda "sin confirmar" y no se repite hasta que alguien mire y lo diga.
- Se comprueba el partido justo antes de publicar: si empezó, cambió de hora o no aparece, no sale.
- El texto se bloquea si promete resultado, pasa del límite, trae un momio que no es el real o le falta el aviso. Si la IA escribe un número que no está en los datos, se usa la plantilla.

### Archivos

- `src/server/pronosticos/` — `calendario` (TheSportsDB), `momios` (The Odds API), `modelo`, `historia`, `pronostico`, `redaccion`, `validar`, `canales`, `almacen`, `flujo`, `evaluar`, `ajustes`.
- `netlify/functions/pronosticos.ts` (panel), `pronosticos-publicos.ts` (página e imagen), `pronosticos-diario.ts` (tarea programada).
- `public/panel.html`, `public/pronosticos.html`, `public/tarjeta.js` (imagen de 1080 × 1350).
- `npm test` corre las pruebas con la red simulada; no publica nada.

## Cómo está armado

- `src/beto/data.ts` — tipos, `Dataset`, datos de ejemplo (`DEMO`), juegos y secciones de bigbola.mx, momios simulados y frases.
- `src/beto/bigbola.ts` — conocimiento de bigbola.mx (bono de bienvenida, promos, pagos, deportes, casino, juego responsable). Revisado oct 2026: actualízalo cuando cambien las promos.
- `src/server/apiFootball.ts` — conector de API-Football: partidos de Liga MX, pronóstico, forma, comparativa y goleadores, con caché.
- `netlify/functions/partidos.ts` — `GET /api/partidos`.
- `src/beto/cards.ts` — tarjetas del chat (partido, pronóstico, juegos, pausa, jugadores, estadísticas, secciones). Las usan el cliente y el servidor.
- `src/beto/scripted.ts` — respuestas armadas (botones rápidos, "La opinión de Don Big" y respaldo si la IA falla).
- `src/beto/useBeto.ts` — motor del chat: poses, reacciones por modo, silbatazo, regaños por inactividad (25 s / 30 s, hasta 3), gestos cada 6 s minimizado y cada 10 s abierto.
- `src/beto/poses.ts` — imagen de cada gesto (hoy todos usan la misma del oso), avatares y animaciones.
- `src/components/` — `BetoFigure` (personaje animado), `BetoChat` (chat y lanzador), `MessageCard`.
- `src/beto/api.ts` — cliente de `/api/beto` con canal (`web`, `whatsapp`, `x`).
- `src/beto/useVoice.ts` + `src/components/VoiceNote.tsx` — reproductor de notas de voz (un audio a la vez en la página, onda, salto al tocar, velocidad 1×/1.5×/2×). Para agregar la transcripción de un audio, llena su campo `transcript`.
- `netlify/functions/beto.ts` — `POST /api/beto` (acepta `channel` para ajustar el estilo): Claude con herramientas (`buscar_partidos`, `pronostico_partido`, `juegos_casino`, `info_sitio`, `jugadores_clave`, `estadisticas_partido`, `sugerir_pausa`). Devuelve `{ text, mode, card }`. Usa respaldo automático del servidor ante rechazos (`fallbacks: "default"`).

## Pendiente antes de producción

- Partidos y pronósticos de Liga MX ya son reales. En el chat, los momios siguen simulados a partir del pronóstico; bono, promos, pagos y juegos vienen de bigbola.mx pero escritos a mano (no se sincronizan solos). Para producción, usar el proveedor con licencia de Big Bola.
- `/api/beto` ya limita a 20 mensajes por minuto por conexión. Falta verificar mayoría de edad / sesión.
- `project/` conserva el paquete original de Claude Design como referencia.
