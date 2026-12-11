import express from "express";
import {
    editStudentIdea,
    fetchStudentIdeaDetail,
    fetchStudentIdeas,
    removeStudentIdea,
    submitStudentIdea
} from "../controllers/studentIdeaController.js";
import { authenticateUser, authorizeRoles } from "../middleware/authMiddleware.js";
import { doubleCsrfProtection } from "../middleware/csrfMiddleware.js";

const router = express.Router();

router.use(authenticateUser);

// Students view own ideas; Faculty & Admin view all active submitted student ideas
router.get("/", authorizeRoles("STUDENT", "FACULTY", "ADMIN"), fetchStudentIdeas);
router.get("/:id", authorizeRoles("STUDENT", "FACULTY", "ADMIN"), fetchStudentIdeaDetail);

// Only students can submit and edit their own ideas (no approval workflow, no student delete)
router.post("/", authorizeRoles("STUDENT"), doubleCsrfProtection, submitStudentIdea);
router.put("/:id", authorizeRoles("STUDENT"), doubleCsrfProtection, editStudentIdea);
router.patch("/:id", authorizeRoles("STUDENT"), doubleCsrfProtection, editStudentIdea);

// Only Faculty and Admin can delete unsuitable/inappropriate student ideas safely
router.delete("/:id", authorizeRoles("FACULTY", "ADMIN"), doubleCsrfProtection, removeStudentIdea);

export default router;
