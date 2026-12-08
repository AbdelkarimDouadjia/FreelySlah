import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import env from "../config/env.js";

export const useCloudinary = () =>
  !!(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

let configured = false;
const ensureCloudinary = () => {
  if (configured) return;
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  configured = true;
};

export const uploadRoot = () => path.resolve(process.cwd(), env.UPLOAD_DIR);

const safeName = (name = "file") =>
  path
    .basename(name)
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(-80) || "file";

/**
 * Persist a multer memory file and return { url, fileName, fileType, size }.
 * Uses Cloudinary when configured, otherwise the local uploads folder served at /uploads.
 */
export const storeFile = async (file, folder = "misc") => {
  const meta = { fileName: file.originalname, fileType: file.mimetype, size: file.size };

  if (useCloudinary()) {
    ensureCloudinary();
    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        { folder: `freelyslah/${folder}`, resource_type: "auto", use_filename: true },
        (err, res) => (err ? reject(err) : resolve(res))
      );
      stream.end(file.buffer);
    });
    return { ...meta, url: result.secure_url };
  }

  const dir = path.join(uploadRoot(), folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${safeName(file.originalname)}`;
  await fs.writeFile(path.join(dir, name), file.buffer);
  return { ...meta, url: `${env.API_PUBLIC_URL}/uploads/${folder}/${name}` };
};
