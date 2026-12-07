import axios from "axios";

const MAX_GET_RETRIES = 2;
const RETRYABLE_STATUSES = new Set([408, 502, 503, 504]);

const isTransientGetError = (error) => {
  const config = error?.config;
  if (!config || String(config.method || "get").toLowerCase() !== "get") {
    return false;
  }
  if (axios.isCancel(error) || config.signal?.aborted) {
    return false;
  }
  const status = error.response?.status;
  if (!error.response) {
    // Network interruption or timeout during cold start
    return true;
  }
  return RETRYABLE_STATUSES.has(status);
};

const api = axios.create({
  // API routes are served from the same Vercel project in production.
  baseURL: import.meta.env.VITE_API_URL || "",
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("token");
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
      return Promise.reject(error);
    }

    const config = error?.config;
    if (config && isTransientGetError(error)) {
      const retryCount = config.__retryCount || 0;
      if (retryCount < MAX_GET_RETRIES) {
        config.__retryCount = retryCount + 1;
        const baseDelay = 600 * Math.pow(2, retryCount);
        const jitter = Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, baseDelay + jitter));
        return api(config);
      }
    }

    return Promise.reject(error);
  }
);

export default api;
