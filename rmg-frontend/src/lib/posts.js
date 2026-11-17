// The restaurant's updates for guests: offers and discounts, new dishes and news. A manager writes
// them; guests see the live ones on the menu page and get a notification for new ones.
// { id, kind: 'offer' | 'dish' | 'news', title, body, photo, dishId, percent, until: 'YYYY-MM-DD', hidden, at }

export const POST_KINDS = ['offer', 'dish', 'news']

import { dateToISO } from './dates'

const today = () => dateToISO(new Date())

export const isLive = (post, day = today()) => !post.hidden && (!post.until || post.until >= day)

// Live posts, newest first
export const livePosts = (settings) => (settings?.posts ?? []).filter((p) => isLive(p)).sort((a, b) => b.at - a.at)

// Which posts this phone has already been told about, per restaurant
const SEEN = (restaurant) => `rmg-seen-posts-${restaurant}`
export function unseenPosts(restaurant, posts) {
  try {
    const seen = new Set(JSON.parse(localStorage.getItem(SEEN(restaurant)) ?? '[]'))
    return posts.filter((p) => !seen.has(p.id))
  } catch {
    return []
  }
}
export function markSeen(restaurant, posts) {
  try {
    const seen = new Set(JSON.parse(localStorage.getItem(SEEN(restaurant)) ?? '[]'))
    posts.forEach((p) => seen.add(p.id))
    localStorage.setItem(SEEN(restaurant), JSON.stringify([...seen].slice(-200)))
  } catch {
    // Storage blocked: the guest may see the same notification again
  }
}
