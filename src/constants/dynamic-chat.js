/**
 * Chat message source identifiers
 * Used to distinguish between bot and user messages throughout chatHistory.
 */
export const CHAT_SOURCE = {
  BOT: "bot",
  USER: "user",
}

/**
 * Special / reserved updated_at IDs that are not real chat messages.
 * Used to skip or filter these entries in history processing.
 */
export const CHAT_SPECIAL_IDS = {
  INTRO_MSG: "intro_msg_id",
}

/**
 * Feedback types for chat messages
 */
export const FEEDBACK_TYPE = {
  THUMBS_UP: "thumbs_up",
  THUMBS_DOWN: "thumbs_down",
}

/**
 * Feedback payload default structures
 */
export const DESELECT_FEEDBACK_PAYLOAD = {
  thumbs_up: false,
  thumbs_down: false,
  comment: "",
}

export const FEEDBACK_PAYLOAD = {
  DESELECT: DESELECT_FEEDBACK_PAYLOAD,
}

/**
 * Chat source search type identifiers
 */
export const SOURCE_TYPE = {
  WEB_SEARCH: "web_search",
  KB_SEARCH: "kb_search",
}

/**
 * Default source logos
 */
export const DEFAULT_SOURCE_LOGO = "/assets/source_logo.svg"

/**
 * MIP tag on a chat in the sidebar.
 * Keys are the backend's tag values (chatsession API `mip_tag`, and the live
 * `extra_content.mip_indicator.tag`); the backend decides which MIP state shows which tag
 * (saathi-backend chatbot/services/mip/indicator.py). Each gives its translation key and
 * the text colour and background of the tag.
 * A tag not listed here, or null (no MIP, or a closed one), shows no tag.
 */
export const MIP_TAG_DISPLAY = {
  GENERATED: { labelKey: "mipGenerated", color: "#8a5a10", background: "#fdf6e8" },
  IN_PROGRESS: { labelKey: "mipInProgress", color: "#3a45ad", background: "#f4f5fe" },
  COMPLETED: { labelKey: "mipCompleted", color: "#427b4e", background: "#f2f9f4" },
  STORY_GENERATED: { labelKey: "mipStoryGenerated", color: "#572e91", background: "#f6f0fc" },
}

/**
 * MIP check-ins sent when a chat opens (saathi-backend BE-05).
 * The history API is always asked with ?mip_check_ins=socket: it then writes no check-in and says
 * whether one is due (`mip_check_in_due`) plus the chat's newest message id (`latest_message_id`).
 * When one is due the chat opens the WebSocket, whose authenticate queues the task that sends it,
 * then a top-level `mip_check_ins_done` frame ({source: "system", event, count}).
 * The composer stays held until that frame, or for at most MIP_CHECK_IN_PENDING_TIMEOUT_MS, so the
 * leader's first message comes after the check-in. That limit covers the whole check, from its start:
 * a chat restored from local storage first waits at most MIP_CHECK_IN_PROBE_TIMEOUT_MS for the one-row
 * "is one due?" check, and reloads its messages if the server has newer ones.
 */
export const MIP_CHECK_INS_PARAM = "mip_check_ins"
export const MIP_CHECK_INS_SOCKET = "socket"
export const MIP_CHECK_IN_DUE_KEY = "mip_check_in_due"
export const MIP_LATEST_MESSAGE_ID_KEY = "latest_message_id"
export const MIP_CHECK_INS_DONE_EVENT = "mip_check_ins_done"
export const MIP_CHECK_IN_PENDING_TIMEOUT_MS = 30000
export const MIP_CHECK_IN_PROBE_TIMEOUT_MS = 3000
// When the wait ends with count 0 although a check-in was due, another page's task holds the claim
// (a second tab, or this page reloaded during the wait) and saves it a few seconds later: the chat
// checks again after these delays and loads it.
export const MIP_CHECK_IN_RECOVERY_DELAYS_MS = [4000, 12000]

/**
 * The celebratory report (Mitra) in the chat (saathi-backend story_sync, V5). The report card is the bot row
 * whose extra_content has `mip_report: {mip_id}` next to `download` and `mip_ids`; one per MIP, changed in place
 * when the report is edited, followed by an "updated" line that repeats the downloads (`mip_report_update`).
 */
export const MIP_REPORT_KEY = "mip_report"
// The "report updated" line after the card repeats the new downloads: `mip_report_update: {mip_id}` + `download`.
export const MIP_REPORT_UPDATE_KEY = "mip_report_update"
// Before the card exists, the backend posts a plain status line ("your answers are saved", "your report is being
// prepared"): `mip_report_status: {mip_id, line}` + `mip_ids`. A message of its own, with its own id.
export const MIP_REPORT_STATUS_KEY = "mip_report_status"
export const MIP_CHECK_IN_KEY = "check_in"

/**
 * "Start a new chat" (saathi-backend suggest_new_chat): a bot message whose extra_content.action is
 * {type: "NEW_CHAT", label, carry_text} shows a button under its text (on the latest bot message only).
 * A tap opens a new chat with resetChat(), which reloads the page, so the request is kept in
 * sessionStorage under NEW_CHAT_CARRY_STORAGE_KEY ({session, text, at}) and sent once as the new chat's
 * first message. An entry older than NEW_CHAT_CARRY_MAX_AGE_MS, or for another chat, is dropped unsent.
 */
export const CHAT_ACTION_NEW_CHAT = "NEW_CHAT"
export const NEW_CHAT_CARRY_STORAGE_KEY = "__new_chat_carry"
export const NEW_CHAT_CARRY_MAX_AGE_MS = 120000
