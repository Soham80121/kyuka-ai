const app = require("../backend/server");
const connectDB = require("../backend/config/db");
const initAdmin = require("../backend/utils/initAdmin");

const restoreApiUrl = (req) => {
  const parsed = new URL(req.url || "/", "http://localhost");
  if (!parsed.searchParams.has("__vercel_path")) return;

  const captured = parsed.searchParams.get("__vercel_path") || "";
  parsed.searchParams.delete("__vercel_path");

  const isRewrittenEntry =
    parsed.pathname === "/api/index" || parsed.pathname === "/api/index.js";

  const pathname = isRewrittenEntry
    ? captured.replace(/^\/+/, "")
      ? `/api/${captured.replace(/^\/+/, "")}`
      : "/api"
    : parsed.pathname;

  const search = parsed.searchParams.toString();
  req.url = search ? `${pathname}?${search}` : pathname;
};

module.exports = async (req, res) => {
  try {
    restoreApiUrl(req);
    await connectDB();
    await initAdmin();
    return app(req, res);
  } catch (error) {
    console.error("API initialization failed:", error);
    return res.status(503).json({ message: "Service temporarily unavailable." });
  }
};
