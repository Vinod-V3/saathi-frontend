// MitraLink (the celebratory-report link under a bot message): values shared by the component and, later, V18 and V20.

// `extra_content.redirect.action` sent by the backend (V20 / MK-3).
export const REDIRECT_ACTION = {
  START: "START",
  CONTINUE: "CONTINUE",
  EDIT: "EDIT",
}

// Translation key of the button label for each action.
export const ACTION_LABEL_KEYS = {
  [REDIRECT_ACTION.START]: "mitraLinkStart",
  [REDIRECT_ACTION.CONTINUE]: "mitraLinkContinue",
  [REDIRECT_ACTION.EDIT]: "mitraLinkEdit",
}

// What the link area shows. LOADING is the full-screen overlay.
export const MITRA_PHASE = {
  IDLE: "idle",
  LOADING: "loading",
  ERROR: "error",
  NOT_AVAILABLE: "notAvailable",
}

// Event names for the V18 Clarity hook (`trackMitraEvent`).
export const MITRA_EVENT = {
  TAP: "tap",
  REDIRECT: "redirect",
  FAILURE: "failure",
  RETRY: "retry",
  COPY: "copy",
  NOT_AVAILABLE: "not_available",
}

// 404 / 409 `code` values of the open-story endpoint (V4): the report can't be opened for this MIP, so there is no Retry.
// Any other failure (503 MITRA_UNAVAILABLE, 500, a code not listed here, no response) shows Retry and Copy link.
export const MIP_STORY_NOT_AVAILABLE_CODES = ["MIP_NOT_FOUND", "MIP_NOT_COMPLETED", "STORY_NOT_AVAILABLE"]

export const HTTP_UNAUTHORIZED = 401
