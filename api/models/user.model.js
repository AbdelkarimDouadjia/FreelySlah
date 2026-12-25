import mongoose from "mongoose";
import { resolveCountry } from "../config/countries.js";
const { Schema } = mongoose;

const opt = (type = String) => ({ type, required: false });

const educationSchema = new Schema(
  {
    school: opt(),
    degree: opt(),
    fieldOfStudy: opt(),
    startYear: opt(),
    endYear: opt(),
    description: opt(),
  },
  { _id: true }
);

const workSchema = new Schema(
  { title: opt(), company: opt(), startYear: opt(), endYear: opt(), description: opt() },
  { _id: true }
);

const portfolioSchema = new Schema(
  {
    title: { type: String, required: true },
    role: opt(),
    description: { type: String, default: "" },
    images: [{ type: String }],
    coverImage: { type: String, default: "" },
  },
  { _id: true }
);

const profileSchema = new Schema(
  {
    userEducation: [educationSchema],
    userSkills: [{ skill: opt() }],
    workExperience: [workSchema],
    userLanguages: [{ language: opt(), proficiency: opt() }],
    userProjects: [portfolioSchema],
  },
  { _id: true }
);

const userSchema = new Schema(
  {
    username: { type: String, required: true, unique: true, trim: true },
    isOnline: { type: Boolean, default: false },
    lastSeenAt: Date,
    displayName: opt(),
    fname: { type: String, required: true, trim: true },
    lname: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Never loaded unless asked for with .select("+password"): `select: true` forced the hash
    // into every projection, including the public user cards built with .lean().
    password: { type: String, required: true, select: false },
    authProvider: { type: String, enum: ["local", "google"], default: "local" },
    hasPassword: { type: Boolean, default: true },
    dob: opt(),
    gender: opt(),
    img: opt(),
    country: { type: String, default: "Algeria" },
    countryCode: { type: String, default: "DZ", index: true },
    city: opt(),
    state: opt(),
    address: opt(),
    zipCode: opt(),
    timezone: opt(),
    phone: opt(),
    desc: opt(),
    userIdType: opt(),
    userIdNumber: opt(),
    userIssuedD: opt(),
    userExpiredD: opt(),
    isIdVerified: { type: Boolean, default: false },
    userOccupation: opt(),

    // Professional credentials (licence, approval, certificate, diploma, trade registration) that a
    // professional declares and an admin checks. Number and document stay private to the owner and
    // admins (select: false); others only see verified ones, through publicCredentials().
    credentials: {
      type: [
        new Schema(
          {
            kind: { type: String, enum: ["licence", "approval", "certificate", "diploma", "registration"], required: true },
            title: { type: String, required: true, trim: true, maxlength: 120 },
            issuer: { type: String, required: true, trim: true, maxlength: 120 },
            number: { type: String, trim: true, maxlength: 60, default: "" },
            year: { type: Number, min: 1950, max: 2100 },
            documentUrl: { type: String, trim: true, maxlength: 500, default: "" },
            trades: { type: [String], default: [] }, // subcategories it covers (e.g. "Electrical")
            // backs the supervisor profile (project management certificate, engineering diploma…)
            supervision: { type: Boolean, default: false },
            validUntil: { type: Date, default: null }, // certificates that expire stop counting then
            status: { type: String, enum: ["pending", "verified", "rejected"], default: "pending" },
            note: { type: String, trim: true, maxlength: 500, default: "" },
            reviewedBy: String,
            reviewedAt: Date,
          },
          { timestamps: true }
        ),
      ],
      select: false,
      default: undefined,
    },
    // Denormalised: subcategories covered by at least one verified credential (shown on cards)
    verifiedTrades: { type: [String], default: [] },
    // Denormalised: verified credentials that back the supervisor profile (public part only). One
    // that hasn't expired makes a "verified supervisor" (services/supervision.js: isQualified).
    supervisorQualifications: {
      type: [{ _id: false, credentialId: String, kind: String, title: String, issuer: String, year: Number, validUntil: Date, verifiedAt: Date }],
      default: [],
    },

    // Freelancer settings
    isSeller: { type: Boolean, default: false },
    freelancerType: { type: String, default: "" }, // "service" | "product"
    profileTitle: opt(),
    hourlyRateFrom: opt(Number),
    hourlyRateTo: opt(Number),
    availability: opt(), // free text shown on the profile (legacy)
    // Self-declared availability, used for scheduling. Every field may be missing: missing means
    // unknown, never unlimited (see services/availability.js).
    workPlan: {
      weeklyHours: { type: Number, default: null, min: 0, max: 80 },
      earliestStart: { type: Date, default: null },
      maxConcurrentJobs: { type: Number, default: null, min: 1, max: 20 },
      absences: {
        type: [{ _id: false, from: { type: Date, required: true }, to: { type: Date, required: true } }],
        default: [],
      },
      updatedAt: { type: Date, default: null },
    },
    // Bumped by every hire of this freelancer inside its transaction: two clients hiring the same
    // person at the same moment conflict, and the second one sees the first one's reservation
    capacitySeq: { type: Number, default: 0, select: false },
    experienceLevel: { type: String, default: "" }, // entry | intermediate | expert
    linkedAccounts: {
      github: opt(),
      stackoverflow: opt(),
      dribbble: opt(),
      twitter: opt(),
      linkedin: opt(),
    },
    userProfile: [profileSchema],
    userStore: {
      storeImg: opt(),
      storeName: opt(),
      storeLocation: opt(),
      storeCat: opt(),
      storeDesc: opt(),
      storePhone: opt(),
      deliveryTime: opt(),
    },

    // Supervisor (intermediary) offer: an independent, experienced professional the client can
    // hire to manage the project. Published in the supervisor directory when enabled.
    supervisorProfile: {
      enabled: { type: Boolean, default: false, index: true },
      headline: opt(),
      bio: opt(),
      categories: { type: [String], default: [] },
      skills: { type: [String], default: [] },
      yearsExperience: { type: Number, default: 0, min: 0, max: 60 },
      minFeePercent: { type: Number, default: 5, min: 1, max: 30 },
      maxFeePercent: { type: Number, default: 15, min: 1, max: 30 },
      languages: { type: [String], default: [] },
      certifications: { type: [String], default: [] },
      available: { type: Boolean, default: true },
      updatedAt: Date,
    },

    // Platform state
    role: { type: String, enum: ["user", "admin"], default: "user", index: true },
    isSuspended: { type: Boolean, default: false, index: true },
    suspendedReason: opt(),
    profileCompleted: { type: Boolean, default: false },
    savedProjects: [{ type: Schema.Types.ObjectId, ref: "Project" }],
    // What a client keeps for later: services, products and professionals
    saved: {
      gigs: [{ type: Schema.Types.ObjectId, ref: "Gig" }],
      products: [{ type: Schema.Types.ObjectId, ref: "Product" }],
      users: [{ type: Schema.Types.ObjectId, ref: "User" }],
    },

    // Ratings received as a seller
    ratingSum: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },

    // Wallet (DZD)
    balance: { type: Number, default: 0 },
    pendingBalance: { type: Number, default: 0 },
    totalEarned: { type: Number, default: 0 },
    payoutMethod: {
      method: { type: String, enum: ["", "ccp", "baridimob", "bank"], default: "" },
      accountName: opt(),
      accountNumber: opt(),
    },

    resetPasswordTokenHash: { type: String, select: false },
    resetPasswordExpires: { type: Date, select: false },

    // Account security
    emailVerified: { type: Boolean, default: false },
    emailVerifiedAt: Date,
    // One outstanding email token at a time (verify the address, or confirm a change to pendingEmail).
    // Only the SHA-256 hash is stored; using it clears it (single use).
    emailToken: {
      hash: { type: String, select: false },
      purpose: { type: String, enum: ["verify", "change"], select: false },
      expires: { type: Date, select: false },
    },
    pendingEmail: { type: String, lowercase: true, trim: true },
    // Resend limit: timestamps of recent verification emails (kept for one hour)
    emailSends: { type: [Date], select: false, default: undefined },
    // Bumped on password change/reset, email change and "log out everywhere": older JWTs stop working
    tokenVersion: { type: Number, default: 0 },
    failedLogins: { type: Number, default: 0, select: false },
    lockedUntil: { type: Date, select: false },
    // TOTP two-factor authentication (required for admins in production)
    mfa: {
      enabled: { type: Boolean, default: false },
      secret: { type: String, select: false },
      pendingSecret: { type: String, select: false },
      lastStep: { type: Number, select: false },
      recoveryHashes: { type: [String], select: false, default: undefined },
      enabledAt: Date,
    },
    // The language last used on the site, for emails that no request of theirs starts
    lang: { type: String, enum: ["en", "fr", "ar"], default: "en" },
    // Emails about unread notifications (services/notificationMail.js); a missing choice is on
    mailPrefs: { orders: opt(Boolean), projects: opt(Boolean), messages: opt(Boolean), account: opt(Boolean) },
    notificationMailAt: { type: Date, select: false },
    // Account deletion keeps financial records but removes personal data
    deletedAt: Date,
    deletedBy: String, // "self" or the admin's id
  },
  { timestamps: true }
);

