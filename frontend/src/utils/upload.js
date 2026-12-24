import newRequest from "./newRequest";
import shrinkPhoto from "./shrinkPhoto";

/** Upload one file to the API and return its URL. Throws on failure: say why with getErrorMessage. */
const upload = async (file, folder = "misc") => {
  const data = new FormData();
  data.append("file", await shrinkPhoto(file, folder));
  const res = await newRequest.post(`/uploads?folder=${folder}`, data);
  return res.data.url;
};

/** Upload several files and return [{ url, fileName, fileType, size }]. Throws on failure. */
export const uploadMany = async (files, folder = "misc") => {
  const list = Array.from(files || []);
  if (!list.length) return [];
  const data = new FormData();
  for (const f of list) data.append("files", await shrinkPhoto(f, folder)); // one by one: phones have little memory
  const res = await newRequest.post(`/uploads?folder=${folder}`, data);
  return res.data.files;
};

export default upload;
