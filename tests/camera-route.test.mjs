import assert from 'node:assert/strict'
import test from 'node:test'
import { isCameraPath, isCaparicaPath, cameraAnchorFromHash, scrollBehavior } from '../src/utils/camera-route.mjs'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// routes.js is bundler ESM in a package without "type"; evaluate it directly.
function loadRoutes () {
  const source = readFileSync(new URL('../src/router/routes.js', import.meta.url), 'utf8')
  const context = { module: { exports: null } }
  vm.runInNewContext(source.replace(/\bexport default\b/, 'module.exports ='), context)
  return context.module.exports
}

test('camera route detection accepts only /caparica with optional trailing slash', () => {
  for (const path of ['/caparica', '/caparica/']) assert.equal(isCameraPath(path), true, path)
  for (const path of ['/cam', '/cam/', '/cam1', '/caparica//', '/caparica/x', '/peniche', '/membros', '/', '', undefined]) {
    assert.equal(isCameraPath(path), false, String(path))
  }
  assert.equal(isCaparicaPath('/caparica'), true)
  assert.equal(isCaparicaPath('/caparica/'), true)
  assert.equal(isCaparicaPath('/cam'), false)
})

test('fragments are decoded once and invalid ones are ignored', () => {
  assert.equal(cameraAnchorFromHash('#camera-1'), 'camera-1')
  assert.equal(cameraAnchorFromHash('#a%20b'), 'a b')
  assert.equal(cameraAnchorFromHash('#a%2520b'), 'a%20b')
  for (const hash of ['', '#', '#%E0%A4%A', 'camera', undefined, null]) assert.equal(cameraAnchorFromHash(hash), null, String(hash))
})

test('router leaves camera hashes to the page and keeps other behavior unchanged', () => {
  for (const path of ['/caparica', '/caparica/']) {
    assert.equal(scrollBehavior({ path, hash: '#camera-1' }, {}, { x: 0, y: 500 }), false, path)
  }
  assert.deepEqual(scrollBehavior({ path: '/', hash: '#welcome' }), { selector: '#welcome' })
  assert.deepEqual(scrollBehavior({ path: '/membros', hash: '#x' }), { selector: '#x' })
  assert.deepEqual(scrollBehavior({ path: '/caparica', hash: '' }, {}, { x: 0, y: 500 }), { x: 0, y: 0 })
  assert.deepEqual(scrollBehavior({ path: '/portfolio', hash: '' }), { x: 0, y: 0 })
})

test('/caparica is the only camera page; old addresses redirect or are gone', () => {
  const byPath = Object.fromEntries(loadRoutes().map(route => [route.path, route]))
  assert.deepEqual(Object.keys(byPath).sort(), ['*', '/', '/cam', '/caparica', '/login', '/membros', '/portfolio'])
  assert.equal(byPath['/cam'].redirect, '/caparica')
  assert.equal(byPath['/login'].redirect, '/caparica')
  for (const path of ['/caparica', '/membros']) assert.equal(byPath[path].children.length, 1, path)
})
