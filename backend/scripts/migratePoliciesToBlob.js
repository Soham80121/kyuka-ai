const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env"), quiet: true });

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const Policy = require("../models/Policy");

const UPLOADS_DIR = path.resolve(__dirname, "../uploads");
const isDryRun = process.argv.includes("--dry-run");

async function migratePoliciesToBlob() {
  if (!isDryRun && !process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("BLOB_READ_WRITE_TOKEN is required to migrate files to Vercel Blob (or pass --dry-run).");
  }

  await connectDB();

  const legacyPolicies = await Policy.find({
    $or: [{ blobPathname: null }, { blobPathname: { $exists: false } }],
  });

  console.log(`Found ${legacyPolicies.length} policy record(s) without blobPathname.`);

  const { put } = isDryRun ? { put: null } : await import("@vercel/blob");
  let migrated = 0;
  let skipped = 0;

  for (const policy of legacyPolicies) {
    if (String(policy.filePath || "").startsWith("policies/")) {
      console.log(`SKIP ${policy._id} (${policy.filename}): already references Blob pathname ${policy.filePath}`);
      skipped++;
      continue;
    }

    const baseName = path.basename(String(policy.filePath || ""));
    const localFile = baseName ? path.resolve(UPLOADS_DIR, baseName) : null;

    if (!localFile || !localFile.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(localFile)) {
      console.warn(`MISSING ${policy._id} (${policy.filename}): local file not found at ${policy.filePath}`);
      skipped++;
      continue;
    }

    if (isDryRun) {
      console.log(`DRY-RUN ${policy._id} (${policy.filename}): would upload ${localFile}`);
      migrated++;
      continue;
    }

    const buffer = fs.readFileSync(localFile);
    const safeName = String(policy.filename || baseName).replace(/[^a-zA-Z0-9._-]/g, "_");
    const uploadedBlob = await put(`policies/${Date.now()}-${safeName}`, buffer, {
      access: "private",
      contentType: "application/pdf",
      addRandomSuffix: true,
    });

    policy.blobPathname = uploadedBlob.pathname;
    policy.filePath = uploadedBlob.pathname;
    await policy.save();

    console.log(`MIGRATED ${policy._id} (${policy.filename}) -> ${uploadedBlob.pathname}`);
    migrated++;
  }

  console.log(`Migration summary: migrated=${migrated}, skipped=${skipped}`);
  await mongoose.disconnect();
}

migratePoliciesToBlob().catch(async (error) => {
  console.error("Policy migration failed:", error.message || error);
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect().catch(() => {});
  }
  process.exit(1);
});
