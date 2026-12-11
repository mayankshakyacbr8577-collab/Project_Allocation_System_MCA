import express from "express";

import {
    fetchAlumni,
    fetchAlumniStats,
    createAlumni,
    bulkCreateAlumni,
    importAlumniRecords,
    editAlumni,
    removeAlumni,
    sendAlumniInvitation,
    sendBatchAlumniInvitations,
    sendBulkAlumniInvitations,
    verifyAlumniInvitation,
    getAlumniProjectLookups,
    submitAlumniProjectIdea
} from "../controllers/alumniController.js";

import {
    authenticateUser,
    authorizeRoles
} from "../middleware/authMiddleware.js";

import { doubleCsrfProtection } from "../middleware/csrfMiddleware.js";
import { uploadExcel } from "../middleware/uploadMiddleware.js";

const router = express.Router();

// PUBLIC ROUTES — Alumni invitation flow

// Verify invitation token
router.get(
    "/invitation/verify",
    verifyAlumniInvitation
);

// Fetch Category, SDG and Domain dropdown options
router.get(
    "/invitation/lookups",
    getAlumniProjectLookups
);

// Submit project idea using invitation token
router.post(
    "/invitation/:token/submit",
    submitAlumniProjectIdea
);


const handleAlumniExcelUpload = (req, res, next) => {
    return uploadExcel.single("file")(req, res, (err) => {
        if (err) {
            return res.status(400).json({
                success: false,
                message: err.message || "Invalid file upload."
            });
        }
        return next();
    });
};

// ADMIN ROUTES

// Outreach funnel statistics
router.get(
    "/invitations/stats",
    authenticateUser,
    authorizeRoles("ADMIN"),
    fetchAlumniStats
);

// Batch send invitations
router.post(
    "/invitations/send",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    sendBatchAlumniInvitations
);

// Bulk import alumni from Excel or CSV
router.post(
    "/import",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    handleAlumniExcelUpload,
    importAlumniRecords
);

// Get all alumni
router.get(
    "/",
    authenticateUser,
    authorizeRoles("ADMIN"),
    fetchAlumni
);

// Bulk add/upsert multiple alumni
router.post(
    "/bulk",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    bulkCreateAlumni
);

// Bulk send invitations to multiple alumni
router.post(
    "/bulk-invite",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    sendBulkAlumniInvitations
);

// Add new alumni
router.post(
    "/",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    createAlumni
);

// Update alumni
router.put(
    "/:id",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    editAlumni
);

// Delete alumni
router.delete(
    "/:id",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    removeAlumni
);

// Send or resend invitation
router.post(
    "/:id/invite",
    authenticateUser,
    authorizeRoles("ADMIN"),
    doubleCsrfProtection,
    sendAlumniInvitation
);

export default router;