import express from "express";
import {
    createInternalUser, importStudents, importFaculty,
    listDirectoryUsers, updateDirectoryUser, getMyProfile,
    updateMyProfile, uploadMyAvatar, listTeams, createTeam, addTeamMembers, removeTeamMember, updateTeamFaculty, exportDirectory
} from "../controllers/userController.js";
import { authenticateUser, authorizeRoles } from "../middleware/authMiddleware.js";
import { doubleCsrfProtection } from "../middleware/csrfMiddleware.js";
import { uploadAvatarSingle, uploadExcel } from "../middleware/uploadMiddleware.js";

const router = express.Router();
router.use(authenticateUser);

// Student and faculty directories.
router.get("/directory/:role", authorizeRoles("ADMIN"), listDirectoryUsers);
router.get("/export/:role", authorizeRoles("ADMIN"), exportDirectory);
router.patch("/directory/:role/:id", authorizeRoles("ADMIN"), doubleCsrfProtection, updateDirectoryUser);

// Current student & faculty profile and Cloudinary avatar uploads.
router.get("/profile/me", authorizeRoles("STUDENT", "FACULTY"), getMyProfile);
router.put("/profile/me", authorizeRoles("STUDENT", "FACULTY"), doubleCsrfProtection, updateMyProfile);
router.post("/profile/me/avatar", authorizeRoles("STUDENT", "FACULTY"), doubleCsrfProtection, uploadAvatarSingle, uploadMyAvatar);

// Team data is shared read-only with faculty; administrators can create teams.
router.get("/teams", authorizeRoles("ADMIN", "FACULTY"), listTeams);
router.post("/teams", authorizeRoles("ADMIN"), doubleCsrfProtection, createTeam);
router.post("/teams/:id/members", authorizeRoles("ADMIN"), doubleCsrfProtection, addTeamMembers);
router.delete("/teams/:id/members/:studentId", authorizeRoles("ADMIN"), doubleCsrfProtection, removeTeamMember);
router.patch("/teams/:id/faculty", authorizeRoles("ADMIN"), doubleCsrfProtection, updateTeamFaculty);

// Individual account creation.
router.post("/", authorizeRoles("ADMIN"), doubleCsrfProtection, createInternalUser);
router.post("/import/students", authorizeRoles("ADMIN"), doubleCsrfProtection, uploadExcel.single("file"), importStudents);
router.post("/import/faculty", authorizeRoles("ADMIN"), doubleCsrfProtection, uploadExcel.single("file"), importFaculty);

export default router;