userSchema.index({ isSeller: 1, createdAt: -1 });
userSchema.index({ fname: "text", lname: "text", username: "text", displayName: "text", userOccupation: "text", desc: "text" });

const SECRET_FIELDS = [
  "password",
  "resetPasswordTokenHash",
  "resetPasswordExpires",
  "emailToken",
  "emailSends",
  "failedLogins",
  "lockedUntil",
  "tokenVersion",
  "__v",
];
userSchema.set("toJSON", {
  transform: (doc, ret) => {
    for (const f of SECRET_FIELDS) delete ret[f];
    if (ret.mfa) ret.mfa = { enabled: !!ret.mfa.enabled, enabledAt: ret.mfa.enabledAt };
    return ret;
  },
});

userSchema.virtual("rating").get(function rating() {
  return this.ratingCount ? Math.round((this.ratingSum / this.ratingCount) * 10) / 10 : 0;
});

/** Fields safe to show to other users. */
export const PUBLIC_USER_FIELDS =
  "username displayName fname lname img country countryCode city state timezone desc userOccupation isSeller freelancerType profileTitle hourlyRateFrom hourlyRateTo availability workPlan experienceLevel linkedAccounts userProfile userStore isOnline lastSeenAt ratingSum ratingCount isIdVerified verifiedTrades createdAt role supervisorProfile supervisorQualifications";

