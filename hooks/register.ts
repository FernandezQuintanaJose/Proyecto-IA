import type { Register } from 'claude-code'

type Tier = 'haiku' | 'sonnet' | 'opus'

// Aviso de /compact por tamaño, no por turnos. El tamaño es aproximado: Dragon ve
// tus mensajes y lo que entra y sale de las herramientas, no las respuestas del modelo.
const BASE_TOKENS = 15_000
const CHARS_PER_TOKEN = 3
const COMPACT_AT = 80_000
const COMPACT_STEP = 40_000
// La caché de la conversación es de cada modelo: cambiar de modelo a mitad de una
// conversación larga obliga a volver a procesarla entera. Solo se cambia solo al
// inicio (pocos turnos) o justo después de /compact, cuando la conversación pesa poco.
const SWITCH_FREE_TURNS = 2
const PLAN_MARK = '[dragon:plan]'
const TIER_OF_WORD: Record<string, Tier> = { ligero: 'haiku', normal: 'sonnet', pesado: 'opus' }
const WORD_OF_TIER: Record<Tier, string> = { haiku: 'ligero', sonnet: 'normal', opus: 'pesado' }

const GENERA = /(^|[^\p{L}])(genera|génera|generar|generarlo|generalo|genéralo|vuélvemelo a pasar|vuelvemelo a pasar)([^\p{L}]|$)/iu
const OPUS = /planea|planeaci|arquitectura|seguridad|evalu|decisi[oó]n|regla nueva|reglas nuevas|viabilidad|auditor/i
const CODE = /genera|código|codigo|funci[oó]n|bug|script|archivo|implementa|refactor|corrige|arregla|error/i
// Un "sí" o "dale" suele aprobar un trabajo grande: no baja de modelo, se queda como está.
const APPROVAL = /^(s[ií]|no|ok|okay|vale|listo|gracias|dale|perfecto|adelante|hazlo|sigue|de acuerdo|contin[uú]a)\b/i
const SHORT = /^(y\?|cu[aá]l|qu[eé]|c[oó]mo|d[oó]nde|cu[aá]nto|por qu[eé])\b/i
const NEW_PROJECT = /(quiero|necesito|quisiera|voy a|vamos a)\s+(hacer|crear|construir|armar|desarrollar|montar|programar)/i
const PENDING = /qu[eé] me falta|por decidir|sin decidir|omisiones|qu[eé] (no he|falta) decid/i
const AUTHORIZE = /(^|[^\p{L}])autorizo([^\p{L}]|$)/iu
const DANGER = /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r|git\s+push\b.*(--force|-f\b)|git\s+reset\s+--hard|(curl|wget)\b[^|]*\|\s*(sudo\s+)?(sh|bash)|\bmkfs\b|\bdd\s+if=|chmod\s+-R\s+777|:\(\)\s*\{/i
// Candado también en la terminal: borrar pide "autorizo"; escribir o mover pide "genera".
const SHELL_DELETE = /\b(rm|rmdir|unlink|shred)\b|\bfind\b.*\s-delete\b|\bgit\s+clean\b/i
const SHELL_WRITE = /\b(mv|cp|touch|mkdir|tee|truncate|dd)\b|\b(sed|perl)\b[^|;&]*\s-[a-z]*i|\bgit\s+(mv|checkout|restore|reset|stash|apply|am|commit|merge|rebase|pull|push)\b|(^|[^0-9&>=-])>{1,2}\s*(?!&|\/dev\/null)/i
const SENSITIVE_FILE = /(^|\/)(\.env(\..*)?|id_rsa|id_ed25519|credentials|\.netrc|\.npmrc)$|\.(pem|key|p12|pfx)$/i
const SECRET = /AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-ant-[A-Za-z0-9_-]{20,}|sk-[A-Za-z0-9]{32,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|xox[abprs]-[A-Za-z0-9-]{10,}/
const DB_CLI = /\b(psql|mysql|mariadb|sqlite3|mongosh|redis-cli|sqlcmd)\b/i
const DB_WRITE = /\b(insert|update|delete|drop|alter|truncate|create|replace|grant|revoke)\b|\b(flushall|flushdb)\b/i
const STRUCTURE = /\b(estructur|orden|organiz|acomod)\w*(\s+\S+){0,3}?\s+(proyecto|carpetas|archivos|base de datos)|convenci[oó]n de nombres|normaliz\w*(\s+\S+){0,2}?\s+base/i
const TOOL_ASK = /qu[eé] (herramienta|plugin)|con qu[eé] (lo )?hago|existe (algo|alguna herramienta)/i
const FAIL = /no funciona|sigue (igual|fallando)|otra vez|sigue el error|falla|no sirve/i
// Cada captura se vuelve a enviar en todos los mensajes que siguen: revisar un diseño
// con 14 capturas encarece el resto de la conversación. Tope por pedido del usuario.
const MAX_CAPTURES = 2
const CAPTURE_TOOL = /screenshot/i
const IMAGE_FILE = /\.(png|jpe?g|webp|gif|bmp)$/i
const MORE_CAPTURES = /(m[aá]s|toma|tomar|saca|sacar|todas las)\s+capturas?([^\p{L}]|$)/iu

const RULES = [
  'Reglas fijas de Dragon (no repetirlas al usuario):',
  '- Responde en español, corto y directo.',
  '- No inventes. Si no sabes o no verificaste algo, dilo; verifica con búsqueda o con el código antes de afirmar.',
  '- Reutiliza lo que ya existe (plugins, skills, archivos, herramientas instaladas) antes de crear algo nuevo.',
  '- Al recomendar plugins o herramientas, recomienda solo opciones seguras: oficiales o de socios verificados, de alcance contenido, sin permisos amplios ni cuentas externas innecesarias. Dilo si piden permisos amplios.',
  '- Escribe o edita código solo si el último mensaje del usuario dice "genera" (o "vuélvemelo a pasar"). Si no, responde o pregunta.',
  '- Para planear con todo lo necesario, el usuario usa /planear.',
  '- Si el proyecto tiene .dragon/convencion.md, léelo antes de crear o nombrar carpetas, archivos, tablas o variables y síguelo. Nunca mezcles inglés y español en los nombres.',
  `- Al revisar un diseño, una página o un PDF: primero lee el CSS, el HTML o el texto (browser_snapshot del navegador, pdftotext para el PDF). Usa como máximo ${MAX_CAPTURES} capturas pequeñas (solo la pantalla visible o el elemento, nunca la página completa). Toma otra solo si algo no cuadra, y di en una línea qué vas a revisar con ella.`,
].join('\n')

const SAVING =
  'Ahorro de tokens activo: respuestas breves, sin recapitular lo ya dicho, sin repetir el código que no cambió.'

const INSTALLED = [
  'Data (SQL, análisis, dashboards)',
  'DB Schema Spy (esquema y diagramas ER)',
  'OWASP Security Audit (auditoría OWASP Top 10)',
  'Security Guidance (avisos de seguridad al editar)',
  'playwright (pruebas en navegador)',
  'context7 (documentación actual de librerías)',
  'github (repos, issues, PR)',
  'code-review y pr-review-toolkit (revisión)',
  'code-simplifier (simplificar)',
  'commit-commands (commits)',
  'frontend-design (interfaces)',
  'Headroom (archivos grandes)',
  'skill-creator (crear skills)',
].join('; ')

const CHECKLIST =
  'seguridad, ciclo de vida, dispositivos y plataformas, arquitectura, estados, redes, persistencia, concurrencia, APIs, patrones, memoria, UX/UI, pruebas, QA, rendimiento, publicación, multiplataforma, manejo de errores, costos y permisos'

const planBody = (goal: string): string[] => [
    'Haz una planeación completa. NO escribas código ni archivos: solo planea.',
    goal.trim() === ''
      ? 'Antes de nada, pregunta lo mínimo: qué quiere lograr el usuario y de qué tipo es el proyecto (web, IA, app, script). Espera su respuesta.'
      : `Objetivo del usuario: ${goal.trim()}`,
    `1. Revisa esta lista: ${CHECKLIST}.`,
    '2. Di si es posible: "viable", "viable con condiciones" o "no recomendable". Verifica límites y requisitos reales con búsqueda web y cita la fuente; si no pudiste verificar algo, dilo. Es un juicio con la información disponible, no una garantía; en temas legales o de cumplimiento, recomienda confirmar con un especialista.',
    '2b. Si existen tarjetas en normas/*.md, aplícalas y cita cuál usaste.',
    '2c. Si el servidor MCP de context7 está conectado, úsalo para verificar versiones y APIs de librerías; si el de github está conectado, úsalo para leer el repositorio. Si alguno no está conectado, dilo en una línea y sigue sin él: no inventes versiones ni APIs.',
    `3. Aprovecha lo ya instalado, sin rehacer nada: ${INSTALLED}. Indica en qué paso usarías cada uno. Si falta algo, di cuál y por qué es seguro.`,
    '4. Entrega la ficha: objetivo, tipo, dispositivos y plataformas, permisos, costos, riesgos, pasos, y al final "Por decidir" con lo que el usuario aún no decidió.',
    '4b. Si el proyecto tiene base de datos, usa DB Schema Spy para ver el esquema y recuerda que Dragon la deja en solo lectura (/basedatos para escribir). Antes de publicar, sugiere OWASP Security Audit.',
    '5. Ofrece guardar la ficha en fichas/<proyecto>/ficha.md cuando el usuario diga "genera".',
  ]

const planPrompt = (goal: string): string => [PLAN_MARK, ...planBody(goal)].join('\n')

const omisionesBody = [
  'NO escribas código ni archivos. Lee las fichas en fichas/*/ficha.md (si existen) y lista, por proyecto, lo que sigue en "Por decidir", sin repetir lo ya decidido.',
  'Si no hay fichas, dilo y sugiere usar /planear.',
]
const omisionesPrompt = [PLAN_MARK, ...omisionesBody].join('\n')

const vigilarPrompt = (target: string): string =>
  [
    PLAN_MARK,
    'NO escribas código ni archivos. Vigila las plataformas del proyecto.',
    target.trim() === ''
      ? 'Lee fichas/*/matriz-compatibilidad.md o fichas/*/ficha.md (si existen) para saber qué plataformas usa el usuario; si no hay, pregúntale cuáles.'
      : `Plataformas a vigilar: ${target.trim()}`,
    'Busca en la web los requisitos, límites, políticas y fechas límite vigentes de cada una (versión mínima de SDK, reglas de la tienda, cambios de API, cuotas, precios). Cita la fuente y la fecha de cada dato; si no pudiste verificar algo, dilo.',
    'Entrega una tabla: plataforma, qué cambió o vence, desde cuándo, qué debe hacer el usuario, urgencia. Compárala con la matriz de la ficha si existe.',
  ].join('\n')

const herramientaPrompt = (need: string): string =>
  [
    PLAN_MARK,
    'NO escribas código ni archivos. Elige la herramienta correcta.',
    need.trim() === '' ? 'Pregunta qué necesita hacer el usuario.' : `Necesidad: ${need.trim()}`,
    `1. Primero busca entre lo ya instalado y úsalo, sin rehacer nada: ${INSTALLED}; también las skills y herramientas que ya tienes en esta sesión. Si context7 o github están conectados, úsalos; si no, dilo en una línea.`,
    '2. Solo si nada sirve, busca en el catálogo de plugins y recomienda como máximo 2, y solo seguros: oficiales o de socios verificados, de alcance contenido, sin permisos amplios ni cuentas externas. Di qué permisos piden y por qué sirven.',
    '3. Responde: herramienta elegida, por qué, y cómo usarla en una línea.',
  ].join('\n')

const limpiarPrompt = [
  PLAN_MARK,
  'NO borres nada ahora. Haz un informe de limpieza, solo lectura:',
  '- Archivos temporales, duplicados o sin uso en el proyecto; ramas locales ya borradas en el remoto; fichas sin actualizar.',
  '- Plugins o herramientas instaladas que el proyecto no usa (solo menciónalos; el usuario decide).',
  '- Si la conversación va larga, sugiere /compact.',
  'Lista cada elemento con su ruta exacta. Para borrar, el usuario debe decir "genera"; entonces confirma la lista exacta antes de borrar y nunca borres nada fuera de ella.',
].join('\n')

// /estructura: la convención de cada proyecto vive en el propio proyecto, así sigue
// valiendo en cada sesión nueva y para quien más trabaje en él.
const CONVENTION_FILE = '.dragon/convencion.md'

const NAMING = [
  'Convención de nombres (un solo idioma en todo el código, la base de datos y las carpetas; los textos que ve el usuario final pueden ir en otro):',
  '- Carpetas y archivos: kebab-case (user-profile/, order-service.ts). Excepción: lo que el framework exija (componentes React en PascalCase.tsx, clases Java/C#).',
  '- Variables y funciones: camelCase. Clases, tipos e interfaces: PascalCase. Constantes: UPPER_SNAKE_CASE. Booleanos: is/has (es/tiene).',
  '- Base de datos: tablas en snake_case y plural (order_items / detalles_pedido); columnas en snake_case singular; llave primaria id; llave foránea <tabla_en_singular>_id; fechas created_at y updated_at (creado_en y actualizado_en); índices idx_<tabla>_<columna>; foráneas fk_<tabla>_<referencia>; tablas puente <tabla_a>_<tabla_b>.',
  '- Rutas de API: kebab-case y plural (/api/order-items). Variables de entorno: UPPER_SNAKE_CASE.',
].join('\n')

const AREAS = [
  'Estructura base por área (usa solo las áreas que el proyecto necesita; nombres en el idioma elegido):',
  '- dashboard/ (panel/): interfaz; dentro, por sección: pages/, components/, hooks/, services/, styles/.',
  '- backend/ (servidor/): API; dentro, por módulo o sección: modules/<modulo>/ con su controller, service, repository, routes y tests; más config/ y middlewares/.',
  '- database/ (base-datos/): schema/, migrations/, seeds/ y un diagrama o README del modelo.',
  '- shared/ (compartido/) para tipos y utilidades comunes; docs/; tests/ (pruebas/) para pruebas de punta a punta.',
  'Si el proyecto ya usa la estructura de su framework (Next.js, Laravel, Django, Flutter...), respétala y ordena por sección dentro de ella; no la rompas para copiar esta.',
].join('\n')

const NORMALIZATION = [
  'Base de datos normalizada (mínimo tercera forma normal):',
  '- Una tabla por entidad; nada de listas ni valores repetidos en una columna (1FN).',
  '- Cada columna depende de toda la llave y solo de la llave (2FN y 3FN); lo que se repite (estatus, categorías, tipos) va en una tabla catálogo con su foránea.',
  '- Llaves foráneas con restricción, únicos donde aplique, NOT NULL por defecto, dinero en DECIMAL, fechas con zona horaria.',
  '- No guardes datos calculados salvo que lo justifiques (rendimiento) y lo digas.',
  '- Entrega el esquema como SQL de creación o como el archivo de su ORM, más un diagrama ER en Mermaid.',
].join('\n')

const estructuraBody = (focus: string): string[] => [
  'Ordena la estructura del proyecto. En este paso NO escribas, muevas ni borres nada: solo revisa y propone.',
  focus.trim() === ''
    ? 'Alcance: todo el proyecto de la carpeta actual.'
    : `Alcance o tarea: ${focus.trim()}. Enfócate en eso y en lo que toque.`,
  `1. Idioma de los nombres. Si existe ${CONVENTION_FILE}, úsalo y no preguntes. Si no existe, revisa los nombres de carpetas, archivos, tablas y variables: si al menos 8 de cada 10 están en un idioma, propón ese. Si están mezclados o no hay nada todavía, pregunta una sola vez "¿Nombres en inglés o en español?" y recomienda inglés (librerías, frameworks y errores ya están en inglés). Espera la respuesta antes del paso 4.`,
  '2. Revisa el proyecto: lenguaje, framework, carpetas actuales, base de datos (esquemas, migraciones, ORM) y nombres que mezclan idiomas o rompen la convención. Usa lo que ya está conectado sin preguntar: DB Schema Spy para el esquema real, context7 para la estructura recomendada del framework y su versión, github para leer el repositorio, Data para el SQL, frontend-design para el dashboard. Si alguno no está conectado, dilo en una línea y sigue sin él; no inventes.',
  AREAS,
  NAMING,
  NORMALIZATION,
  '3. Entrega, corto:',
  '- Árbol propuesto con cada carpeta o archivo marcado [existe], [nuevo] o [mover: ruta actual → ruta nueva].',
  '- Convención elegida (idioma y reglas) en 5 líneas como máximo.',
  '- Si hay base de datos: tablas, llaves y lo que no está normalizado, con el cambio propuesto.',
  '- Lista de nombres a renombrar (actual → nuevo), si hay.',
  `4. Cuando el usuario diga "genera": crea solo lo que falta (carpetas, un README corto por área, el esquema nuevo) y guarda la convención en ${CONVENTION_FILE}. Nunca sobrescribas un archivo que ya existe: si hay que cambiarlo, muestra el cambio y espera.`,
  '5. Mover o renombrar archivos existentes va aparte: muestra la lista exacta, espera un "genera" para esa lista, usa git mv si hay git y actualiza los imports. Nunca borres nada: si algo parece sobrar, solo menciónalo; borrar es decisión del usuario y Dragon le pide "autorizo".',
]

const estructuraPrompt = (focus: string): string => [PLAN_MARK, ...estructuraBody(focus)].join('\n')

const MENU = [
  'Dragon trabaja solo; estos comandos sirven para forzar algo a mano.',
  '/planear [objetivo]  empiezas algo nuevo: ¿se puede? ¿qué falta? (sale solo si dices "quiero hacer...")',
  '/omisiones  no recuerdas qué falta decidir (sale solo si preguntas "qué me falta")',
  '/modelo ligero|normal|pesado|auto|manual  quieres fijar el modelo o apagar el cambio automático',
  '/ahorro  quieres respuestas más largas, o volver a las cortas',
  '/candado  necesitas que escriba sin decir "genera"',
  '/basedatos  necesitas escribir en la base (por defecto solo lee)',
  '/vigilar [plataformas]  quieres saber si cambió algo en las tiendas o plataformas que usas',
  '/herramienta [necesidad]  no sabes qué plugin o herramienta usar (sale solo si preguntas "qué herramienta")',
  '/limpiar  quieres ver qué sobra en el proyecto (solo informa; borrar requiere "genera")',
  '/estructura [área o tarea]  quieres ordenar carpetas, nombres y base de datos (sale solo si dices "ordena mi proyecto")',
  '/estado  quieres ver modelo, turnos y ajustes',
  'Palabras: "genera" permite escribir (también desde la terminal); "autorizo" permite borrar o un comando peligroso.',
].join('\n')

const tierOf = (model: string): Tier | null => {
  const m = model.toLowerCase()
  if (m.includes('haiku')) return 'haiku'
  if (m.includes('opus')) return 'opus'
  if (m.includes('sonnet')) return 'sonnet'
  return null
}

const suggest = (text: string, failures: number): { tier: Tier; why: string } | null => {
  const t = text.trim()
  if (OPUS.test(t)) return { tier: 'opus', why: 'planeación o decisión grande' }
  if (failures >= 2) return { tier: 'opus', why: 'falló dos veces seguidas' }
  if (APPROVAL.test(t) && t.length <= 40) return null
  if (!CODE.test(t) && (SHORT.test(t) || t.length <= 40)) return { tier: 'haiku', why: 'pregunta o confirmación corta' }
  return { tier: 'sonnet', why: 'trabajo normal' }
}

export const register: Register = on => {
  let isAuthorized = false
  let failures = 0
  let lastSuggestion: Tier | null = null
  let lastToast: Tier | null = null
  let isDangerOk = false
  let isFreshAfterCompact = false
  let seenChars = 0
  let nextCompactAt = COMPACT_AT
  let captures = 0
  let isMoreCapturesOk = false
  const approxTokens = (): number => BASE_TOKENS + Math.round(seenChars / CHARS_PER_TOKEN)
  const measure = (value: unknown): number => {
    try {
      return typeof value === 'string' ? value.length : (JSON.stringify(value) ?? '').length
    } catch {
      return 0
    }
  }

  on('session.start', async ($, e, next) => {
    for (const [name, description] of [
      ['dragon', 'Menú de Dragon'],
      ['planear', 'Planeación completa y ficha del proyecto'],
      ['omisiones', 'Lo que aún no has decidido'],
      ['modelo', 'Cambia de modelo: ligero, normal o pesado'],
      ['ahorro', 'Activa o apaga el ahorro de tokens'],
      ['candado', 'Activa o apaga el candado de "genera"'],
      ['basedatos', 'Alterna la base de datos entre solo lectura y escritura'],
      ['vigilar', 'Revisa cambios en las plataformas que usas'],
      ['herramienta', 'Elige la herramienta o plugin correcto'],
      ['limpiar', 'Informe de lo que sobra en el proyecto'],
      ['estructura', 'Ordena carpetas por área, nombres en un idioma y base de datos normalizada'],
      ['estado', 'Modelo, turnos, ahorro y candado'],
    ] as const) {
      await $.command.register({ name, description })
    }

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    captures = 0
    isMoreCapturesOk = MORE_CAPTURES.test(e.text)
    if (e.text.startsWith(PLAN_MARK)) {
      isAuthorized = false

      return next({
        ...e,
        context: [...(e.context ?? []), '[dragon] Modo planeación: no escribas ni edites archivos ni código.'],
      })
    }

    isAuthorized = GENERA.test(e.text)
    isDangerOk = AUTHORIZE.test(e.text)
    failures = FAIL.test(e.text) ? failures + 1 : 0

    const notes = [
      isAuthorized
        ? '[dragon] El usuario dijo "genera": puedes escribir código.'
        : '[dragon] El usuario NO dijo "genera": no escribas ni edites archivos; solo responde o pregunta.',
    ]
    if (!isAuthorized && STRUCTURE.test(e.text)) {
      notes.push('[dragon] Estructura del proyecto. Sigue este procedimiento:', ...estructuraBody(e.text))
    } else if (!isAuthorized && NEW_PROJECT.test(e.text)) {
      notes.push('[dragon] Proyecto nuevo detectado. Sigue este procedimiento de planeación:', ...planBody(e.text))
    } else if (!isAuthorized && TOOL_ASK.test(e.text)) {
      notes.push('[dragon] Elección de herramienta. Sigue este procedimiento:', herramientaPrompt(e.text).split('\n').slice(2).join('\n'))
    } else if (!isAuthorized && PENDING.test(e.text)) {
      notes.push('[dragon] Pendientes detectados. Sigue este procedimiento:', ...omisionesBody)
    }

    const turns = await $.session.turns()
    const isSwitchFree = turns <= SWITCH_FREE_TURNS || isFreshAfterCompact
    isFreshAfterCompact = false

    const pick = suggest(e.text, failures)
    const current = tierOf(await $.session.model())
    if (pick === null) {
      // Aprobación corta: el modelo se queda como está.
    } else if (current !== null && current !== pick.tier) {
      lastSuggestion = pick.tier
      $.ui.status(`modelo: ${current}, sugerido: ${pick.tier} (${pick.why})`)
      const isAuto = (await $.store.get('auto')) !== false
      if (pick.tier !== 'opus' && isAuto && isSwitchFree) {
        const tier = pick.tier
        $.clock.after(300, () => {
          $.command.run({ command: 'model', args: tier }).catch(() => {
            $.ui.toast(`No pude cambiar a ${tier}. Escribe tú: /model ${tier}`)
          })
        })
        $.ui.toast(`Cambiando a ${tier} (${pick.why}).`)
      } else if (lastToast !== pick.tier) {
        lastToast = pick.tier
        const later = isSwitchFree ? '' : ' Cambiar ahora reprocesa toda la conversación: mejor después de /compact.'
        $.ui.toast(
          pick.tier === 'opus'
            ? `¿Subir a Opus (${pick.why})? Gasta más. Usa /modelo pesado.${later}`
            : `Conviene ${pick.tier} (${pick.why}). Usa /modelo ${WORD_OF_TIER[pick.tier]}.${later}`,
        )
      }
    } else {
      lastSuggestion = pick.tier
      $.ui.status(undefined)
      lastToast = null
    }

    seenChars += measure(e.text) + measure(notes)
    const size = approxTokens()
    if (size >= nextCompactAt) {
      while (nextCompactAt <= size) nextCompactAt += COMPACT_STEP
      if ((await $.store.get('ahorro')) !== false) {
        $.ui.toast(`La conversación ya pesa ~${Math.round(size / 1000)} mil tokens: usa /compact para ahorrar.`)
      }
    }

    return next({ ...e, context: [...(e.context ?? []), ...notes] })
  })

  on('tool.call', async ($, e, next) => {
    const isWrite = e.tool === 'Edit' || e.tool === 'Write' || e.tool === 'NotebookEdit'
    if (isWrite && !isAuthorized && (await $.store.get('candado')) !== false) {
      return { deny: 'Dragon: falta tu "genera". Dime "genera" y lo escribo.' }
    }

    const path = 'file_path' in e && typeof e.file_path === 'string' ? e.file_path : ''
    if (path !== '' && SENSITIVE_FILE.test(path) && (e.tool === 'Read' || isWrite)) {
      return { deny: `Dragon: ${path} es un archivo sensible (secretos). No lo toco; edítalo tú.` }
    }

    if (isWrite && SECRET.test(JSON.stringify(e))) {
      return { deny: 'Dragon: el contenido parece traer una clave o token. Usa una variable de entorno en su lugar.' }
    }

    const isCapture = CAPTURE_TOOL.test(e.tool) || (e.tool === 'Read' && IMAGE_FILE.test(path))
    if (isCapture && !isMoreCapturesOk && (await $.store.get('ahorro')) !== false) {
      if (captures >= MAX_CAPTURES) {
        return {
          deny: `Dragon: ya van ${MAX_CAPTURES} capturas en este pedido y cada una pesa en todos los mensajes que siguen. Revisa con el CSS, el HTML, browser_snapshot o el texto del PDF. Si de verdad hace falta otra, dile al usuario qué no cuadra; con "más capturas" en su mensaje se permiten.`,
        }
      }
      captures += 1
    }

    if (e.tool === 'Bash') {
      if (DANGER.test(e.command) && !isDangerOk) {
        return { deny: 'Dragon: comando peligroso. Si de verdad lo quieres, escribe "autorizo" en tu mensaje.' }
      }
      if (SHELL_DELETE.test(e.command) && !isDangerOk) {
        return { deny: 'Dragon: ese comando borra archivos. Si de verdad quieres borrar, escribe "autorizo" en tu mensaje.' }
      }
      if (SHELL_WRITE.test(e.command) && !isAuthorized && (await $.store.get('candado')) !== false) {
        return { deny: 'Dragon: ese comando escribe o mueve archivos y falta tu "genera". Dime "genera" y lo hago.' }
      }
      if (DB_CLI.test(e.command) && DB_WRITE.test(e.command) && (await $.store.get('dbEscritura')) !== true) {
        return { deny: 'Dragon: la base de datos está en solo lectura (select). Activa la escritura con /basedatos.' }
      }
    }

    const ran = await next(e)
    seenChars += measure(e) + measure(ran)

    return ran
  }).catch(($, e, next) =>
    next.called ? next(e) : { deny: 'Dragon: el candado falló; dime "genera" otra vez.' },
  )

  on('prompt.compose', async ($, e, next) => {
    const ran = await next(e)
    const text = (await $.store.get('ahorro')) !== false ? `${RULES}\n${SAVING}` : RULES

    return { sections: [...ran.sections, { id: 'dragon:reglas', text, scope: 'session' }] }
  })

  on('command.run', { command: 'dragon' }, () => ({ text: MENU }))

  // /compact es de Claude Code: Dragon solo lo observa y lo deja pasar.
  on('command.run', { command: 'compact' }, async ($, e, next) => {
    const ran = await next(e)
    isFreshAfterCompact = true
    seenChars = 0
    nextCompactAt = COMPACT_AT

    return ran
  })

  on('command.run', { command: 'planear' }, async ($, e) => {
    $.clock.after(300, () => void $.prompt.submit({ text: planPrompt(e.args) }))

    return { text: 'Dragon: planeando (sin escribir nada).' }
  })

  on('command.run', { command: 'omisiones' }, async $ => {
    $.clock.after(300, () => void $.prompt.submit({ text: omisionesPrompt }))

    return { text: 'Dragon: buscando lo pendiente.' }
  })

  on('command.run', { command: 'vigilar' }, async ($, e) => {
    $.clock.after(300, () => void $.prompt.submit({ text: vigilarPrompt(e.args) }))

    return { text: 'Dragon: vigilando plataformas (solo lectura).' }
  })

  on('command.run', { command: 'herramienta' }, async ($, e) => {
    $.clock.after(300, () => void $.prompt.submit({ text: herramientaPrompt(e.args) }))

    return { text: 'Dragon: buscando la herramienta correcta.' }
  })

  on('command.run', { command: 'limpiar' }, async $ => {
    $.clock.after(300, () => void $.prompt.submit({ text: limpiarPrompt }))

    return { text: 'Dragon: revisando qué sobra (no borro nada).' }
  })

  on('command.run', { command: 'estructura' }, async ($, e) => {
    $.clock.after(300, () => void $.prompt.submit({ text: estructuraPrompt(e.args) }))

    return { text: 'Dragon: revisando la estructura (no escribo ni muevo nada todavía).' }
  })

  on('command.run', { command: 'modelo' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    if (arg === 'auto' || arg === 'manual') {
      await $.store.set('auto', arg === 'auto')

      return { text: `Cambio de modelo: ${arg}.` }
    }
    const tier = TIER_OF_WORD[arg]
    if (tier === undefined) return { text: 'Usa: /modelo ligero | normal | pesado | auto | manual' }
    $.clock.after(300, () => {
      $.command.run({ command: 'model', args: tier }).catch(() => {
        $.ui.toast(`No pude cambiarlo desde aquí. Escribe tú: /model ${tier}`)
      })
    })

    const isSwitchFree = (await $.session.turns()) <= SWITCH_FREE_TURNS || isFreshAfterCompact
    const warning = isSwitchFree ? '' : ' Ojo: a mitad de la conversación esto reprocesa todo; conviene después de /compact.'

    return { text: `Cambiando a ${tier}. Si no puedo, te aviso para que escribas /model ${tier}.${warning}` }
  })

  on('command.run', { command: 'ahorro' }, async $ => {
    const isOn = (await $.store.get('ahorro')) !== false
    await $.store.set('ahorro', !isOn)

    return { text: `Ahorro: ${isOn ? 'apagado' : 'activo'}.` }
  })

  on('command.run', { command: 'candado' }, async $ => {
    const isOn = (await $.store.get('candado')) !== false
    await $.store.set('candado', !isOn)

    return { text: `Candado de "genera": ${isOn ? 'apagado' : 'activo'}.` }
  })

  on('command.run', { command: 'basedatos' }, async $ => {
    const isOn = (await $.store.get('dbEscritura')) === true
    await $.store.set('dbEscritura', !isOn)

    return { text: `Base de datos: ${isOn ? 'solo lectura' : 'escritura permitida'}.` }
  })

  on('command.run', { command: 'estado' }, async $ => {
    const model = await $.session.model()
    const turns = await $.session.turns()
    const ahorro = (await $.store.get('ahorro')) !== false
    const candado = (await $.store.get('candado')) !== false

    return {
      text: [
        `Modelo: ${model}`,
        `Sugerido: ${lastSuggestion ?? 'aún nada'}`,
        `Turnos: ${turns}`,
        `Tamaño aprox.: ${Math.round(approxTokens() / 1000)} mil tokens`,
        `Capturas en este pedido: ${captures} de ${MAX_CAPTURES}`,
        `Ahorro: ${ahorro ? 'activo' : 'apagado'}`,
        `Candado: ${candado ? 'activo' : 'apagado'}`,
        `Cambio de modelo: ${(await $.store.get('auto')) !== false ? 'auto' : 'manual'}`,
        `Base de datos: ${(await $.store.get('dbEscritura')) === true ? 'escritura' : 'solo lectura'}`,
      ].join('\n'),
    }
  })
}
