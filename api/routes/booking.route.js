import express from "express";
import { verifyToken, requireVerified } from "../middleware/jwt.js";
import {
  acceptReschedule,
  cancelBooking,
  completeBooking,
  confirmBooking,
  createBooking,
  declineBooking,
  getCalendar,
  getSlots,
  listBookings,
  proposeReschedule,
  rejectReschedule,
  reportNoShow,
} from "../controllers/booking.controller.js";

const router = express.Router();

router.get("/slots", getSlots);
router.use(verifyToken);
router.get("/", listBookings);
router.get("/:id/calendar.ics", getCalendar);
router.post("/", requireVerified, createBooking);
router.post("/:id/confirm", confirmBooking);
router.post("/:id/decline", declineBooking);
router.post("/:id/cancel", cancelBooking);
router.post("/:id/reschedule", proposeReschedule);
router.post("/:id/reschedule/accept", acceptReschedule);
router.post("/:id/reschedule/reject", rejectReschedule);
router.post("/:id/complete", completeBooking);
router.post("/:id/no-show", reportNoShow);

export default router;
