// What an active member does on /caparica: which section is on screen, for how
// long, and which streams failed. Events go to record_member_event; the limits
// match supabase/migrations/20261228000000_member_events.sql.

// Not a possible camera anchor.
export const WEATHER_SECTION = ':weather'
export const QUALIFY_MS = 10000
export const FLUSH_INTERVAL_MS = 15000

const MAX_DELTA_MS = 60000
// More than this between two readings means the device slept.
const MAX_GAP_MS = 60000
const BATCH_SIZE = 50
const QUEUE_LIMIT = 200
// Share of a section (or of the screen, if smaller) that must show.
const MIN_VISIBLE_SHARE = 0.25

export function deviceCategory (navigator) {
  const agent = (navigator && navigator.userAgent) || ''
  // iPadOS announces itself as a Mac.
  if (/iPad|Tablet|Android(?!.*Mobi)/i.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return 'tablet'
  return /Mobi|iPhone|iPod|Android/i.test(agent) ? 'mobile' : 'desktop'
}

// The one section that takes most of the screen between top and bottom. On a
// tie the selected one wins, then the one already being timed.
export function visibleSection (targets, { top, bottom, selected = null, current = null }) {
  const shown = []
  for (const { key, rect } of targets) {
    const height = Math.min(rect.bottom, bottom) - Math.max(rect.top, top)
    const needed = Math.min(rect.bottom - rect.top, bottom - top) * MIN_VISIBLE_SHARE
    if (height > 0 && height >= needed) shown.push({ key, height })
  }
  if (!shown.length) return null
  const largest = Math.max(...shown.map(item => item.height))
  const tied = shown.filter(item => item.height >= largest - 1)
  const found = tied.find(item => item.key === selected) || tied.find(item => item.key === current)
  return (found || tied[0]).key
}

// Failures of the stream itself, not cancelled switches or blocked autoplay.
export function isStreamFailure (error) {
  return !!error && (error.code === 'SOURCE_LOAD_ERROR' || error.code === 'SOURCE_CHANGE_TIMEOUT' || error.name === 'NotSupportedError')
}

// One instance per page visit and member. send(events, options) may fail;
// nothing here throws or waits for it.
export function createMemberMetrics ({ send, device, now = () => Date.now(), visible = true }) {
  let queue = []
  let section = null
  let since = null
  let elapsed = 0
  let reported = 0
  let qualified = false
  const failed = new Set()

  const trim = () => {
    if (queue.length > QUEUE_LIMIT) queue = queue.slice(-QUEUE_LIMIT)
  }
  const push = event => {
    queue.push({ ...event, device })
    trim()
  }

  function startTimer () {
    since = section !== null && visible ? now() : null
  }

  // Time counts from the first second, but is only reported once the visit
  // has lasted long enough to count.
  function accrue () {
    if (since === null) return
    const time = now()
    elapsed += Math.min(Math.max(0, time - since), MAX_GAP_MS)
    since = time
    if (!qualified) {
      if (elapsed < QUALIFY_MS) return
      qualified = true
      push({ kind: 'section_open', section })
    }
    let delta = Math.floor(elapsed - reported)
    reported += delta
    while (delta > 0) {
      const duration = Math.min(delta, MAX_DELTA_MS)
      push({ kind: 'section_time', section, duration_ms: duration })
      delta -= duration
    }
  }

  function reset () {
    elapsed = 0
    reported = 0
    qualified = false
  }

  return {
    get section () {
      return section
    },

    pageView () {
      push({ kind: 'page_view' })
    },

    setSection (key) {
      if (key === section) return
      accrue()
      section = key
      reset()
      startTimer()
    },

    setVisible (value) {
      if (value === visible) return
      if (value) {
        visible = true
        startTimer()
        return
      }
      accrue()
      visible = false
      since = null
      if (!qualified) reset()
    },

    streamError (key) {
      if (failed.has(key)) return false
      failed.add(key)
      push({ kind: 'stream_error', section: key })
      return true
    },

    // Events leave the queue as they are sent, so hide, page exit and teardown
    // can all call this without sending anything twice.
    flush (options = {}) {
      accrue()
      const sends = []
      while (queue.length) {
        const batch = queue.splice(0, BATCH_SIZE)
        sends.push(new Promise(resolve => resolve(send(batch, options))).catch(error => {
          // Only a lost connection or a server fault is worth another try. The
          // database's rate limit also answers 500, and passes within a minute.
          if (error && (error.code === 'network_error' || error.status >= 500)) {
            queue = batch.concat(queue)
            trim()
          }
        }))
      }
      return Promise.all(sends)
    }
  }
}
