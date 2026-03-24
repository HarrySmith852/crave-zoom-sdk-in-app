import { Router } from "express";
import { getAllOtherUsers, login, me, signup } from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = Router();

router.post("/signup", signup);
router.post("/login", login);
router.get("/me", protect, me);
router.get("/users", protect, getAllOtherUsers);

export default router;
