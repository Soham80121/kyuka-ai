const {
  Groq,
  APIConnectionTimeoutError,
  APIConnectionError,
  AuthenticationError,
  RateLimitError,
  NotFoundError,
} = require("groq-sdk");

const GROQ_MODEL = process.env.GROQ_MODEL || "qwen/qwen3.8-27b";

class GroqConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "GroqConfigError";
    this.statusCode = 503;
    this.code = "GROQ_API_KEY_MISSING";
  }
}

let cachedClient = null;
let cachedApiKey = null;

const getGroqClient = () => {
  const apiKey = String(process.env.GROQ_API_KEY || "").trim();
  if (!apiKey) {
    throw new GroqConfigError("AI service is not configured: GROQ_API_KEY is missing.");
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new Groq({
      apiKey,
      timeout: 30000,
      maxRetries: 1,
    });
    cachedApiKey = apiKey;
  }

  return cachedClient;
};

const mapGroqError = (error, contextLabel = "AI service") => {
  if (error instanceof GroqConfigError || error?.code === "GROQ_API_KEY_MISSING") {
    return { status: 503, message: error.message };
  }
  if (
    error instanceof AuthenticationError ||
    error?.status === 401 ||
    error?.error?.code === "invalid_api_key"
  ) {
    return {
      status: 502,
      message: "AI provider authentication failed. Check GROQ_API_KEY configuration.",
    };
  }
  if (
    error instanceof NotFoundError ||
    error?.status === 404 ||
    error?.error?.code === "model_not_found" ||
    error?.message?.includes("does not exist")
  ) {
    return { status: 404, message: "AI Model not found or unavailable." };
  }
  if (error instanceof RateLimitError || error?.status === 429) {
    return { status: 429, message: "Rate limit exceeded. Please try again later." };
  }
  if (error?.status === 413 || error?.error?.code === "rate_limit_exceeded") {
    return {
      status: 413,
      message: "AI request exceeded model token limits. Please narrow your query or try again shortly.",
    };
  }
  if (error instanceof APIConnectionTimeoutError || error?.code === "ETIMEDOUT") {
    return { status: 504, message: `${contextLabel} request timed out. Please try again.` };
  }
  if (error instanceof APIConnectionError) {
    return { status: 503, message: `Unable to reach ${contextLabel}. Please try again later.` };
  }

  const safeDetail =
    process.env.NODE_ENV === "production"
      ? "Upstream AI service error."
      : error?.message || "Unknown error";

  return {
    status: 500,
    message: `Failed to communicate with ${contextLabel}: ${safeDetail}`,
  };
};

module.exports = {
  GROQ_MODEL,
  GroqConfigError,
  getGroqClient,
  mapGroqError,
};
