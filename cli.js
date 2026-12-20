#!/usr/bin/env node
import { readFileSync, existsSync } from 'node:fs'
import { join, resolve, basename } from 'node:path'

const usage = `Usage: we-have-it-at-home [folder]

Reads folder/package.json (default: the current folder) and lists the
dependencies that do the same job as one you already have.
Also complains about lockfiles from different package managers.
Exits with 1 when it finds something, so it works in CI too.

      --json      print the result as JSON (no colors, no emoji)
  -h, --help      show this
  -v, --version   show the version`

const LOCKS = { 'package-lock.json': 'npm', 'npm-shrinkwrap.json': 'npm', 'yarn.lock': 'yarn', 'pnpm-lock.yaml': 'pnpm', 'bun.lock': 'bun', 'bun.lockb': 'bun' }

const read = file => JSON.parse(readFileSync(file, 'utf8').replace(/^﻿/, ''))
const here = new URL('.', import.meta.url)
const categories = read(new URL('categories.json', here))

const env = process.env
const color = !env.NO_COLOR && (process.stdout.isTTY || !!env.FORCE_COLOR)
const paint = code => s => color ? `\x1b[${code}m${s}\x1b[0m` : s
const [bold, red, yellow, cyan, gray] = ['1', '31', '33', '36', '90'].map(paint)
// mintty (Git Bash) draws emoji as empty boxes. Windows Terminal and VS Code are fine.
const emoji = process.platform !== 'win32' || !!env.WT_SESSION || env.TERM_PROGRAM === 'vscode'
const fit = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s

function fail(msg) {
  console.error(`${red('we-have-it-at-home:')} ${msg}`)
  return 2
}

function main(args) {
  if (args.includes('-h') || args.includes('--help')) {
    console.log(usage)
    return 0
  }
  if (args.includes('-v') || args.includes('--version')) {
    console.log(read(new URL('package.json', here)).version)
    return 0
  }
  const json = args.includes('--json')
  args = args.filter(a => a !== '--json')
  const flag = args.find(a => a.startsWith('-'))
  if (flag) return fail(`unknown option ${flag}\n\n${usage}`)
  if (args.length > 1) return fail('one folder at a time, please')

  const dir = resolve(args[0] || '.')
  let pkg
  try {
    pkg = read(join(dir, 'package.json'))
  } catch (e) {
    if (e.code === 'ENOENT') return fail(`no package.json in ${dir}`)
    if (e instanceof SyntaxError) return fail(`package.json in ${dir} is not valid JSON (${e.message})`)
    return fail(e.message)
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) return fail(`package.json in ${dir} should be an object`)

  const deps = new Set(['dependencies', 'devDependencies', 'optionalDependencies']
    .flatMap(k => pkg[k] && typeof pkg[k] === 'object' ? Object.keys(pkg[k]) : []))
  const has = name => name.endsWith('/*') ? [...deps].some(d => d.startsWith(name.slice(0, -1))) : deps.has(name)

  const found = []
  for (const c of categories) {
    const hits = c.packages.map(p => [].concat(p).filter(has).join(' + ')).filter(Boolean)
    if (hits.length > 1) found.push({ name: c.name, hits, quip: c.quip })
  }
  const locks = Object.keys(LOCKS).filter(f => existsSync(join(dir, f)))
  if (new Set(locks.map(f => LOCKS[f])).size > 1) found.push({ name: 'lockfiles', hits: locks, quip: 'Two package managers, one node_modules, no idea which one is real.' })

  const name = typeof pkg.name === 'string' && pkg.name ? pkg.name : basename(dir)
  const n = found.length
  if (json) {
    console.log(JSON.stringify({ name, found: found.map(f => ({ category: f.name, packages: f.hits, quip: f.quip })) }, null, 2))
    return n ? 1 : 0
  }
  if (!n) {
    console.log(`${emoji ? '✨' : '*'} ${bold(name)}: one of everything. Mom is proud.`)
  } else {
    console.log(`${emoji ? '🏠' : '>'} ${bold(name)}: ${n} thing${n > 1 ? 's' : ''} we already have at home\n`)
    const pad = Math.min(14, Math.max(...found.map(f => f.name.length)))
    const width = Math.max(30, (process.stdout.columns || 80) - pad - 4)
    for (const f of found) {
      console.log(`  ${yellow(fit(f.name, pad).padEnd(pad))}  ${cyan(fit(f.hits.join(', '), width))}`)
      console.log(`  ${' '.repeat(pad)}  ${gray(`"${f.quip}"`)}`)
    }
    console.log(`\n${gray("Keep one per row, uninstall the rest. Mom's orders.")}`)
  }
  if (pkg.workspaces) console.log(gray('Heads up: this is a workspace root, run me inside each package too.'))
  return n ? 1 : 0
}

process.exitCode = main(process.argv.slice(2))
