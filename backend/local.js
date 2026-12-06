const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, ".env"), quiet: true });

const app = require("./server");
const connectDB = require("./config/db");
const initAdmin = require("./utils/initAdmin");

const port = Number(process.env.PORT) || 5000;
let serverInstance = null;
let isStarting = false;

const validateStartupConfig = () => {
  const missingRequired = [];
  if (!process.env.MONGO_URI) missingRequired.push("MONGO_URI");
  if (!process.env.JWT_SECRET) missingRequired.push("JWT_SECRET");

  if (missingRequired.length > 0) {
    throw new Error(
      `Missing required environment variable(s): ${missingRequired.join(", ")}. Check backend/.env.`
    );
  }

  if (!process.env.GROQ_API_KEY) {
    console.warn("Startup notice - GROQ_API_KEY is missing (AI features disabled).");
  }

  const storageMode = process.env.BLOB_READ_WRITE_TOKEN ? "Vercel Blob" : "local (backend/uploads)";
  console.log(`Policy storage mode: ${storageMode}`);
};

const startServer = async () => {
  if (serverInstance || isStarting) return serverInstance;
  isStarting = true;

  try {
    validateStartupConfig();
    await connectDB();
    await initAdmin();

    serverInstance = await new Promise((resolve, reject) => {
      const server = app.listen(port, () => {
        console.log(`Kyuka AI API running on http://localhost:${port}`);
        resolve(server);
      });
      server.on("error", (err) => {
        if (err.code === "EADDRINUSE") {
          console.error(`Port ${port} is already in use.`);
        }
        reject(err);
      });
    });

    return serverInstance;
  } catch (error) {
    console.error("Failed to start Kyuka AI API:", error.message || error);
    process.exitCode = 1;
    return null;
  } finally {
    isStarting = false;
  }
};

const shutdown = (signal) => {
  console.log(`Received ${signal}, shutting down Kyuka AI API...`);
  if (serverInstance) {
    serverInstance.close(() => process.exit(0));
  } else {
    process.exit(0);
  }
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
