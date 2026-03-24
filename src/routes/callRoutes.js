import { Router } from "express";
import { createMeeting, generateMeetingSignature } from "../controllers/callController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = Router();

router.post("/create-meeting", protect, createMeeting);
router.post("/signature", protect, generateMeetingSignature);

export default router;
