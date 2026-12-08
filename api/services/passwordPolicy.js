// Password policy, following NIST SP 800-63B: a minimum length, a blocklist of
// common and context-specific passwords, and no composition rules
// ("one capital, one symbol") or forced periodic changes.
// Ten characters is above NIST's floor of 8; it is the value chosen here for a
// marketplace that holds money. Admins also need TOTP in production.
import createError from "../utils/createError.js";

export const MIN_LENGTH = 10;
export const MAX_LENGTH = 128;

// The most common passwords in public breach corpora, plus obvious local ones.
const COMMON = new Set(
  `123456 123456789 12345678 password qwerty 1234567 111111 123123 abc123 1234567890 password1 qwerty123
  000000 iloveyou 1q2w3e4r 1qaz2wsx qwertyuiop 123321 654321 666666 7777777 987654321 superman dragon
  monkey letmein football baseball welcome admin administrator login master sunshine princess passw0rd
  password123 password1234 azerty azerty123 azertyuiop motdepasse soleil bonjour algerie algeria dzair
  freelyslah freely slah changeme default secret trustno1 whatever starwars shadow michael jennifer
  qwerty1234 zaq12wsx 1234qwer q1w2e3r4 abcd1234 aa123456 123qwe 112233 121212 159753 147258369 asdfghjkl
  asdfasdf zxcvbnm zxcvbnm123 11111111 00000000 88888888 12341234 iloveyou1 football1 welcome1 admin123
  root toor test test123 testtest guest user demo demo1234`
    .split(/\s+/)
    .filter(Boolean)
);

const normalise = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** Returns an error message, or null when the password is acceptable. */
export const passwordProblem = (password, { email, fname, lname, username } = {}) => {
  const p = String(password || "");
  if (p.length < MIN_LENGTH) return `Password must be at least ${MIN_LENGTH} characters.`;
  if (p.length > MAX_LENGTH) return `Password must be at most ${MAX_LENGTH} characters.`;
  if (/^(.)\1+$/.test(p)) return "Password can't be one repeated character.";
  const n = normalise(p);
  // Also catch "Password123!" and "azerty2024": a common word plus digits or symbols
  const stem = n.replace(/\d+$/, "");
  if (COMMON.has(n) || COMMON.has(stem) || COMMON.has(p.toLowerCase())) {
    return "This password is too common. Choose a less predictable one (a short phrase works well).";
  }
  const personal = [String(email || "").split("@")[0], fname, lname, username]
    .map(normalise)
    .filter((x) => x.length >= 4);
  if (personal.some((x) => n.includes(x))) return "Password can't contain your name or email address.";
  return null;
};

export const assertPassword = (password, context) => {
  const problem = passwordProblem(password, context);
  if (problem) throw createError(400, problem, { field: "password" });
};
