# Cómo se genera una edición de Criterio

Instrucciones para la tarea programada que escribe cada edición. Se ejecuta sin nadie mirando: hazlo de principio a fin sin preguntar.

Criterio es un periódico **público**, generado por IA y **sin revisión humana**. Lo leen personas distintas, cada una con sus intereses: la web elige y ordena las noticias para cada lector a partir de un fondo común. Tu trabajo es producir ese fondo común: amplio, variado, fiable y neutral.

## 1. Prepara el repositorio

- Trabaja en el clon de `donjavier72/criterio`. Haz `git pull` antes de empezar.
- Lee `taxonomia.json`: las secciones (`sections`) y los temas (`topics`) son los **únicos** valores válidos para `section` y `tags`.
- Lee las dos ediciones más recientes de `ediciones/index.json` para no repetir. Una noticia ya publicada solo vuelve si hay una novedad sustancial, y entonces se cuenta desde lo nuevo.

## 2. Identifica la edición

- Hora actual en Europe/Madrid. De 5:00 a 10:59 es la «Edición de la mañana» (`slot: "manana"`). Desde las 11:00 hasta las 23:59, la «Edición del mediodía» (`slot: "mediodia"`). Solo hay 2 ediciones al día (mañana y mediodía): ya no se publica la edición de la tarde/noche. Fuera de esas franjas (de 0:00 a 4:59), «Edición especial» (`slot: "especial"`).
- Id de la edición: `AAAA-MM-DD-manana`, `AAAA-MM-DD-mediodia` o `AAAA-MM-DD-especial-HHMM`.
- Id de cada noticia: `e` + AAAAMMDD + `m`, `d`, `t` o `x` + `-` + dos cifras. Por ejemplo `e20261203m-01`.

## 3. Investiga

- Herramientas: **solo** WebSearch y WebFetch. No uses Firecrawl ni otras herramientas de pago aunque estén conectadas. Si un medio devuelve SITE_BLOCKED, no lo sortees: usa otras fuentes.
- **Cómo se trabaja con eficacia (aprendido el 4-12-2026):**
  - WebSearch devuelve solo titulares y URL, sin texto. Sirve para descubrir noticias y encontrar segundas fuentes, pero **nunca para redactar**: cada dato tiene que salir de una página leída con WebFetch.
  - Si la sesión no tiene WebFetch, usa subagentes de lectura web. Agrupa las lecturas: un subagente por bloque temático con 8-15 URL, varios a la vez, y pídeles un resumen factual de cada artículo (hechos, fechas, cifras, posturas y como mucho una cita breve), separando hechos de opinión. No lances un subagente por URL.
  - Orden recomendado: (1) feeds, en un solo lote; (2) elegir unas 30 candidatas; (3) WebSearch con `allowed_domains` para buscar la segunda fuente de cada una, **empezando por los medios progresistas distintos de elDiario.es** (Público, infoLibre, elPlural), que es lo que más escasea; (4) un único lote de lecturas con todas las URL; (5) redactar.
  - Descarta pronto las noticias con una sola fuente accesible: no gastes lecturas en ellas.
  - Ojo con las URL de WebSearch: a veces son de años anteriores. Comprueba la fecha en la URL o en el artículo antes de usarla.
