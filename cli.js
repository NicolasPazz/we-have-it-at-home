#!/usr/bin/env node
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, resolve, basename, relative } from 'node:path'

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

function load(dir) {
  let pkg
  try {
    pkg = read(join(dir, 'package.json'))
  } catch (e) {
    if (e.code === 'ENOENT') throw new Error(`no package.json in ${dir}`)
    if (e instanceof SyntaxError) throw new Error(`package.json in ${dir} is not valid JSON (${e.message})`)
    throw e
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error(`package.json in ${dir} should be an object`)
  return pkg
}

function check(dir, pkg) {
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
  return found
}

const subdirs = base => {
  try {
    return readdirSync(base, { withFileTypes: true })
      .filter(e => e.isDirectory() && e.name !== 'node_modules' && !e.name.startsWith('.'))
      .map(e => join(base, e.name)).sort()
  } catch {
    return []
  }
}
const walk = base => subdirs(base).flatMap(d => [d, ...walk(d)])

// Only the simple globs: "packages/*", "apps/web-*", "tools/**", "!packages/old".
function expand(dir, pattern) {
  const parts = pattern.replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '').split('/')
  const last = parts.pop()
  if (parts.some(s => s.includes('*'))) return []
  const base = join(dir, ...parts)
  if (!last.includes('*')) return [join(base, last)]
  if (last === '**') return walk(base)
  const re = new RegExp('^' + last.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$')
  return subdirs(base).filter(d => re.test(basename(d)))
}

// npm, yarn and bun use "workspaces" in package.json, pnpm uses pnpm-workspace.yaml.
function workspaces(dir, pkg) {
  const w = pkg.workspaces
  const patterns = (Array.isArray(w) ? w : Array.isArray(w?.packages) ? w.packages : []).filter(p => typeof p === 'string')
  const yaml = join(dir, 'pnpm-workspace.yaml')
  if (existsSync(yaml)) {
    let inside = false
    for (const line of readFileSync(yaml, 'utf8').split(/\r?\n/)) {
      if (/^packages\s*:/.test(line)) {
        inside = true
        continue
      }
      if (!inside || !line.trim() || line.trim().startsWith('#')) continue
      const m = line.match(/^\s+-\s*(['"]?)([^'"#]+?)\1\s*(#.*)?$/)
      if (m) patterns.push(m[2])
      else if (!/^\s/.test(line)) inside = false
    }
  }
  const skip = new Set(patterns.filter(p => p.startsWith('!')).flatMap(p => expand(dir, p.slice(1))))
  const dirs = patterns.filter(p => !p.startsWith('!')).flatMap(p => expand(dir, p))
    .filter(d => d !== dir && !skip.has(d) && existsSync(join(d, 'package.json')))
  return [...new Set(dirs)]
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
  let groups
  try {
    const pkg = load(dir)
    groups = [dir, ...workspaces(dir, pkg)].map(d => ({ dir: d, pkg: d === dir ? pkg : load(d) }))
  } catch (e) {
    return fail(e.message)
  }
  for (const g of groups) {
    g.name = typeof g.pkg.name === 'string' && g.pkg.name ? g.pkg.name : basename(g.dir)
    g.found = check(g.dir, g.pkg)
  }
  const total = groups.reduce((n, g) => n + g.found.length, 0)

  if (json) {
    const out = g => ({ name: g.name, found: g.found.map(f => ({ category: f.name, packages: f.hits, quip: f.quip })) })
    const [root, ...packages] = groups
    const result = out(root)
    if (packages.length) result.packages = packages.map(g => ({ name: g.name, path: relative(dir, g.dir).replace(/\\/g, '/'), found: out(g).found }))
    console.log(JSON.stringify(result, null, 2))
    return total ? 1 : 0
  }

  const all = groups.flatMap(g => g.found)
  const pad = Math.min(14, Math.max(0, ...all.map(f => f.name.length)))
  const width = Math.max(30, (process.stdout.columns || 80) - pad - 4)
  groups.forEach((g, i) => {
    if (i) console.log('')
    const n = g.found.length
    if (!n) {
      console.log(`${emoji ? '✨' : '*'} ${bold(g.name)}: one of everything. Mom is proud.`)
      return
    }
    console.log(`${emoji ? '🏠' : '>'} ${bold(g.name)}: ${n} thing${n > 1 ? 's' : ''} we already have at home\n`)
    for (const f of g.found) {
      console.log(`  ${yellow(fit(f.name, pad).padEnd(pad))}  ${cyan(fit(f.hits.join(', '), width))}`)
      console.log(`  ${' '.repeat(pad)}  ${gray(`"${f.quip}"`)}`)
    }
  })
  if (total) console.log(`\n${gray("Keep one per row, uninstall the rest. Mom's orders.")}`)
  return total ? 1 : 0
}

process.exitCode = main(process.argv.slice(2))
