import mongoose from "mongoose";
const { Schema } = mongoose;

const tierSchema = new Schema(
  {
    title: String,
    description: String,
    deliveryDays: Number,
    revisions: Number,
    images: Number,
    pages: Number,
    options: {
      sourceFiles: Boolean,
      tableOfContents: Boolean,
      socialMediaKit: Boolean,
    },
    price: { type: Number, min: 0 },
  },
  { _id: false }
);

const GigSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    totalStars: { type: Number, default: 0 },
    starNumber: { type: Number, default: 0 },
    stars: { type: [String], required: false },
    serviceSearchTags: { type: [String], default: [] },
    coverImage: { type: Number, default: 0 }, // index in serviceImages
    serviceDescription: { type: String, required: true },
    maxProjects: { type: Number, default: 1 },
    serviceRequirement: {
      type: [{ text: String, typeR: String, mandatory: Boolean, choices: [String] }],
      default: [],
    },
    pricingTiers: {
      type: [tierSchema],
      validate: [(v) => Array.isArray(v) && v.length > 0, "At least one pricing tier is required"],
    },
    serviceImages: { type: [String], default: [] },
    category: { type: String, required: true, index: true },
    subCategory: { type: String, default: "" },
    sales: { type: Number, default: 0 },
    views: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true, index: true },
    // Seller's wilaya (copied from the profile) so clients can find services near them
    location: { type: String, default: "", index: true },
    // Where the work happens. remote: delivered online; onsite: at the client's place (or the client
    // comes to the workshop); both. On-site services travel up to serviceRadiusKm from their wilaya
    // capital (0 = their own wilaya only).
    serviceMode: { type: String, enum: ["remote", "onsite", "both"], default: "remote", index: true },
    serviceRadiusKm: { type: Number, min: 0, max: 1000, default: 50 },
    // On-site work is often priced after seeing it: the listed price is then a visit/estimate fee.
    priceOnQuote: { type: Boolean, default: false },
    // Appointments: when clients may book a time with the seller. Hours are local Algerian time
    // (UTC+1 all year, no daylight saving); see services/booking.js.
    booking: {
      enabled: { type: Boolean, default: false },
      days: { type: [Number], default: [0, 1, 2, 3, 4] }, // 0 = Sunday; Algeria works Sunday to Thursday
      from: { type: String, default: "09:00" },
      to: { type: String, default: "17:00" },
      slotMinutes: { type: Number, default: 60, min: 15, max: 480 },
      leadHours: { type: Number, default: 12, min: 0, max: 168 }, // no booking closer than this
      horizonDays: { type: Number, default: 30, min: 1, max: 90 }, // nor further ahead than this
    },
    // Denormalised for filtering/sorting
    startingPrice: { type: Number, default: 0, index: true },
    deliveryDays: { type: Number, default: 0 },
  },
  { timestamps: true }
);

GigSchema.index({ title: "text", serviceDescription: "text", serviceSearchTags: "text" });

GigSchema.pre("save", function denormalise() {
  const prices = (this.pricingTiers || []).map((t) => Number(t.price)).filter((p) => p > 0);
  this.startingPrice = prices.length ? Math.min(...prices) : 0;
  const days = (this.pricingTiers || []).map((t) => Number(t.deliveryDays)).filter((d) => d > 0);
  this.deliveryDays = days.length ? Math.min(...days) : 0;
});

export default mongoose.model("Gig", GigSchema);
