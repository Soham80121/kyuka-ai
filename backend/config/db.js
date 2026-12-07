const dns = require("node:dns");
const mongoose = require("mongoose");

let connectionPromise;
let dnsConfigured = false;
let listenersAttached = false;

const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("disconnected", () => {
    connectionPromise = null;
  });
  mongoose.connection.on("error", () => {
    if (mongoose.connection.readyState !== 1) {
      connectionPromise = null;
    }
  });
};

const configureLocalDnsIfNeeded = () => {
  if (dnsConfigured) return;
  dnsConfigured = true;

  const customServers = process.env.DNS_SERVERS
    ? process.env.DNS_SERVERS.split(",").map((s) => s.trim()).filter(Boolean)
    : null;

  if (customServers && customServers.length > 0) {
    dns.setServers(customServers);
    return;
  }

  // On some Windows setups, Node's c-ares resolver defaults to 127.0.0.1 and
  // fails MongoDB Atlas SRV lookups (querySrv ECONNREFUSED). Only override in local dev.
  const isLocalDev = process.env.NODE_ENV !== "production" && !process.env.VERCEL;
  if (isLocalDev) {
    const currentServers = dns.getServers();
    const onlyLoopback =
      currentServers.length > 0 &&
      currentServers.every((ip) => ip === "127.0.0.1" || ip === "::1");
    if (onlyLoopback) {
      dns.setServers(["8.8.8.8", "8.8.4.4"]);
      console.warn(
        "Node DNS resolved to loopback only; using fallback DNS [8.8.8.8, 8.8.4.4] for local MongoDB Atlas SRV lookup."
      );
    }
  }
};

const connectDB = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is not configured.");
  }

  attachConnectionListeners();

  if (mongoose.connection.readyState === 1) return mongoose.connection;

  // Clear stale resolved/rejected promises if Mongoose is disconnected (e.g. thawed serverless container)
  if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
    connectionPromise = null;
  }

  configureLocalDnsIfNeeded();

  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(process.env.MONGO_URI, {
        serverSelectionTimeoutMS: 8000,
        connectTimeoutMS: 8000,
        socketTimeoutMS: 45000,
        maxPoolSize: process.env.VERCEL ? 5 : 10,
      })
      .then((connection) => {
        console.log("MongoDB Connected");
        return connection;
      })
      .catch((error) => {
        connectionPromise = null;
        if (error.code === "ECONNREFUSED" && error.syscall === "querySrv") {
          console.error(
            "MongoDB SRV DNS lookup failed. Check network access or set DNS_SERVERS in backend/.env."
          );
        } else {
          console.error("MongoDB connection failed:", error.message);
        }
        throw error;
      });
  }

  return connectionPromise;
};

module.exports = connectDB;
