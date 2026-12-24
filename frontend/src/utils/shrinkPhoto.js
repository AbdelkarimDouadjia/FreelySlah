// Public photos are made smaller in the browser before they are sent: quicker on mobile data, and
// the copy no longer carries what the camera wrote in the file (the place where it was taken).
const SIDE = { avatars: 640, stores: 1600, gigs: 1800, products: 1800, news: 1800, portfolio: 2000 };

/** Some privacy settings answer with noise instead of the picture; then the photo is left as it is. */
const canvasIsHonest = () => {
  const c = document.createElement("canvas");
  c.width = c.height = 4;
  const g = c.getContext("2d");
  g.fillStyle = "rgb(200, 40, 90)";
  g.fillRect(0, 0, 4, 4);
  const p = g.getImageData(1, 1, 1, 1).data;
  return [200, 40, 90].every((v, i) => Math.abs(p[i] - v) < 12);
};

export default async function shrinkPhoto(file, folder) {
  const side = SIDE[folder];
  // GIF and WebP may be animated; documents and private files are never changed
  if (!side || !/^image\/(jpeg|png)$/.test(file.type)) return file;
  try {
    if (!canvasIsHonest()) return file;
    const picture = await createImageBitmap(file); // turned the right way up
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    const jpeg = file.type === "image/jpeg";
    if (scale === 1 && !jpeg) return file;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    const g = canvas.getContext("2d");
    g.imageSmoothingQuality = "high";
    g.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const type = jpeg ? "image/jpeg" : "image/webp"; // WebP keeps a PNG's transparency
    const blob = await new Promise((done) => canvas.toBlob(done, type, 0.86));
    // Not every browser writes WebP; a JPEG is replaced even if not lighter, for its hidden data
    if (blob?.type !== type || (!jpeg && blob.size >= file.size)) return file;
    return new File([blob], jpeg ? file.name : file.name.replace(/\.png$/i, ".webp"), { type });
  } catch {
    return file; // the server checks it anyway
  }
}
