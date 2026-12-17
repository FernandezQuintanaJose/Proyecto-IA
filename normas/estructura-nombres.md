# Estructura y nombres

- Un solo idioma en nombres de carpetas, archivos, tablas, columnas y variables (inglés o español, nunca mezclados). Se guarda en `.dragon/convencion.md` del proyecto.
- Carpetas por área (dashboard, backend, database, shared, docs, tests) y dentro, por sección o módulo.
- Carpetas y archivos en kebab-case; variables camelCase; clases PascalCase; constantes UPPER_SNAKE_CASE.
- Tablas snake_case en plural, foráneas `<tabla_en_singular>_id`, fechas `created_at`/`updated_at` (o `creado_en`/`actualizado_en`).
- Base de datos en tercera forma normal: catálogos para lo que se repite, foráneas con restricción, dinero en DECIMAL.
- Si el framework ya trae su estructura, se respeta y se ordena dentro de ella.
