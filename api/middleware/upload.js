import multer from "multer";
import env from "../config/env.js";
import createError from "../utils/createError.js";

const ALLOWED = [
  // No SVG: it can carry scripts. The bytes are checked against the type in services/fileSignature.js
  /^image\/(png|jpe?g|gif|webp|avif)$/,
  /^application\/pdf$/,
  /^application\/(msword|vnd\.openxmlformats-officedocument\.[a-z.]+|vnd\.ms-excel|vnd\.ms-powerpoint)$/,
  // zip only: its contents are listed and checked; RAR and 7z can't be (services/fileSignature.js)
  /^application\/(zip|x-zip-compressed)$/,
  /^text\/(plain|csv)$/,
  /^video\/(mp4|webm|quicktime)$/,
  /^audio\/(mpeg|wav|ogg|mp4)$/,
];

export const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 10 },
  fileFilter: (req, file, cb) =>
    ALLOWED.some((rx) => rx.test(file.mimetype))
      ? cb(null, true)
      : cb(createError(415, `File type not allowed: ${file.mimetype}`)),
});