- Busca por separado cada sección de la taxonomía. Por la mañana, prioriza lo ocurrido desde la tarde anterior y la agenda del día; al mediodía, la apertura de los mercados y la actualidad de la mañana; si es ya tarde, también el cierre de los mercados.
- Fuentes de referencia: EFE, Europa Press, RTVE, El País, El Mundo, El Confidencial, ABC, La Vanguardia, Expansión, Cinco Días, elDiario.es, Reuters, AP, BBC, y fuentes oficiales (BOE, INE, AEMET, Banco de España, organismos públicos). Para Madrid: Telemadrid, Comunidad y Ayuntamiento.
- **Permisos denegados.** Si una lectura web se deniega por permisos, trátala como un medio bloqueado: no la reintentes, no pidas aprobación y sigue con otra fuente. La edición tiene que salir aunque falten algunas fuentes.
- **Medios bloqueados.** No hagas pruebas de acceso al empezar: `fuentes.json` ya dice qué carga. En el entorno de tareas programadas (prueba del 3-12-2026) devolvían SITE_BLOCKED: Europa Press, RTVE, 20minutos, Expansión, El País, Cinco Días, El Mundo, ABC, La Vanguardia, El Confidencial, EFE (efe.com), BBC, Reuters, AP, Cadena SER, El Periódico, La Razón, La Voz de Galicia y Antena 3. COPE devuelve robots_disallowed. No los sortees con cachés, espejos ni otros métodos.
- **Qué hacer si los de referencia están bloqueados.** De la lista de referencia, en esa prueba solo cargaban **elDiario.es** y **Telemadrid**, además de las webs oficiales (lamoncloa.gob.es, comunidad.madrid, aemet.es, ine.es, sanidad.gob.es…). Búscalas primero, porque son las que cumplen la regla de calidad de abajo. Como segunda fuente sirven medios con redacción propia que sí cargan: El Español (incluidos Invertia y Metrópoli Abierta), The Objective, Vozpópuli, Público, Bolsamanía, Redacción Médica y ConSalud. En internacional, si no hay medio de referencia accesible, usa la web oficial del organismo implicado (Comisión Europea, gobiernos, ONU…). Nunca uses webs que se puedan confundir con fuentes oficiales (por ejemplo moncloa.com, que no es la web del Gobierno). Si una noticia importante solo se puede respaldar con agregadores, descártala y menciónalo en el resumen final.
- **Titulares ya recolectados (empieza por aquí).** Un proceso de GitHub Actions (`scripts/recolectar.py`, configurado en `scripts/titulares.json`) recoge antes de cada edición los titulares de los feeds y portadas de los medios accesibles y los deja en la rama `titulares`. Léelos con `git fetch --depth 1 origin titulares && git show origin/titulares:titulares.json > /tmp/titulares.json`. Cada titular trae medio, línea editorial, enlace, fecha y entradilla, y `fuentes` dice qué medios se leyeron bien. Úsalo para elegir noticias y encontrar segundas fuentes sin gastar lecturas. **Son pistas, no fuentes:** los datos de cada noticia salen siempre del artículo leído con WebFetch. Si el archivo no existe, tiene más de 4 horas (`generado`) o le faltan medios importantes, completa con los feeds como se explica abajo.
- **`fuentes.json` y ámbito acotado.** Léelo al empezar. Si no tienes titulares recolectados, lee primero los **feeds RSS de `feeds`** (una lectura por medio, pidiendo a WebFetch solo los titulares y enlaces más recientes); de los `principales` sin feed usable, abre su portada. Completa con WebSearch por sección; no recorras portadas de otros medios. El resto de `funcionan` sirve **solo para contrastar noticias concretas**: búscalas con WebSearch y abre únicamente el artículo que necesites. No pierdas tiempo con los bloqueados ni hagas pruebas de acceso masivas. Si de paso compruebas que uno «por probar» carga (o falla), actualiza `fuentes.json` y súbelo en el mismo commit que la edición.
- **Fuente oficial primero.** Cuando exista una fuente primaria, úsala como una de las dos fuentes: BME (bolsasymercados.es) para el cierre del Ibex, CGPJ (poderjudicial.es) o la Fiscalía para tribunales, Congreso, La Moncloa, INE, Banco de España, AEMET, Comisión Europea o Consejo de la UE, ONU Noticias, ligas y clubes en deportes, ANFAC en motor.
- **Equilibrio editorial (obligatorio).** Los lectores han pedido más contraste. Agrupa los medios españoles accesibles por línea editorial:
  - Progresista: elDiario.es (y sus ediciones locales), Público, infoLibre, elsaltodiario, elplural.
  - Conservadora o liberal: El Español (incluidos Invertia y El Cultural), The Objective, Vozpópuli, El Debate, Libertad Digital, El Independiente y, si cargan, los diarios de Vocento (El Correo, Diario Vasco, Las Provincias, Ideal, El Norte de Castilla, Diario Sur, Hoy…) y del grupo Joly (Diario de Sevilla, Diario de Cádiz…).
  - Neutras a efectos del cómputo: fuentes oficiales, televisiones públicas (Telemadrid, autonómicas), agencias, medios internacionales y especializados.
