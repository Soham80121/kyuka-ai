const fs = require("node:fs");
const path = require("node:path");
const { Readable } = require("node:stream");
const Policy = require("../models/Policy");
const Notification = require("../models/Notification");
const mongoose = require("mongoose");

const getBlobSdk = async () => import("@vercel/blob");
const LEGACY_UPLOADS_DIR = path.resolve(__dirname, "../uploads");

const ensureDOMMatrixPolyfill = () => {
  if (typeof globalThis.DOMMatrix !== "undefined") return;
  globalThis.DOMMatrix = class DOMMatrix {
    constructor(init) {
      const values = Array.isArray(init) ? init : [1, 0, 0, 1, 0, 0];
      this.a = values[0] ?? 1;
      this.b = values[1] ?? 0;
      this.c = values[2] ?? 0;
      this.d = values[3] ?? 1;
      this.e = values[4] ?? 0;
      this.f = values[5] ?? 0;
    }
  };
};

const extractPdfText = async (buffer) => {
  ensureDOMMatrixPolyfill();
  const { PDFParse } = require("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return result.text || "";
  } finally {
    await parser.destroy();
  }
};

const resolveLegacyLocalFile = (filePath) => {
  if (!filePath) return null;
  const normalized = String(filePath).replace(/\\/g, "/");
  const filename = path.posix.basename(normalized);
  if (!filename || filename === "." || filename === "..") return null;
  const candidate = path.resolve(LEGACY_UPLOADS_DIR, filename);
  if (!candidate.startsWith(LEGACY_UPLOADS_DIR + path.sep)) return null;
  return fs.existsSync(candidate) ? candidate : null;
};

// Get all policies
exports.getPolicies = async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({ message: "Database connection is unavailable." });
    }
    const policies = await Policy.find().select("-textContent").sort({ uploadedAt: -1 });
    return res.json(policies);
  } catch (error) {
    return res.status(500).json({ message: error.message });
  }
};

const canUseLocalStorage = () => !process.env.VERCEL && process.env.NODE_ENV !== "production";

// Upload policy PDF (Vercel Blob when configured, or local backend/uploads in local dev)
exports.uploadPolicy = async (req, res) => {
  let uploadedBlob;
  let localSavedPath;
  try {
    if (!req.file) return res.status(400).json({ message: "Please upload a PDF file (maximum 4 MB)." });

    const title = String(req.body.title || "").trim();
    if (!title) return res.status(400).json({ message: "Please provide a title." });
    if (req.file.buffer.subarray(0, 5).toString() !== "%PDF-") {
      return res.status(400).json({ message: "The uploaded file is not a valid PDF." });
    }

    const useBlob = Boolean(process.env.BLOB_READ_WRITE_TOKEN);
    if (!useBlob && !canUseLocalStorage()) {
      return res.status(503).json({ message: "File storage is not configured on this deployment." });
    }

    const pdfText = await extractPdfText(req.file.buffer);

    let storedFilePath;
    let storedBlobPathname = null;

    if (useBlob) {
      const { put } = await getBlobSdk();
      const safeName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
      uploadedBlob = await put(`policies/${Date.now()}-${safeName}`, req.file.buffer, {
        access: "private",
        contentType: "application/pdf",
        addRandomSuffix: true,
      });
      storedFilePath = uploadedBlob.pathname;
      storedBlobPathname = uploadedBlob.pathname;
    } else {
      fs.mkdirSync(LEGACY_UPLOADS_DIR, { recursive: true });
      const ext = path.extname(req.file.originalname || "").toLowerCase() === ".pdf" ? ".pdf" : ".pdf";
      const localFilename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
      localSavedPath = path.join(LEGACY_UPLOADS_DIR, localFilename);
      fs.writeFileSync(localSavedPath, req.file.buffer);
      storedFilePath = path.join("uploads", localFilename);
    }

    const newPolicy = await Policy.create({
      title,
      filename: req.file.originalname,
      filePath: storedFilePath,
      blobPathname: storedBlobPathname,
      textContent: pdfText,
    });

    await Notification.create({
      userId: req.user.id,
      title: "HR Policy Uploaded",
      message: `The policy "${title}" has been uploaded successfully.`,
      type: "success",
    });

    const { textContent, ...policyWithoutText } = newPolicy.toObject();
    return res.status(201).json(policyWithoutText);
  } catch (error) {
    if (uploadedBlob?.pathname) {
      try {
        const { del } = await getBlobSdk();
        await del(uploadedBlob.pathname, { access: "private" });
      } catch (cleanupError) {
        console.error("Blob cleanup failed:", cleanupError.message);
      }
    }
    if (localSavedPath && fs.existsSync(localSavedPath)) {
      try {
        fs.unlinkSync(localSavedPath);
      } catch (cleanupError) {
        console.error("Local file cleanup failed:", cleanupError.message);
      }
    }
    console.error("Policy upload failed:", error);
    return res.status(500).json({ message: error.message || "Failed to upload policy." });
  }
};

// Authenticated download. Never expose private Blob URLs directly to the browser.
exports.downloadPolicy = async (req, res) => {
  try {
    const policy = await Policy.findById(req.params.id).select("filename filePath blobPathname");
    if (!policy) return res.status(404).json({ message: "Policy not found." });

    const safeFilename = String(policy.filename || "policy.pdf").replace(/[\r\n"]/g, "_");
    const pathname = policy.blobPathname || (String(policy.filePath || "").startsWith("policies/") ? policy.filePath : null);
    if (!pathname) {
      const legacyFile = resolveLegacyLocalFile(policy.filePath);
      if (!legacyFile) {
        return res.status(410).json({ message: "This policy is stored on the previous server and must be migrated before it can be viewed." });
      }
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "private, no-store");
      return fs.createReadStream(legacyFile).pipe(res);
    }

    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      return res.status(503).json({ message: "File storage is not configured on this deployment." });
    }

    const { get } = await getBlobSdk();
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return res.status(404).json({ message: "Policy file not found in storage." });
    }

    res.setHeader("Content-Type", result.blob.contentType || "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${safeFilename}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    return Readable.fromWeb(result.stream).pipe(res);
  } catch (error) {
    console.error("Policy download failed:", error);
    return res.status(500).json({ message: "Unable to retrieve policy file." });
  }
};

// Delete policy and its private Blob object
exports.deletePolicy = async (req, res) => {
  try {
    const policy = await Policy.findById(req.params.id);
    if (!policy) return res.status(404).json({ message: "Policy not found." });

    const pathname = policy.blobPathname || (String(policy.filePath || "").startsWith("policies/") ? policy.filePath : null);
    if (pathname) {
      if (!process.env.BLOB_READ_WRITE_TOKEN) {
        return res.status(503).json({ message: "File storage is not configured on this deployment." });
      }
      const { del } = await getBlobSdk();
      await del(pathname, { access: "private" });
    } else {
      const legacyFile = resolveLegacyLocalFile(policy.filePath);
      if (legacyFile) {
        fs.unlinkSync(legacyFile);
      }
    }

    await Policy.findByIdAndDelete(req.params.id);
    await Notification.create({
      userId: req.user.id,
      title: "HR Policy Deleted",
      message: `The policy "${policy.title}" has been deleted.`,
      type: "warning",
    });
    return res.json({ message: "Policy deleted successfully." });
  } catch (error) {
    console.error("Policy deletion failed:", error);
    return res.status(500).json({ message: error.message || "Failed to delete policy." });
  }
};
