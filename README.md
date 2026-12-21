# Dragon

Mod de Claude Code (plugin `dragon-asistente`) con un repositorio general: mod, fichas, normas, plantillas y config.

## Instalar

```
/plugin marketplace add FernandezQuintanaJose/Proyecto-IA
/plugin install dragon-asistente@dragon
```

## Comandos

| Comando | Qué hace |
|---|---|
| `/dragon` | Menú |
| `/planear [objetivo]` | Planeación completa: revisa la lista, dice si es viable (con fuentes), usa los plugins ya instalados y entrega la ficha |
| `/omisiones` | Lo que aún no has decidido (lee `fichas/*/ficha.md`) |
| `/modelo ligero\|normal\|pesado\|auto\|manual` | Fija Haiku, Sonnet u Opus, o activa/apaga el cambio automático |
| `/basedatos` | Alterna la base entre solo lectura (por defecto) y escritura |
| `/ahorro` | Activa o apaga el ahorro de tokens |
| `/candado` | Activa o apaga el candado de "genera" |
| `/vigilar [plataformas]` | Busca en la web cambios y fechas límite en tus plataformas, con fuente |
| `/herramienta [necesidad]` | Elige primero entre lo ya instalado; solo si falta, recomienda hasta 2 plugins seguros |
| `/limpiar` | Informe de lo que sobra; solo lee, borrar requiere "genera" y lista exacta |
| `/estructura [área o tarea]` | Ordena el proyecto: carpetas por área (dashboard, backend, database), nombres en un solo idioma y base de datos normalizada. Primero propone; crea lo que falta con "genera"; nunca sobrescribe ni borra |
| `/estado` | Modelo, turnos, ahorro y candado |

## Automático

- "quiero hacer/crear/construir..." activa la planeación sin escribir `/planear`.
- "qué me falta / por decidir" activa `/omisiones`.
- El modelo cambia solo entre Haiku y Sonnet, pero solo al inicio de la conversación (primeros 2 turnos) o justo después de `/compact`. A mitad de una conversación larga solo lo sugiere, porque la caché es de cada modelo y cambiar obliga a volver a procesar todo. Para subir a Opus pregunta. Si no puede cambiarlo, te avisa que escribas `/model <nombre>`.
- Un "sí", "dale" o "listo" deja el modelo como está; solo las preguntas cortas sugieren Haiku.

- "qué herramienta uso" activa `/herramienta`.
- "ordena mi proyecto", "dale estructura a las carpetas" o "normaliza la base" activan `/estructura`.
- Si el proyecto tiene `.dragon/convencion.md`, Dragon lo sigue en cada sesión al nombrar carpetas, archivos, tablas y variables.

## /estructura

1. **Idioma:** usa `.dragon/convencion.md` si existe; si no, lo detecta de los nombres actuales (8 de cada 10 en un idioma); si están mezclados o el proyecto está vacío, pregunta una vez y recomienda inglés.
2. **Revisa** el proyecto con lo ya conectado (DB Schema Spy, context7, github, Data, frontend-design) y entrega el árbol propuesto marcado [existe], [nuevo] o [mover], la convención y, si hay base, qué no está normalizado.
3. **Con "genera"** crea solo lo que falta y guarda la convención. Mover o renombrar va aparte, con lista exacta y otro "genera". Nunca borra.

Reglas en `normas/estructura-nombres.md`; plantilla en `plantillas/convencion.md`.

## Normas (etapa 3)

Tarjetas en `normas/` (seguridad, pruebas, APIs, datos, UX/UI, publicación). `/planear` las aplica.

## Seguridad (etapa 2)

- Niega comandos peligrosos (`rm -rf`, `git push --force`, `git reset --hard`, `curl | sh`...) salvo que tu mensaje diga "autorizo".
- Cualquier borrado desde la terminal (`rm`, `rmdir`, `unlink`, `git rm`, `git clean`, `find -delete`) también pide "autorizo".
- No lee ni edita `.env`, llaves y credenciales.
- Niega escribir código que traiga claves o tokens.
- Bases de datos en solo lectura desde la terminal (`psql`, `mysql`, `sqlite3`...); `/basedatos` permite escribir.
- Límite: son patrones de texto, no un análisis completo; un comando muy distinto puede escaparse.

## Primera sesión nueva

1. Instala (cuando la rama esté fusionada a la principal): `/plugin marketplace add FernandezQuintanaJose/Proyecto-IA` y `/plugin install dragon-asistente@dragon`.
2. Para que `context7` y `github` conecten, el entorno necesita salida de red a `mcp.context7.com` y `api.githubcopilot.com` (Editar entorno, Acceso a la red) y una sesión nueva. Sin eso Dragon sigue funcionando y lo dice en una línea.
3. Prueba con `/dragon` y `/estado`.

## Reglas

- **Candado de "genera":** `Edit`, `Write` y `NotebookEdit` se niegan si tu último mensaje no dice "genera" ("generar" o "vuélvemelo a pasar" también cuentan; "general" no). Desde la terminal también: mover, copiar, `sed -i`, `> archivo` o `git commit` piden "genera".
- **Modelo por tarea (solo sugiere):** Haiku para confirmaciones y preguntas cortas; Sonnet por defecto; Opus para planeación, arquitectura, seguridad y decisiones grandes, o si Sonnet falla dos veces seguidas. Si `/modelo` no puede cambiarlo, te avisa que escribas `/model <nombre>`.
- **Ahorro:** respuestas breves y aviso de `/compact` cuando la conversación pesa ~80 mil tokens, y luego cada 40 mil más. El tamaño es aproximado (Dragon no ve las respuestas del modelo); `/estado` lo muestra.
- **Menos capturas:** al revisar un diseño, una página o un PDF, Dragon lee primero el CSS, el HTML o el texto, y usa como máximo 2 capturas pequeñas por pedido, porque cada captura pesa en todos los mensajes que siguen. La tercera se niega; si algo no cuadra, di "más capturas" en tu mensaje. Cuentan las capturas del navegador y las imágenes que lee (`.png`, `.jpg`...). `/ahorro` lo apaga junto con el resto del ahorro; `/estado` muestra cuántas van.
- **Reutiliza lo instalado:** `/planear` usa Data, DB Schema Spy, OWASP Security Audit, playwright, context7, github y los demás antes de proponer algo nuevo.
- **Plugins seguros:** recomienda solo oficiales o de socios verificados y de alcance contenido.

## Estado

Etapas 1, 2 y 3, `/estructura`, más las mejoras de ahorro de diciembre (modelo sin cambios a mitad de sesión, aviso de `/compact` por tamaño, aprobaciones sin bajar a Haiku, candado en la terminal) y el tope de capturas (0.4.0). Pruebas en `hooks/register.test.ts`; las mejoras de diciembre, `/estructura` y el tope de capturas aún no se han probado en una sesión real.
