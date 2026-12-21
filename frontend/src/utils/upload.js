import newRequest from "./newRequest";

/**
 * Upload one file to the API (stored on Cloudinary or the server disk).
 * Returns the public URL, or null on failure (kept for backwards compatibility).
 */
const upload = async (file, folder = "misc") => {
  if (!file) return null;
  try {
    const data = new FormData();
    data.append("file", file);
    const res = await newRequest.post(`/uploads?folder=${folder}`, data);
    return res.data.url;
  } catch (err) {
    console.error("Upload failed:", err?.response?.data || err.message);
    return null;
  }
};

/** Upload several files and return [{ url, fileName, fileType, size }]. Throws on failure. */
export const uploadMany = async (files, folder = "misc") => {
  const list = Array.from(files || []);
  if (!list.length) return [];
  const data = new FormData();
  list.forEach((f) => data.append("files", f));
  const res = await newRequest.post(`/uploads?folder=${folder}`, data);
  return res.data.files;
};

export default upload;
