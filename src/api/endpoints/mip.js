import { API_ENDPOINTS } from "constants/urls"
import { apiClient } from "../client"
import { getAuthHeaders, getRefreshHeaders } from "../client/authHeaders"

// A first open waits for the summary bot and Mitra's PUT: about 3 s locally, about 40 s at the backend's timeouts.
export const MIP_STORY_OPEN_TIMEOUT_MS = 60000

/**
 * The Mitra URL for the caller's report on a MIP (backend V4). The first call creates the Mitra session,
 * later calls reuse it. The URL holds the user's login tokens (access and refresh): use it at once, never store or
 * log it. The refresh token goes in `X-refresh-token` on this call only; without one the backend still answers, with
 * an empty `refToken` in the URL.
 * Rejects with the axios error: `error.response.status` and `error.response.data.code` tell why
 * (404 MIP_NOT_FOUND, 409 MIP_NOT_COMPLETED / STORY_NOT_AVAILABLE, 503 MITRA_UNAVAILABLE).
 * `signal` (optional AbortSignal) cancels the request.
 * @param {number|string} mipId
 * @param {AbortSignal} [signal]
 * @returns {Promise<string>}
 */
export const openMipStoryApi = async (mipId, signal) => {
  const headers = { ...getAuthHeaders(), ...getRefreshHeaders() }
  const response = await apiClient.post(
    API_ENDPOINTS.MIP_STORY_OPEN.replace("{mip_id}", encodeURIComponent(mipId)),
    null,
    { headers, timeout: MIP_STORY_OPEN_TIMEOUT_MS, signal }
  )
  const url = response?.data?.url
  // Only an http(s) address is ever navigated to or copied.
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
    throw new Error("MIP story open: no usable url in the response")
  }
  return url
}
