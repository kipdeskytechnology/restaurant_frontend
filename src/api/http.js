// src/api/http.js
import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8001";

const http = axios.create({ baseURL, timeout: 20000 });

const accessToken = () =>
  localStorage.getItem("access_token") || sessionStorage.getItem("access_token");

const refreshToken = () =>
  localStorage.getItem("refresh_token") || sessionStorage.getItem("refresh_token");

function tokenStore() {
  return localStorage.getItem("refresh_token") ? localStorage : sessionStorage;
}

function clearTokens() {
  localStorage.removeItem("access_token");
  localStorage.removeItem("refresh_token");
  sessionStorage.removeItem("access_token");
  sessionStorage.removeItem("refresh_token");
}

async function syncAuthTokens(newAccess, newRefresh) {
  const mod = await import("../stores/auth");
  const auth = mod.useAuthStore();
  const remember = tokenStore() === localStorage;
  auth.setTokens(newAccess, newRefresh, remember);
}

async function clearAuthStoreTokens() {
  const mod = await import("../stores/auth");
  const auth = mod.useAuthStore();
  auth.clearTokens(); // clears storage + reactive state
}


// The session is over: clear it and go to the login page, coming back to
// this page afterwards. Before, tokens were cleared but the user stayed on a
// page whose requests all failed.
async function endSession() {
  clearTokens();
  await clearAuthStoreTokens();
  const { default: router } = await import("../router");
  const current = router.currentRoute.value;
  if (current?.name !== "login") {
    await router.replace({ name: "login", query: { redirect: current?.fullPath || "/" } });
  }
}

// Sign-in endpoints answer 401 for a wrong password; that is not an expired
// session, so don't try to refresh (it showed "No refresh token" instead of
// "Invalid credentials").
const NO_REFRESH = ["/auth/login", "/auth/forgot-password", "/auth/reset-password"];

let isRefreshing = false;
let queue = [];

function processQueue(error, token = null) {
  queue.forEach((p) => (error ? p.reject(error) : p.resolve(token)));
  queue = [];
}

http.interceptors.request.use((config) => {
  const token = accessToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

http.interceptors.response.use(
  (res) => res,
  async (err) => {
    const original = err.config;
    const status = err.response?.status;

    if (original?.url?.includes("/auth/refresh")) {
      await endSession();
      return Promise.reject(err);
    }

    if (NO_REFRESH.some((p) => original?.url?.includes(p))) {
      return Promise.reject(err);
    }

    if (status === 401 && !original?._retry) {
      original._retry = true;

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          queue.push({
            resolve: (token) => {
              original.headers = original.headers || {};
              original.headers.Authorization = `Bearer ${token}`;
              resolve(http(original));
            },
            reject,
          });
        });
      }

      isRefreshing = true;

      try {
        const rt = refreshToken();
        if (!rt) throw new Error("No refresh token");

        const r = await axios.post(`${baseURL}/auth/refresh`, { refresh_token: rt });

        const newAccess = r.data.access_token;
        const newRefresh = r.data.refresh_token;

        const store = tokenStore();
        store.setItem("access_token", newAccess);
        store.setItem("refresh_token", newRefresh);
        await syncAuthTokens(newAccess, newRefresh);
        
        http.defaults.headers.common.Authorization = `Bearer ${newAccess}`;
        processQueue(null, newAccess);


        original.headers = original.headers || {};
        original.headers.Authorization = `Bearer ${newAccess}`;
        return http(original);
      } catch (refreshErr) {
        processQueue(refreshErr, null);
        // No answer (offline, timeout): keep the session and let the page
        // show its error; the next request tries again. Any answer from the
        // server (401/403/...) or no refresh token means it is over.
        if (refreshErr?.request && !refreshErr?.response) {
          return Promise.reject(err);
        }
        await endSession();
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(err);
  }
);

export default http;
