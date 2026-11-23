import { useEffect } from 'react'

const LOCK_ATTRIBUTE = 'data-rmg-action-locked'
const LOCK_MS = 650
const MAX_LOCK_MS = 30000

// A single delegated guard covers native buttons, shared buttons and form submits
// across every app route, including pages that render their own button markup.
export default function ActionClickGuard() {
  useEffect(() => {
    const locks = new WeakMap()
    const originalFetch = window.fetch
    let activeAction = null

    const release = (lock) => {
      if (lock.released) return
      lock.released = true
      window.clearTimeout(lock.maxTimer)
      window.clearTimeout(lock.releaseTimer)
      lock.node.removeAttribute(LOCK_ATTRIBUTE)
      if (lock.previousBusy === null) lock.node.removeAttribute('aria-busy')
      else lock.node.setAttribute('aria-busy', lock.previousBusy)
      locks.delete(lock.node)
      if (activeAction === lock) activeAction = null
    }

    const maybeRelease = (lock) => {
      if (lock.released || !lock.eventFinished || lock.pendingRequests > 0) return
      const wait = Math.max(0, lock.unlockAt - Date.now())
      lock.releaseTimer = window.setTimeout(() => release(lock), wait)
    }

    const lockNode = (node) => {
      const existing = locks.get(node)
      if (existing && !existing.released) return existing
      const lock = {
        node,
        pendingRequests: 0,
        eventFinished: false,
        unlockAt: Date.now() + LOCK_MS,
        previousBusy: node.getAttribute('aria-busy'),
        released: false,
        releaseTimer: 0,
        maxTimer: 0,
      }
      locks.set(node, lock)
      node.setAttribute(LOCK_ATTRIBUTE, 'true')
      node.setAttribute('aria-busy', 'true')
      lock.maxTimer = window.setTimeout(() => release(lock), MAX_LOCK_MS)
      activeAction = lock
      return lock
    }

    const isActionButton = (target) => target instanceof Element
      ? target.closest('button, [role="button"]')
      : null

    const onClickCapture = (event) => {
      const button = isActionButton(event.target)
      if (!button || button.hasAttribute('disabled') || button.hasAttribute('data-action-lock-ignore')) return
      const existing = locks.get(button)
      if (existing && !existing.released) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      lockNode(button)
    }

    const onSubmitCapture = (event) => {
      const form = event.target
      if (!(form instanceof HTMLFormElement) || form.hasAttribute('data-action-lock-ignore')) return
      const existing = locks.get(form)
      if (existing && !existing.released) {
        event.preventDefault()
        event.stopImmediatePropagation()
        return
      }
      lockNode(form)
    }

    const finishEvent = (event) => {
      const node = event.type === 'submit' ? event.target : isActionButton(event.target)
      const lock = node && locks.get(node)
      if (!lock || lock.released) return
      lock.eventFinished = true
      maybeRelease(lock)
    }

    const guardedFetch = function (...args) {
      const lock = activeAction && !activeAction.released ? activeAction : null
      if (!lock) return originalFetch.apply(this, args)
      lock.pendingRequests += 1
      return originalFetch.apply(this, args).finally(() => {
        lock.pendingRequests = Math.max(0, lock.pendingRequests - 1)
        maybeRelease(lock)
      })
    }

    window.fetch = guardedFetch
    document.addEventListener('click', onClickCapture, true)
    document.addEventListener('click', finishEvent)
    document.addEventListener('submit', onSubmitCapture, true)
    document.addEventListener('submit', finishEvent)

    return () => {
      document.removeEventListener('click', onClickCapture, true)
      document.removeEventListener('click', finishEvent)
      document.removeEventListener('submit', onSubmitCapture, true)
      document.removeEventListener('submit', finishEvent)
      if (window.fetch === guardedFetch) window.fetch = originalFetch
    }
  }, [])

  return null
}
