import axios from "axios"
import { createPortal } from "react-dom"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { useNavigate } from "react-router-dom"
import { useTranslation } from "react-i18next"
import { BiLoader } from "react-icons/bi"
import { FiExternalLink } from "react-icons/fi"
import { openMipStoryApi } from "api/endpoints/mip"
import { showNotification, showOfflineNotification } from "components/ToastMessage/TotastMessage"
import {
  ACTION_LABEL_KEYS,
  HTTP_UNAUTHORIZED,
  MIP_STORY_NOT_AVAILABLE_CODES,
  MITRA_EVENT,
  MITRA_PHASE,
  REDIRECT_ACTION,
} from "constants/mitraLink"
import ROUTES from "../../url"

/**
 * MitraLink: the always-visible link under a bot message with `extra_content.redirect = {mip_id, provider, action}`
 * (the celebratory report in Mitra). A tap shows a loader, asks the backend (V4) for a fresh Mitra URL and goes
 * there in the same tab. Failures show Retry and Copy link. The URL holds the user's login token: it lives only in
 * a local variable (or the last-resort copy field), is never stored and never logged.
 */

const CLIPBOARD_MIME = "text/plain"
const TOAST_AUTO_CLOSE_MS = 3000

// V18 hook: send the Clarity event here, e.g. window.clarity?.("event", `mitra_${name}`).
// Names: MITRA_EVENT.
const trackMitraEvent = () => {}

// One redirect at a time for the whole chat: a second tap, on this or another link, does nothing.
let redirectBusy = false
const busyListeners = new Set()
const setRedirectBusy = (value) => {
  redirectBusy = value
  busyListeners.forEach((listener) => listener())
}
const subscribeBusy = (listener) => {
  busyListeners.add(listener)
  return () => busyListeners.delete(listener)
}
const getRedirectBusy = () => redirectBusy

const logFailure = (error) => {
  // Status and code only: the axios error also holds the request headers (the login token).
  console.error("[MitraLink] open story failed:", error?.response?.status ?? error?.code ?? "no response", error?.response?.data?.code)
}

const writeText = async (text) => {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

const execCopy = (text) => {
  let field
  try {
    field = document.createElement("textarea")
    field.value = text
    field.setAttribute("readonly", "")
    field.style.position = "fixed"
    field.style.opacity = "0"
    document.body.appendChild(field)
    field.select()
    field.setSelectionRange(0, text.length)
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    // Also when select() or execCommand throws: never leave the hidden field (it holds the URL) in the page.
    field?.remove()
  }
}

/**
 * Fetch a fresh URL and put it on the clipboard. Tried in order, so every browser is covered:
 * 1. clipboard.write with a promise inside the tap (Chrome, Edge, Safari, Firefox 127+: the tap's permission lasts while the URL loads)
 * 2. clipboard.writeText once the URL is here  3. execCommand("copy")  4. give up and return the URL to show for manual copy.
 * Mitra is called once: the first step's promise is reused by the later ones.
 * @returns {Promise<{copied: boolean, url?: string}>} rejects when the URL could not be fetched
 */
const copyFreshLink = async (mipId, signal) => {
  const urlPromise = openMipStoryApi(mipId, signal)
  urlPromise.catch(() => {})
  if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
    try {
      const item = new ClipboardItem({ [CLIPBOARD_MIME]: urlPromise.then((url) => new Blob([url], { type: CLIPBOARD_MIME })) })
      await navigator.clipboard.write([item])
      return { copied: true }
    } catch {
      // Fall through: either the URL failed (the next line rethrows it) or the browser refused the write.
    }
  }
  const url = await urlPromise
  if (navigator.clipboard?.writeText && (await writeText(url))) return { copied: true }
  if (execCopy(url)) return { copied: true }
  return { copied: false, url }
}

