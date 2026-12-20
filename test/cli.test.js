import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../cli.js', import.meta.url))
const categories = JSON.parse(readFileSync(new URL('../categories.json', import.meta.url), 'utf8'))

function project(pkg, files = []) {
  const dir = mkdtempSync(join(tmpdir(), 'home-'))
  writeFileSync(join(dir, 'package.json'), typeof pkg === 'string' ? pkg : JSON.stringify(pkg))
  for (const f of files) writeFileSync(join(dir, f), '')
  return dir
}

const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } })

test('finds deps that do the same job', () => {
  const r = run(project({ dependencies: { dayjs: '1', 'date-fns': '3', axios: '1', react: '19' }, devDependencies: { ky: '1' } }))
  assert.equal(r.status, 1)
  assert.match(r.stdout, /dates\s+dayjs, date-fns/)
  assert.match(r.stdout, /http\s+axios, ky/)
  assert.doesNotMatch(r.stdout, /react/)
})

test('aliases and scopes count as one library', () => {
  const r = run(project({ devDependencies: { '@playwright/test': '1', playwright: '1', '@fortawesome/react-fontawesome': '0', '@fortawesome/free-solid-svg-icons': '6' } }))
  assert.equal(r.status, 0)
  assert.match(r.stdout, /one of everything/)
})

test('lockfiles from different package managers', () => {
  const r = run(project({ name: 'app' }, ['package-lock.json', 'pnpm-lock.yaml']))
  assert.equal(r.status, 1)
  assert.match(r.stdout, /lockfiles\s+package-lock\.json, pnpm-lock\.yaml/)
  assert.equal(run(project({ name: 'app' }, ['bun.lock', 'bun.lockb'])).status, 0)
})

test('bad input exits with 2', () => {
  assert.equal(run(mkdtempSync(join(tmpdir(), 'home-'))).status, 2)
  assert.equal(run(project('{ nope')).status, 2)
  assert.equal(run('--nope').status, 2)
})

test('categories.json is tidy', () => {
  const names = new Set()
  for (const c of categories) {
    assert.ok(!names.has(c.name), `duplicate category ${c.name}`)
    names.add(c.name)
    assert.ok(c.name.length <= 14, `${c.name}: name too long`)
    assert.ok(typeof c.quip === 'string' && c.quip.length > 0 && c.quip.length <= 80, `${c.name}: bad quip`)
    assert.ok(c.packages.length >= 2, `${c.name}: needs at least two packages`)
    const all = c.packages.flat()
    assert.equal(new Set(all).size, all.length, `${c.name}: repeated package`)
    for (const p of all) assert.match(p, /^(@[a-z0-9._-]+\/([a-z0-9._-]+|\*)|[a-z0-9._-]+)$/, `${c.name}: weird name ${p}`)
  }
})

test('package.json saved with a BOM (hi, Notepad)', () => {
  const r = run(project('﻿' + JSON.stringify({ dependencies: { yup: '1', zod: '3' } })))
  assert.equal(r.status, 1)
  assert.match(r.stdout, /validation\s+zod, yup/)
})

test('--json prints what it found, same exit codes', () => {
  const r = run('--json', project({ name: 'app', dependencies: { dayjs: '1', 'date-fns': '3' } }, ['yarn.lock', 'bun.lock']))
  assert.equal(r.status, 1)
  const out = JSON.parse(r.stdout)
  assert.equal(out.name, 'app')
  assert.deepEqual(out.found.map(f => [f.category, f.packages]), [['dates', ['dayjs', 'date-fns']], ['lockfiles', ['yarn.lock', 'bun.lock']]])
  assert.ok(out.found.every(f => typeof f.quip === 'string'))
  const clean = run(project({ name: 'ok', dependencies: { react: '19' } }), '--json')
  assert.equal(clean.status, 0)
  assert.deepEqual(JSON.parse(clean.stdout), { name: 'ok', found: [] })
  assert.match(run('--help').stdout, /--json/)
})