/** Minimal card used when embedding a user in lists (gigs, products, projects…). */
export const USER_CARD_FIELDS =
  "username displayName fname lname img country countryCode city timezone isSeller freelancerType userOccupation isOnline ratingSum ratingCount userStore.storeName verifiedTrades";

// Keep the location copied on the seller's gigs in sync with their profile
const syncGigLocation = async (id) => {
  const Gig = mongoose.models.Gig;
  if (!id || !Gig) return;
  // Read the saved values: the hook may receive the document as it was before the update
  const user = await mongoose.models.User.findById(id).select("state city isSeller").lean();
  if (user?.isSeller) await Gig.updateMany({ userId: String(id) }, { location: user.state || user.city || "" });
};
userSchema.post("findOneAndUpdate", async function afterUpdate(doc) {
  const update = this.getUpdate() || {};
  const set = { ...update, ...(update.$set || {}) };
  if (doc && ["state", "city", "isSeller"].some((k) => k in set)) await syncGigLocation(doc._id);
});
userSchema.post("save", async function afterSave(doc) {
  if (doc.$locals?.locationChanged) await syncGigLocation(doc._id);
});
userSchema.pre("save", function beforeSave() {
  this.$locals.locationChanged = this.isModified("state") || this.isModified("city") || this.isModified("isSeller");
  if (this.isNew || this.isModified("country") || this.isModified("countryCode")) {
    const hit = resolveCountry(this.isModified("countryCode") && this.countryCode ? this.countryCode : this.country || this.countryCode);
    if (hit) {
      this.country = hit.name;
      this.countryCode = hit.code;
    }
  }
});

export default mongoose.model("User", userSchema);
