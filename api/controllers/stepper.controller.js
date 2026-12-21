import User from "../models/user.model.js";
import createError from "../utils/createError.js";
import { asyncHandler } from "../utils/helpers.js";
import { assertIdentityUnchanged, normaliseUserInput } from "./user.controller.js";

// Multi-step onboarding: completes the profile (display name, personal details, freelancer type…)
export const welcome = asyncHandler(async (req, res) => {
  const data = normaliseUserInput(req.body);
  await assertIdentityUnchanged(req.userId, data, req.isAdmin);
  if (data.username) {
    const taken = await User.exists({ username: data.username, _id: { $ne: req.userId } });
    if (taken) throw createError(409, "This username is already taken. Please choose another one.");
  }
  // Images sent as "null"/"undefined" by the form should not erase an existing picture
  if (!data.img) delete data.img;
  if (data.userStore && !Object.values(data.userStore).some(Boolean)) delete data.userStore;

  const user = await User.findByIdAndUpdate(
    req.userId,
    { $set: { ...data, profileCompleted: true } },
    { returnDocument: "after", runValidators: true }
  );
  if (!user) throw createError(404, "User not found!");
  res.status(200).json(user);
});
