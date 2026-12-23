/**
 * Helpers that decide where a MIP check-in message goes in the chat history.
 *
 * When a chat with a due check-in is opened, the backend sends the check-in over the WebSocket and
 * saves it before anything the leader types. Each leader message is "echoed" back by the backend
 * once saved; until then it has `received === false`. So the check-in belongs above any leader
 * message not echoed yet. The page blocks typing until the check-in arrives; these helpers keep the
 * order right if a message slips through (older backend, slow task), and never merge the check-in
 * into a bot reply that is still streaming.
 *
 * Message ids (`updated_at`): a message from the server has its database row id. A message created
 * in the browser (e.g. from a WebSocket frame) has a temporary id, Date.now(), until it is saved.
 */
import {
  CHAT_SOURCE,
  MIP_CHECK_IN_KEY,
  MIP_REPORT_KEY,
  MIP_REPORT_STATUS_KEY,
  MIP_REPORT_UPDATE_KEY,
} from "../constants/dynamic-chat"

// Temporary browser ids (Date.now()) are above this; database row ids are far below it.
export const CLIENT_ID_MIN = 1e12

// How many of the chat's last messages are checked for a check-in received twice on the WebSocket.
const DUPLICATE_LOOKBACK = 3

const everyMessage = () => true

// True for a database row id, false for a temporary browser id.
export const isDbId = id => Number.isInteger(id) && id > 0 && id < CLIENT_ID_MIN

/** Highest database row id among this chat's messages (0 if none). */
export function newestDbId(history, belongsToFlow = everyMessage) {
  return (Array.isArray(history) ? history : []).reduce(
    (max, msg) => (belongsToFlow(msg) && isDbId(msg?.updated_at) && msg.updated_at > max ? msg.updated_at : max),
    0
  )
}

const squash = text => (typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "")

/**
 * The database row of the bot reply that just finished streaming, among the rows of a history answer
 * (`rows`, as the server sends them). Only bot rows newer than `shownUpToId` (the newest row id on screen
 * when the reply began) and not already on screen (`shownIds`) are candidates, because the reply is saved
 * after what was shown. Check-ins, the report card, its "updated" line (`mip_report_update`) and the report status lines (`mip_report_status`) are left out: they are separate messages, each with its own id. Of the candidates the newest
 * row whose text equals `text` wins (the translated text first, as the chat shows it); without a match,
 * the newest candidate. null when there is none: the reply keeps its temporary id.
 */
export function findReplyRow(rows, { text, shownUpToId = 0, shownIds = new Set() } = {}) {
  const wanted = squash(text)
  const candidates = (Array.isArray(rows) ? rows : []).filter(row => {
    if (!(row?.sender?.id === 1 || row?.role === CHAT_SOURCE.BOT)) return false
    if (!isDbId(row.id) || row.id <= shownUpToId || shownIds.has(row.id)) return false
    const extra = row.other_params?.extra_content
    if (!extra || typeof extra !== "object") return true
    return !(
      MIP_CHECK_IN_KEY in extra ||
      MIP_REPORT_KEY in extra ||
      MIP_REPORT_UPDATE_KEY in extra ||
      MIP_REPORT_STATUS_KEY in extra
    )
  })
  const newest = list => list.reduce((best, row) => (!best || row.id > best.id ? row : best), null)
  const sameText = wanted && candidates.filter(row => squash(row.translated_message) === wanted || squash(row.message) === wanted)
  return newest(sameText && sameText.length ? sameText : candidates)
}

/** True for an http(s) URL: the only kind a download fallback link may open. */
export function isHttpUrl(value) {
  if (typeof value !== "string") return false
  try {
    const { protocol } = new URL(value)
    return protocol === "http:" || protocol === "https:"
  } catch {
    return false
  }
}

// Same check-in by content: bot message, same text, check-in type and MIPs. Only used for messages
// with a temporary id, which have no row id to compare yet.
const sameCheckIn = (a, b) =>
  a?.source === CHAT_SOURCE.BOT &&
  a?.msg === b?.msg &&
  a?.extra_content?.check_in === b?.extra_content?.check_in &&
  JSON.stringify(a?.extra_content?.mip_ids ?? []) === JSON.stringify(b?.extra_content?.mip_ids ?? [])

/**
 * Returns a copy of `history` with `checkIn` added: above the leader messages at the end of the chat
 * that are not echoed yet, otherwise at the very end.
 * `belongsToFlow(msg)` says which messages belong to this chat (the history holds other flows too).
 *
 * Returns `history` itself (unchanged) when the check-in is already shown:
 * - it has a row id: a message in the chat has the same id, wherever it is;
 * - it has a temporary id (just came on the WebSocket): one of the last few messages is the same
 *   check-in and arrived during this visit, i.e. it has a temporary id or a row id above
 *   `shownUpToId` (the newest row id on screen before the page started waiting for the check-in).
 * An older message with the same text is a previous check-in (e.g. last week's, not answered), so
 * the new one is still added. Different row ids always mean different check-ins.
 */
