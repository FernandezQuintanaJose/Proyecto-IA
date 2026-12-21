import { expect, mock, test } from 'claude-code/testing'

const bottom = (on: any, model = 'claude-sonnet-5-5', turns = 3) => {
  mock.store(on)
  on('session.model', () => ({ value: model }))
  on('session.turns', () => ({ value: turns }))
  on('prompt.submit', ($: any, e: any) => ({ text: e.text, context: e.context }))
  on('tool.call', () => ({ result: 'ok' }))
}

test('"general" no autoriza, "genera" sí', async ($: any, on) => {
  bottom(on)
  const a = await $.prompt.submit({ text: 'quiero algo general' })
  expect(a.context?.join(' ')).toContain('NO dijo "genera"')
  const b = await $.prompt.submit({ text: 'genera etapa 1' })
  expect(b.context?.join(' ')).toContain('puedes escribir código')
})

test('el candado niega Edit sin "genera" y lo permite con él', async ($: any, on) => {
  bottom(on)
  await $.prompt.submit({ text: 'hola' })
  const denied = await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b' })
  expect(JSON.stringify(denied)).toContain('genera')
  await $.prompt.submit({ text: 'genera' })
  const ok = await $.tool.call({ tool: 'Edit', file_path: '/x', old_string: 'a', new_string: 'b' })
  expect(JSON.stringify(ok)).not.toContain('falta tu')
})

test('/planear manda el prompt de planeación', async ($: any, on) => {
  bottom(on)
  const r = await $.command.run({ command: 'planear', args: 'una app' })
  expect(r.text).toContain('planeando')
})

test('"quiero hacer" activa la planeación sin comando', async ($: any, on) => {
  bottom(on)
  const r = await $.prompt.submit({ text: 'quiero hacer una app de citas' })
  expect(r.context?.join(' ')).toContain('Proyecto nuevo detectado')
})

test('seguridad: comando peligroso, .env y base de datos', async ($: any, on) => {
  bottom(on)
  await $.prompt.submit({ text: 'borra todo' })
  const rm = await $.tool.call({ tool: 'Bash', command: 'rm -rf /tmp/x' })
  expect(JSON.stringify(rm)).toContain('peligroso')
  const db = await $.tool.call({ tool: 'Bash', command: 'psql -c "DROP TABLE users"' })
  expect(JSON.stringify(db)).toContain('solo lectura')
  const sel = await $.tool.call({ tool: 'Bash', command: 'psql -c "select 1"' })
  expect(JSON.stringify(sel)).not.toContain('solo lectura')
  await $.prompt.submit({ text: 'autorizo' })
  const ok = await $.tool.call({ tool: 'Bash', command: 'rm -rf /tmp/x' })
  expect(JSON.stringify(ok)).not.toContain('peligroso')
  await $.prompt.submit({ text: 'genera' })
  const env = await $.tool.call({ tool: 'Write', file_path: '/app/.env', content: 'A=1' })
  expect(JSON.stringify(env)).toContain('sensible')
  const key = await $.tool.call({ tool: 'Write', file_path: '/app/a.ts', content: 'k="ghp_' + 'a'.repeat(36) + '"' })
  expect(JSON.stringify(key)).toContain('clave')
})

test('etapa 3: /vigilar, /herramienta y /limpiar responden y no escriben', async ($: any, on) => {
  bottom(on)
  for (const command of ['vigilar', 'herramienta', 'limpiar']) {
    const r = await $.command.run({ command, args: 'x' })
    expect(r.text).toBeDefined()
  }
})

test('"qué herramienta" activa la elección de herramienta', async ($: any, on) => {
  bottom(on)
  const r = await $.prompt.submit({ text: 'qué herramienta uso para probar mi web' })
  expect(r.context?.join(' ')).toContain('Elección de herramienta')
})

test('"generar" también autoriza', async ($: any, on) => {
  bottom(on)
  const a = await $.prompt.submit({ text: 'termina de generar todo' })
  expect(a.context?.join(' ')).toContain('puedes escribir código')
})

test('/planear pide verificar con context7 y github si están conectados', async ($: any, on) => {
  bottom(on)
  const r = await $.prompt.submit({ text: 'quiero hacer una app' })
  const text = r.context?.join(' ') ?? ''
  expect(text).toContain('context7')
  expect(text).toContain('no inventes')
  expect(text).toContain('OWASP Security Audit')
})

test('mejora 1: /modelo avisa que reprocesa todo a mitad de una conversación larga', async ($: any, on) => {
  bottom(on, 'claude-sonnet-5-5', 30)
  const late = await $.command.run({ command: 'modelo', args: 'ligero' })
  expect(late.text).toContain('reprocesa')
})

