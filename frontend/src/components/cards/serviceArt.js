// The original demo reused unrelated digital service thumbnails for four local trades.
// Keep seller-uploaded images untouched and use the same illustration in detail and search.
const illustrations = { Moving: 4, Tailoring: 3, Electrical: 2, Plumbing: 1 };

export function serviceArt({ subCategory }, src) {
  const sample = illustrations[subCategory];
  return sample && src === `/images/product/${sample}.jpg`
    ? new URL(`./${subCategory}.svg`, import.meta.url).href
    : src;
}
