import assert from 'node:assert/strict'
import test from 'node:test'
import {
  WEATHER_SECTION, createMemberMetrics, deviceCategory, isStreamFailure, visibleSection
} from '../src/utils/member-metrics.mjs'

function tracker ({ send, visible = true } = {}) {
  const clock = { time: 0 }
  const sent = []
  const metrics = createMemberMetrics({
    send: send || ((events, options) => { sent.push({ events, options }) }),
    device: 'mobile',
    now: () => clock.time,
    visible
  })
  const wait = seconds => { clock.time += seconds * 1000 }
  // Everything sent so far, without the device that every event carries.
  const events = () => {
    metrics.flush()
    return sent.flatMap(batch => batch.events).map(({ device, ...event }) => {
      assert.equal(device, 'mobile')
      return event
    })
  }
  return { metrics, wait, sent, events, clock }
}

const open = section => ({ kind: 'section_open', section })
const time = (section, seconds) => ({ kind: 'section_time', section, duration_ms: seconds * 1000 })

test('eight seconds count for nothing; twelve give one open and twelve seconds', () => {
  const short = tracker()
  short.metrics.setSection('a')
  short.wait(8)
  short.metrics.setSection('b')
  assert.deepEqual(short.events(), [])

  const long = tracker()
  long.metrics.setSection('a')
  long.wait(12)
  long.metrics.setSection(null)
  assert.deepEqual(long.events(), [open('a'), time('a', 12)])
})

test('the boundary is ten seconds and checkpoints send only what is new', () => {
  const { metrics, wait, events } = tracker()
  metrics.setSection('a')
  wait(9.999)
  assert.deepEqual(events(), [])
  wait(0.001)
  assert.deepEqual(events(), [open('a'), time('a', 10)])
  wait(5)
  metrics.setSection('a')
  assert.deepEqual(events().slice(2), [time('a', 5)])
  assert.equal(events().length, 3, 'flushing again adds nothing')
})

test('leaving ends the visit; returning has to qualify again', () => {
  const { metrics, wait, events } = tracker()
  for (const key of ['a', 'b', 'a', 'b', 'a']) {
    metrics.setSection(key)
    wait(key === 'a' ? 11 : 6)
  }
  assert.deepEqual(events(), [open('a'), time('a', 11), open('a'), time('a', 11), open('a'), time('a', 11)])
})

test('hiding restarts an unqualified timer and pauses a qualified one', () => {
  const unqualified = tracker()
  unqualified.metrics.setSection('a')
  unqualified.wait(8)
  unqualified.metrics.setVisible(false)
  unqualified.wait(60)
  unqualified.metrics.setVisible(true)
  unqualified.wait(8)
  assert.deepEqual(unqualified.events(), [], 'the eight seconds before hiding are gone')
  unqualified.wait(4)
  assert.deepEqual(unqualified.events(), [open('a'), time('a', 12)])

  const qualified = tracker()
  qualified.metrics.setSection('a')
  qualified.wait(11)
  qualified.metrics.setVisible(false)
  qualified.metrics.setVisible(false)
  qualified.wait(60)
  qualified.metrics.setVisible(true)
  qualified.wait(3)
  qualified.metrics.setSection(null)
  assert.deepEqual(qualified.events(), [open('a'), time('a', 11), time('a', 3)])
})

test('a page opened in the background counts only once it is visible', () => {
  const { metrics, wait, events } = tracker({ visible: false })
  metrics.setSection('a')
  wait(60)
  assert.deepEqual(events(), [])
  metrics.setVisible(true)
  wait(10)
  assert.deepEqual(events(), [open('a'), time('a', 10)])
})

test('a sleeping device adds at most a minute, in deltas the database accepts', () => {
  const { metrics, wait, events } = tracker()
  metrics.setSection('a')
  wait(3600)
  assert.deepEqual(events(), [open('a'), time('a', 60)])
})

test('a stream failure is recorded at once, once per camera per page visit', () => {
  const { metrics, events } = tracker()
  metrics.pageView()
  metrics.setSection('a')
  assert.equal(metrics.streamError('a'), true)
  metrics.setSection('b')
  metrics.setSection('a')
  assert.equal(metrics.streamError('a'), false)
  assert.equal(metrics.streamError('b'), true)
  assert.deepEqual(events(), [{ kind: 'page_view' }, { kind: 'stream_error', section: 'a' }, { kind: 'stream_error', section: 'b' }])
})