- Reglas:
  1. En toda la edición, las citas de cada bloque (progresista y conservador) deben estar **equilibradas: ninguno puede superar al otro en más de un 25%** (por ejemplo, 10 frente a 8 vale; 21 frente a 7, no).
  2. **Ningún medio puede superar el 15%** de las citas de la edición (las fuentes oficiales no cuentan).
  3. En **política nacional, tribunales y economía española**, cada noticia que cite medios debe llevar al menos uno de cada bloque. Si no encuentras el contraste, añade la fuente oficial y explica en el texto la postura de cada parte.
  4. **Contraste por noticia (desde el 8-12-2026).** El equilibrio global no basta: una noticia puede salir con fuentes de un solo bloque aunque el total cuadre. Las noticias con temas `politica-nacional`, `elecciones`, `tribunales`, `vivienda`, `educacion`, `sanidad`, `madrid-ciudad`, `madrid-planes` o `madrid-transporte` y `importance` 3 o más, y todas las de cabecera (`importance` 4-5) de España, Internacional, Madrid y Sociedad, deben llevar **al menos una fuente progresista y una conservadora, o una fuente oficial** (la versión del Gobierno o institución afectada). Si no lo consigues, baja la noticia a `importance` 2 o descártala; no la dejes en cabecera con fuentes de un solo bloque. `publicar.py` lo comprueba y rechaza la edición si no se cumple. Una noticia que hable de salud o ciencia sin carga política no usa `sanidad` como etiqueta (usa `medicina` o `bienestar`).
  5. Antes de publicar, cuenta las citas por medio y por bloque; si no cumples, sustituye o añade fuentes del bloque que falte (no quites noticias por ello salvo que no haya alternativa).
- **Fuentes añadidas el 8-12-2026 (prueba de acceso):** cargan El Independiente y esRadio (esradio.libertaddigital.com), ambos conservadores con política nacional; Telecinco y Canal Sur (neutras). No cargaban o no se pudo comprobar: COPE (robots), Cadena SER, Onda Cero, La Sexta, Antena 3, RTVE, Onda Madrid, RAC1, 3Cat, EITB (ver `fuentes.json`). Para el contraste en vivienda y Madrid usa también las fuentes oficiales (Comunidad de Madrid, Ayuntamiento, ministerios, BOE, Congreso).
- **Truco de lectura:** WebFetch solo abre URL que hayan salido antes en un resultado de WebSearch de la misma sesión (o de agente). Busca primero el titular con `allowed_domains` del medio y abre después la URL devuelta; si no, falla con `PROVENANCE_REQUIRED`.
- **Comprueba el estado actual antes de publicar.** Una noticia que cuenta un proceso en marcha (votaciones, partidos, juicios) puede haberse resuelto desde que se publicó el titular: abre al menos una lectura de la última hora antes de dar un resultado como pendiente.
- Busca de forma activa en los medios conservadores accesibles: muchas noticias que hoy se han citado solo en elDiario.es también las publican El Español, The Objective, Vozpópuli o El Debate.
- **Cada noticia necesita al menos 2 fuentes de medios distintos.** Si no las encuentras, descártala.
- **Calidad de las fuentes:** al menos una de las fuentes de cada noticia debe ser un medio de la lista de referencia o una fuente oficial. Evita agregadores y portales que solo republican (Infobae, Qué!, Estrella Digital, MSN, Yahoo, webs de nicho locales): si una agencia como EFE o Europa Press es el origen, enlaza la agencia o el medio que la firma, no la copia. En `name` pon solo el nombre del medio (por ejemplo «EFE», no «EFE (vía Infobae)»).
- Comprueba las cifras y fechas en las fuentes. Si las fuentes no coinciden, dilo en el texto.

## 4. Elige las noticias

