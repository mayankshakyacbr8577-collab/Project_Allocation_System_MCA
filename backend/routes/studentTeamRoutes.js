import express from "express";
import {
    cancelSentTeamInvitation,
    createMyTeam,
    fetchMyTeamState,
    findCandidateStudents,
    inviteStudentToTeam,
    removeMemberFromMyTeam,
    respondMyTeamInvitation
} from "../controllers/studentTeamController.js";
import { authenticateUser, authorizeRoles } from "../middleware/authMiddleware.js";
import { doubleCsrfProtection } from "../middleware/csrfMiddleware.js";

const router = express.Router();

router.use(authenticateUser, authorizeRoles("STUDENT"));

router.get("/me", fetchMyTeamState);
router.get("/candidates", findCandidateStudents);
router.post("/", doubleCsrfProtection, createMyTeam);
router.post("/invitations", doubleCsrfProtection, inviteStudentToTeam);
router.post("/invitations/:id/respond", doubleCsrfProtection, respondMyTeamInvitation);
router.delete("/invitations/:id", doubleCsrfProtection, cancelSentTeamInvitation);
router.delete("/members/:studentId", doubleCsrfProtection, removeMemberFromMyTeam);

export default router;
