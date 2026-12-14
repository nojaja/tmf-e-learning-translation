'use strict'
// index.js を一時フォルダで実行し、input/ のデータが辞書どおりに置き換わるかを確認する
const { test, before, after } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const repoRoot = path.join(__dirname, '..')
let work

const vtt = 'WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello world\n\n00:00:02.000 --> 00:00:04.000\nWrap up and review\n'

before(() => {
  work = fs.mkdtempSync(path.join(os.tmpdir(), 'tmf-translation-'))
  fs.mkdirSync(path.join(work, 'input', 'sub'), { recursive: true })
  fs.mkdirSync(path.join(work, 'output'))
  fs.copyFileSync(path.join(repoRoot, 'dic.csv'), path.join(work, 'dic.csv'))
  fs.writeFileSync(path.join(work, 'input.csv'),
    '"Wrap up and review","仕上げとレビュー"\n"Hello world","こんにちは世界"\n"Further Study","さらなる学習"\n')
  fs.writeFileSync(path.join(work, 'input', 'sub', 'slide1.js'),
    `window.globalProvideData('slide', '{"title":"Wrap up and review","lmstext":"Further Study","items":[{"text":"Not in dictionary"}]}');\n`)
  fs.writeFileSync(path.join(work, 'input', 'paths.js'),
    `window.globalProvideData('paths', '{"nodes":[{"nodeType":"tspan","x":"10 20 30","children":["Further Study","Unknown text"]},{"nodeType":"path"}]}');\n`)
  fs.writeFileSync(path.join(work, 'input', 'caption.js'),
    `window.globalProvideData('caption', '${JSON.stringify({ data: encodeURI(vtt) })}');\n`)

  const r = spawnSync(process.execPath, [path.join(repoRoot, 'index.js')], { cwd: work, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.doesNotMatch(r.stdout, /Receive err/)
})

after(() => {
  fs.rmSync(work, { recursive: true, force: true })
})

// 出力された globalProvideData(key, json) を取り出す
const readOutput = (rel) => {
  const window = {}
  let result
  window.globalProvideData = (key, val) => { result = { key, value: JSON.parse(val) } }
  eval(fs.readFileSync(path.join(work, 'output', rel), 'utf8'))
  return result
}

test('slide のテキストを辞書で置き換え、未登録の文はそのまま残す', () => {
  const { key, value } = readOutput(path.join('sub', 'slide1.js'))
  assert.equal(key, 'slide')
  assert.equal(value.title, '仕上げとレビュー')
  assert.equal(value.lmstext, 'さらなる学習')
  assert.equal(value.items[0].text, 'Not in dictionary')
})

test('paths の tspan を置き換え、x は先頭の値だけにする', () => {
  const { value } = readOutput('paths.js')
  assert.deepEqual(value.nodes[0].children, ['さらなる学習'])
  assert.equal(value.nodes[0].x, '10')
  assert.equal(value.nodes[1].nodeType, 'path')
})

test('caption の WebVTT 字幕を置き換える', () => {
  const { key, value } = readOutput('caption.js')
  assert.equal(key, 'caption')
  const text = decodeURI(value.data)
  assert.match(text, /^WEBVTT\r\n/)
  assert.match(text, /00:00:00\.000 --> 00:00:02\.000\r\nこんにちは世界/)
  assert.match(text, /00:00:02\.000 --> 00:00:04\.000\r\n仕上げとレビュー/)
})

test('output.csv と TranslatorDataOut.csv を書き出す', () => {
  const all = fs.readFileSync(path.join(work, 'output.csv'), 'utf8')
  assert.match(all, /^Not in dictionary,Not in dictionary$/m)
  assert.match(all, /^Unknown text,Unknown text$/m)
  const used = fs.readFileSync(path.join(work, 'TranslatorDataOut.csv'), 'utf8').trim().split('\n').sort()
  assert.deepEqual(used, ['Further Study,さらなる学習', 'Hello world,こんにちは世界', 'Wrap up and review,仕上げとレビュー'])
})