const STYLES = {
  wrapper: { marginTop: "8px", marginLeft: "44px" },
  icon: { fontSize: "14px" },
  notice: { margin: "6px 0 0", fontSize: "13px", color: "#3b3939", maxWidth: "420px" },
  noticeError: { margin: "6px 0 0", fontSize: "13px", color: "#dc2626", maxWidth: "420px" },
  noticeBox: { scrollMarginBottom: "16px" },
  actions: { display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" },
  manualField: { marginTop: "6px", width: "100%", maxWidth: "420px", fontSize: "12px", padding: "6px 8px", border: "1px solid #cbd5e1", borderRadius: "6px" },
  overlay: { position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0, 0, 0, 0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: "16px" },
  card: { background: "#fff", borderRadius: "12px", padding: "24px 28px", maxWidth: "340px", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", boxShadow: "0 4px 16px rgba(0,0,0,0.25)" },
  loaderText: { margin: "12px 0 0", fontSize: "15px", color: "#3b3939" },
}

const MitraLink = ({ redirect }) => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const busy = useSyncExternalStore(subscribeBusy, getRedirectBusy)
  const [phase, setPhase] = useState(MITRA_PHASE.IDLE)
  const [copying, setCopying] = useState(false)
  const [manualUrl, setManualUrl] = useState("")
  const mountedRef = useRef(false)
  const holdsLockRef = useRef(false)
  const controllerRef = useRef(null)
  const manualFieldRef = useRef(null)
  const noticeRef = useRef(null)
  const mipId = redirect?.mip_id

  const releaseLock = () => {
    if (holdsLockRef.current) {
      holdsLockRef.current = false
      setRedirectBusy(false)
    }
  }

  useEffect(() => {
    mountedRef.current = true
    // Back from Mitra can restore this page from the back-forward cache with the loader still up.
    const onPageShow = (event) => {
      if (!event.persisted) return
      controllerRef.current?.abort()
      holdsLockRef.current = false
      setRedirectBusy(false)
      setPhase(MITRA_PHASE.IDLE)
      setCopying(false)
      setManualUrl("")
    }
    window.addEventListener("pageshow", onPageShow)
    return () => {
      mountedRef.current = false
      window.removeEventListener("pageshow", onPageShow)
      // Leaving the chat (or closing it) during the loader counts as "Later": cancel, and never navigate afterwards.
      controllerRef.current?.abort()
      releaseLock()
    }
  }, [])

  useEffect(() => {
    if (manualUrl) manualFieldRef.current?.select()
  }, [manualUrl])

  // The notice grows below the message: bring Retry and Copy link into view, above the input bar.
  useEffect(() => {
    if (phase === MITRA_PHASE.ERROR || phase === MITRA_PHASE.NOT_AVAILABLE) noticeRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })
  }, [phase, manualUrl])

  const goHome = () => navigate(ROUTES.SHIKSHALOKAM_HOME_PAGE, { replace: true })

  const start = async (eventName) => {
    if (redirectBusy || copying) return
    if (!navigator.onLine) {
      showOfflineNotification()
      return
    }
    trackMitraEvent(eventName)
    setRedirectBusy(true)
    holdsLockRef.current = true
    setManualUrl("")
    setPhase(MITRA_PHASE.LOADING)
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const url = await openMipStoryApi(mipId, controller.signal)
      if (!mountedRef.current) return
      trackMitraEvent(MITRA_EVENT.REDIRECT)
      // The lock stays held while the browser leaves the page.
      window.location.assign(url)
    } catch (error) {
      if (axios.isCancel(error) || !mountedRef.current) return
      releaseLock()
      logFailure(error)
      const status = error?.response?.status
      const code = error?.response?.data?.code
      if (status === HTTP_UNAUTHORIZED) {
        goHome()
      } else if (MIP_STORY_NOT_AVAILABLE_CODES.includes(code)) {
        trackMitraEvent(MITRA_EVENT.NOT_AVAILABLE)
        setPhase(MITRA_PHASE.NOT_AVAILABLE)
      } else {
        trackMitraEvent(MITRA_EVENT.FAILURE)
        setPhase(MITRA_PHASE.ERROR)
      }
    }
  }

  const copyLink = async () => {
    if (redirectBusy || copying) return
    if (!navigator.onLine) {
      showOfflineNotification()
      return
    }
    trackMitraEvent(MITRA_EVENT.COPY)
    setCopying(true)
    setManualUrl("")
    const controller = new AbortController()
    controllerRef.current = controller
    try {
      const result = await copyFreshLink(mipId, controller.signal)
      if (!mountedRef.current) return
      if (result.copied) {
        showNotification({ message: t("mitraLinkCopied"), type: "success", options: { autoClose: TOAST_AUTO_CLOSE_MS } })
      } else {
        setManualUrl(result.url)
        showNotification({ message: t("copyFailed"), type: "error", options: { autoClose: TOAST_AUTO_CLOSE_MS } })
      }
    } catch (error) {
      if (axios.isCancel(error) || !mountedRef.current) return
      logFailure(error)
      if (error?.response?.status === HTTP_UNAUTHORIZED) {
        goHome()
        return
      }
      showNotification({ message: t("copyFailed"), type: "error", options: { autoClose: TOAST_AUTO_CLOSE_MS } })
    } finally {
      if (mountedRef.current) setCopying(false)
    }
  }

  // The render point already requires a mip_id; this keeps a bad message from ever calling /api/mip/null/.
  if (mipId === undefined || mipId === null || mipId === "") return null

  const locked = busy || copying
  const label = t(ACTION_LABEL_KEYS[redirect?.action] || ACTION_LABEL_KEYS[REDIRECT_ACTION.START])

  return (
    <div style={STYLES.wrapper}>
      <button type="button" className="chat-message-action-btn" disabled={locked} onClick={() => start(MITRA_EVENT.TAP)}>
        <FiExternalLink aria-hidden="true" style={STYLES.icon} />
        <span>{label}</span>
      </button>
      <div ref={noticeRef} style={STYLES.noticeBox}>
        {phase === MITRA_PHASE.NOT_AVAILABLE && (
          <p role="status" style={STYLES.notice}>
            {t("mitraNotAvailable")}
          </p>
        )}
        {phase === MITRA_PHASE.ERROR && (
          <div role="alert">
            <p style={STYLES.noticeError}>{t("mitraUnavailable")}</p>
            <div style={STYLES.actions}>
              <button type="button" className="chat-message-action-btn" disabled={locked} onClick={() => start(MITRA_EVENT.RETRY)}>
                {t("mitraRetry")}
              </button>
              <button type="button" className="chat-message-action-btn" disabled={locked} onClick={copyLink}>
                {t("mitraCopyLink")}
              </button>
            </div>
            {manualUrl ? (
              <input
                ref={manualFieldRef}
                readOnly
                value={manualUrl}
                aria-label={t("mitraCopyLink")}
                onFocus={(event) => event.target.select()}
                style={STYLES.manualField}
              />
            ) : null}
          </div>
        )}
      </div>
      {phase === MITRA_PHASE.LOADING &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            style={STYLES.overlay}
          >
            <div style={STYLES.card}>
              <BiLoader className="loader-rotate-loader loader-icon" />
              <p style={STYLES.loaderText}>{t("mitraLoader")}</p>
            </div>
          </div>,
          document.body
        )}
    </div>
  )
}

export default MitraLink