test('batches and the queue are bounded', () => {
  const { metrics, sent } = tracker()
  for (let index = 0; index < 250; index++) metrics.streamError('camera-' + index)
  metrics.flush({ keepalive: true })
  assert.deepEqual(sent.map(batch => batch.events.length), [50, 50, 50, 50])
  assert.equal(sent[0].events[0].section, 'camera-50', 'the oldest are dropped')
  assert.deepEqual(sent[0].options, { keepalive: true })
})

test('a lost connection is retried; a refusal is dropped; nothing throws', async () => {
  for (const [error, retried] of [
    [{ code: 'network_error' }, true],
    [{ status: 503 }, true],
    [{ status: 400, code: '22023' }, false],
    [{ code: 'session_changed' }, false],
    [{ code: 'not_signed_in', status: 401 }, false]
  ]) {
    const attempts = []
    const { metrics } = tracker({
      send: events => {
        attempts.push(events)
        if (attempts.length === 1) throw error
      }
    })
    metrics.pageView()
    await metrics.flush()
    await metrics.flush()
    assert.equal(attempts.length, retried ? 2 : 1, JSON.stringify(error))
  }
})

test('an event being sent is not sent again by an overlapping flush', async () => {
  const attempts = []
  const { metrics } = tracker({ send: events => { attempts.push(events); return new Promise(() => {}) } })
  metrics.pageView()
  metrics.flush()
  metrics.flush({ keepalive: true })
  assert.equal(attempts.length, 1)
})

test('the section taking most of the screen wins; ties go to the selected camera', () => {
  const view = { top: 72, bottom: 872 }
  const target = (key, top, height) => ({ key, rect: { top, bottom: top + height } })
  const at = (targets, extra = {}) => visibleSection(targets, { ...view, ...extra })

  assert.equal(at([target(WEATHER_SECTION, 72, 500), target('a', 572, 400)]), WEATHER_SECTION)
  assert.equal(at([target(WEATHER_SECTION, -400, 500), target('a', 100, 400)]), 'a')
  const equal = [target('a', 80, 300), target('b', 390, 300)]
  assert.equal(at(equal), 'a')
  assert.equal(at(equal, { current: 'b' }), 'b')
  assert.equal(at(equal, { current: 'a', selected: 'b' }), 'b')
  assert.equal(at([target('a', 0, 300), target('b', 390, 300)], { selected: 'a' }), 'b', 'a selection mostly scrolled away does not win')
  assert.equal(at([target('a', -250, 300)]), null, 'under the header, only a sliver shows')
  assert.equal(at([target('a', 900, 300)]), null)
  assert.equal(at([target('windguru', -100, 2000)]), 'windguru', 'a card taller than the screen')
  assert.equal(at([]), null)
})

test('device category is coarse and no more', () => {
  const agent = (userAgent, maxTouchPoints = 0) => deviceCategory({ userAgent, maxTouchPoints })
  assert.equal(agent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'), 'mobile')
  assert.equal(agent('Mozilla/5.0 (Linux; Android 12) Chrome/120 Mobile Safari/537.36'), 'mobile')
  assert.equal(agent('Mozilla/5.0 (Linux; Android 12; SM-X700) Chrome/120 Safari/537.36'), 'tablet')
  assert.equal(agent('Mozilla/5.0 (iPad; CPU OS 18_0) Mobile/15E148'), 'tablet')
  assert.equal(agent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605', 5), 'tablet')
  assert.equal(agent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605'), 'desktop')
  assert.equal(deviceCategory(undefined), 'desktop')
})

test('cancelled switches and blocked autoplay are not stream failures', () => {
  for (const code of ['SOURCE_LOAD_ERROR', 'SOURCE_CHANGE_TIMEOUT']) assert.equal(isStreamFailure({ code }), true)
  assert.equal(isStreamFailure({ name: 'NotSupportedError' }), true)
  for (const error of [{ code: 'SOURCE_CHANGE_CANCELLED' }, { name: 'NotAllowedError' }, { name: 'AbortError' }, null]) {
    assert.equal(isStreamFailure(error), false)
  }
})