test('mejora 1: al inicio de la conversación cambiar de modelo no avisa', async ($: any, on) => {
  bottom(on, 'claude-sonnet-5-5', 1)
  const early = await $.command.run({ command: 'modelo', args: 'ligero' })
  expect(early.text).not.toContain('reprocesa')
})

test('mejora 3: /estado muestra el tamaño aproximado de la conversación', async ($: any, on) => {
  bottom(on)
  await $.prompt.submit({ text: 'a'.repeat(300_000) })
  const r = await $.command.run({ command: 'estado', args: '' })
  expect(r.text).toContain('Tamaño aprox.: 115 mil tokens')
})

test('mejora 2: un "dale" no baja a Haiku; una pregunta corta sí lo sugiere', async ($: any, on) => {
  bottom(on)
  await $.prompt.submit({ text: 'dale' })
  const a = await $.command.run({ command: 'estado', args: '' })
  expect(a.text).toContain('Sugerido: aún nada')
  await $.prompt.submit({ text: 'qué es eso' })
  const b = await $.command.run({ command: 'estado', args: '' })
  expect(b.text).toContain('Sugerido: haiku')
})

test('mejora 4: el candado también cubre la terminal', async ($: any, on) => {
  bottom(on)
  await $.prompt.submit({ text: 'revisa esto' })
  const rm = await $.tool.call({ tool: 'Bash', command: 'rm notas.txt' })
  expect(JSON.stringify(rm)).toContain('autorizo')
  const mv = await $.tool.call({ tool: 'Bash', command: 'mv a.ts b.ts' })
  expect(JSON.stringify(mv)).toContain('genera')
  const ls = await $.tool.call({ tool: 'Bash', command: 'ls -la 2>&1' })
  expect(JSON.stringify(ls)).not.toContain('Dragon')
  await $.prompt.submit({ text: 'genera' })
  const mv2 = await $.tool.call({ tool: 'Bash', command: 'mv a.ts b.ts' })
  expect(JSON.stringify(mv2)).not.toContain('Dragon')
  const rm2 = await $.tool.call({ tool: 'Bash', command: 'rm notas.txt' })
  expect(JSON.stringify(rm2)).toContain('autorizo')
  await $.prompt.submit({ text: 'autorizo' })
  const rm3 = await $.tool.call({ tool: 'Bash', command: 'rm notas.txt' })
  expect(JSON.stringify(rm3)).not.toContain('Dragon')
})

test('/estructura manda la revisión de estructura sin escribir nada', async ($: any, on) => {
  bottom(on)
  const r = await $.command.run({ command: 'estructura', args: 'backend' })
  expect(r.text).toContain('no escribo ni muevo nada')
})

test('"ordena mi proyecto" activa la estructura sin comando y pide un solo idioma', async ($: any, on) => {
  bottom(on)
  const r = await $.prompt.submit({ text: 'ordena mi proyecto por áreas' })
  const text = r.context?.join(' ') ?? ''
  expect(text).toContain('Estructura del proyecto')
  expect(text).toContain('.dragon/convencion.md')
  expect(text).toContain('tercera forma normal')
  expect(text).toContain('Nunca borres nada')
})

test('las reglas fijas piden no mezclar idiomas en los nombres', async ($: any, on) => {
  bottom(on)
  on('prompt.compose', () => ({ sections: [] }))
  const r = await $.prompt.compose({})
  expect(JSON.stringify(r)).toContain('Nunca mezcles inglés y español')
})

test('menos capturas: tope de 2 por pedido, "más capturas" lo levanta', async ($: any, on) => {
  bottom(on)
  await $.prompt.submit({ text: 'revisa el diseño del PDF' })
  const shot = { tool: 'mcp__plugin_dragon-asistente_playwright-local__browser_take_screenshot' }
  expect(JSON.stringify(await $.tool.call(shot))).not.toContain('Dragon')
  expect(JSON.stringify(await $.tool.call({ tool: 'Read', file_path: '/tmp/pagina-1.png' }))).not.toContain('Dragon')
  expect(JSON.stringify(await $.tool.call(shot))).toContain('capturas')
  const css = await $.tool.call({ tool: 'Read', file_path: '/app/styles.css' })
  expect(JSON.stringify(css)).not.toContain('Dragon')
  const r = await $.command.run({ command: 'estado', args: '' })
  expect(r.text).toContain('Capturas en este pedido: 2 de 2')
  await $.prompt.submit({ text: 'algo no cuadra en el encabezado, toma más capturas' })
  for (let i = 0; i < 3; i++) expect(JSON.stringify(await $.tool.call(shot))).not.toContain('Dragon')
  await $.prompt.submit({ text: 'ahora revisa el pie' })
  await $.tool.call(shot)
  await $.tool.call(shot)
  expect(JSON.stringify(await $.tool.call(shot))).toContain('capturas')
})