export function placeCheckIn(history, checkIn, belongsToFlow = everyMessage, shownUpToId = 0) {
  const list = Array.isArray(history) ? history : []
  const chatMessages = list.filter(belongsToFlow)
  if (isDbId(checkIn?.updated_at)) {
    if (chatMessages.some(msg => msg?.updated_at === checkIn.updated_at)) return list
  } else {
    const cameInThisVisit = msg => !(isDbId(msg?.updated_at) && msg.updated_at <= shownUpToId)
    if (chatMessages.slice(-DUPLICATE_LOOKBACK).some(msg => cameInThisVisit(msg) && sameCheckIn(msg, checkIn))) return list
  }

  // Step back over this chat's leader messages at the end that are not echoed yet.
  let insertAt = list.length
  for (let i = list.length - 1; i >= 0; i--) {
    const msg = list[i]
    if (!belongsToFlow(msg)) continue
    if (msg?.source === CHAT_SOURCE.USER && msg?.received === false) {
      insertAt = i
      continue
    }
    break
  }
  return [...list.slice(0, insertAt), checkIn, ...list.slice(insertAt)]
}

const isCheckIn = msg => !!msg?.extra_content?.check_in

// Fields the leader can change on a message already on screen (👍/👎 in MessageActionBar, FeedbackModal).
const FEEDBACK_FIELDS = ["thumbs_up", "thumbs_down"]

/**
 * Replaces this chat's messages with a fresh copy from the server. Returns the new history, or null
 * to keep what is on screen.
 * - `before`: the history when the request was sent; `current`: the history now.
 * - Other flows' messages, and those `keepInChat` keeps (e.g. the intro), stay as they are.
 *
 * Messages that changed on screen while the request was in flight:
 * - Same row id as a server message: it is that message, edited (the leader gave 👍/👎) or just
 *   given its row id. The server copy is used, in its place, with the leader's 👍/👎 copied onto it
 *   (the server's answer may be older than the feedback).
 * - A check-in that arrived on the WebSocket: added again with placeCheckIn, which skips it if the
 *   server already returned it.
 * - Anything else (the leader sent a message, a reply came): returns null, because replacing would
 *   lose or duplicate it.
 * Also returns null when the server returned no messages.
 *
 * Leader messages the server has not returned yet (not saved, or saved just after its answer) are kept
 * at the end of the chat. `received` can't tell which ones: one echo marks every waiting message with the
 * same text, and a message whose save failed is echoed too. So a message with a temporary id counts as
 * saved only if the server returned a new row with its text (text is all they share; each row counts once).
 * Returns null when that gives no safe answer:
 * - a message not echoed yet has such a row: it may be its own, or the same text from another device;
 * - another message comes after the unsaved one, so its place among the server's messages is unknown.
 */
export function replaceChatMessages({ before, current, serverMessages, belongsToFlow = everyMessage, keepInChat = () => false, shownUpToId = 0 }) {
  if (!Array.isArray(serverMessages) || serverMessages.length === 0) return null
  const list = Array.isArray(current) ? current : []
  const earlier = new Set(Array.isArray(before) ? before : [])
  const serverIds = new Set(serverMessages.map(msg => msg?.updated_at).filter(isDbId))
  // This chat's messages that are new or changed since the request was sent. Compared by object, so
  // an edit (a new object for the same message) counts as changed.
  const changed = list.filter(msg => belongsToFlow(msg) && !keepInChat(msg) && !earlier.has(msg))
  // Changed messages the server also returned: edits of existing messages, not new ones.
  const edited = new Map(changed.filter(msg => serverIds.has(msg?.updated_at)).map(msg => [msg.updated_at, msg]))
  // Messages that are really new.
  const arrived = changed.filter(msg => !edited.has(msg?.updated_at))
  if (arrived.some(msg => !isCheckIn(msg))) return null

  // This chat's leader messages that the server has not returned.
  const chatMessages = list.filter(msg => belongsToFlow(msg) && !keepInChat(msg))
  const shownIds = new Set(chatMessages.map(msg => msg?.updated_at).filter(isDbId))
  const newRowTexts = serverMessages.filter(msg => msg?.source === CHAT_SOURCE.USER && !shownIds.has(msg?.updated_at)).map(msg => msg.msg)
  const unsaved = []
  for (const msg of chatMessages) {
    if (msg?.source !== CHAT_SOURCE.USER || isDbId(msg.updated_at)) continue
    const row = newRowTexts.indexOf(msg.msg)
    if (row === -1) unsaved.push(msg)
    else if (msg.received === false) return null
    else newRowTexts.splice(row, 1)
  }
  const firstUnsaved = chatMessages.length - unsaved.length
  if (unsaved.some((msg, i) => msg !== chatMessages[firstUnsaved + i])) return null

  // A live reply on screen has its row id and the chips/sources from its frame; a streamed reply's row
  // doesn't store them, so they are kept when the server copy has none.
  const shownById = new Map(chatMessages.filter(msg => isDbId(msg?.updated_at)).map(msg => [msg.updated_at, msg]))
  const withLiveExtra = msg => {
    const shown = shownById.get(msg?.updated_at)
    return shown?.extra_content && msg?.extra_content == null ? { ...msg, extra_content: shown.extra_content } : msg
  }
  // The server copy, with the leader's 👍/👎 when the message was edited on screen.
  const withFeedback = serverMsg => {
    const msg = withLiveExtra(serverMsg)
    const local = edited.get(msg?.updated_at)
    if (!local) return msg
    const feedback = Object.fromEntries(FEEDBACK_FIELDS.filter(field => field in local).map(field => [field, local[field]]))
    return { ...msg, ...feedback }
  }
  let next = [...list.filter(msg => !belongsToFlow(msg) || keepInChat(msg)), ...serverMessages.map(withFeedback)]
  for (const checkIn of arrived) next = placeCheckIn(next, checkIn, belongsToFlow, shownUpToId)
  // Added last, so check-ins stay above them and placeCheckIn's duplicate check doesn't see them.
  return [...next, ...unsaved]
}