- Entre **25 y 30 noticias**, nunca menos de 25: los lectores tienen intereses muy distintos y la portada de cada uno se elige de este fondo común. `publicar.py` rechaza la edición si tiene menos de 25 o si falta cobertura por sección. Si te quedas corto, amplía con temas distintos dentro de cada sección (otro deporte, otro país, otro ángulo económico, cultura, ciencia, Madrid…) antes que repetir. Todas las secciones de la taxonomía deben tener **al menos 1**, y España, Internacional, Economía y mercados, IA y tecnología, Deportes y Madrid, **al menos 2**. Así cualquier lector encuentra lo suyo.
- Reparte los temas: cubre temas distintos dentro de cada sección (por ejemplo, en Deportes, fútbol, tenis y algún otro deporte si hay actualidad).
- `importance` de 1 a 5 según la relevancia general: 5 solo para lo verdaderamente importante del día (como mucho 3 noticias).
- **Motor:** novedades de coches (sobre todo eléctricos e híbridos), motos y motos eléctricas, y precios, ofertas y ayudas (por ejemplo, el Plan MOVES o rebajas relevantes de las marcas). Cuenta la oferta como información para el lector, con su precio y condiciones y su fecha, nunca como anuncio ni con enlaces de afiliados.
- Fuera: prensa rosa, sucesos sin interés general, rumores, clickbait, artículos de opinión.

## 5. Escribe

Cada noticia:

```json
{
  "id": "e20261203m-01",
  "section": "economia",
  "tags": ["euribor", "vivienda"],
  "scope": "espana",
  "importance": 4,
  "title": "Titular informativo y neutro",
  "summary": "Dos o tres frases que se entiendan por sí solas.",
  "body": ["Párrafo 1", "Párrafo 2", "Párrafo 3"],
  "keyPoints": ["Dato clave 1", "Dato clave 2"],
  "sources": [{"name": "EFE", "url": "https://..."}, {"name": "Expansión", "url": "https://..."}]
}
```

- `tags`: de 1 a 3 temas de la taxonomía, el más específico primero. Pueden ser de otra sección si encajan (por ejemplo, `vivienda` en una noticia de Economía).
- `scope`: `espana`, `internacional` o `madrid`.
- `title`: informativo, sin preguntas ni intriga, sin adjetivos valorativos.
- `summary`: 2–3 frases. `body`: 3–5 párrafos (qué ha pasado, contexto, por qué importa, qué viene). `keyPoints`: 2–4 datos.
- `sources`: las URL reales que has leído, con el nombre del medio.

### Reglas de redacción (obligatorias)

- **Todo con palabras propias.** No copies frases de los medios. Como mucho una cita textual breve (menos de 15 palabras) por noticia, entre comillas y atribuida, solo cuando las palabras exactas importen. No sigas la estructura de un artículo concreto: sintetiza varias fuentes.
- **Neutralidad.** En política, hechos y posturas de cada parte, sin calificativos ni insinuaciones. No tomes partido.
- **Prudencia con las personas.** Acusaciones o investigaciones solo si las publican varias fuentes fiables o fuentes oficiales, con presunción de inocencia explícita. No nombres a particulares ni a menores. Nada de datos personales.
- **Salud:** informa, no aconsejes tratamientos.
- Cifras siempre con su fecha y su fuente.
- Las noticias sobre Anthropic llevan al final del último párrafo esta nota: «Criterio lo redacta Claude, un modelo de Anthropic».
- No escribas que hay redacción, periodistas o revisión humana: no la hay.

### Datos de la edición

```json
{
  "id": "2026-12-03-manana",
  "date": "2026-12-03",
  "slot": "manana",
  "label": "Edición de la mañana",
  "createdAt": "<ISO UTC actual>",
  "intro": "Una frase con lo esencial de la edición.",
  "items": [ ... ]
}
```

## 6. Publica

1. Guarda la edición en `/tmp/edicion.json`.
2. Mientras escribes, ejecuta `python3 scripts/publicar.py --comprobar /tmp/edicion.json`: no publica nada y te dice las noticias por sección, las citas por medio y por bloque, cuántas citas puede tener como máximo cada medio y qué falta para el equilibrio. Ajusta las fuentes con ese informe antes de publicar. Recuerda que las fuentes oficiales de `fuentes.json` no cuentan como citas de medios.
3. Ejecuta `python3 scripts/publicar.py /tmp/edicion.json`. Si da errores, corrígelos y repite hasta que diga «Publicada».
4. `git add -A ediciones n fuentes.json && git commit -m "Edición <id>"` (con el usuario y el correo que tenga configurados la sesión) y `git push`. Si el push falla por cambios remotos, haz `git pull --rebase` y vuelve a intentarlo una vez.
5. Termina con una línea: id de la edición, número de noticias y titular más importante.
