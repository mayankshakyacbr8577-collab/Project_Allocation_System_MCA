
import path from "path";
import fs from "fs";
import ExcelJS from "exceljs";
import { CONCERN_UPLOAD_DIR } from "../middleware/uploadMiddleware.js";
import {
    AppError,
    submitConcern,
    listConcerns,
    listConcernsForExport,
    getConcernById,
    reviewConcern,
    reassignProject,
    getConcernStats,
} from "../services/concernService.js";

const handleError = (res, error, fallbackMessage) => {
    if (error instanceof AppError || error.name === "AppError") {
        return res.status(error.statusCode || 400).json({
            success: false,
            message: error.message,
        });
    }

    console.error(`${fallbackMessage}:`, error);
    return res.status(500).json({
        success: false,
        message: fallbackMessage,
    });
};

// POST /api/concerns — Student submits a concern
export const handleSubmitConcern = async (req, res) => {
    try {
        const {
            allocationId,
            category,
            reasonSummary,
            detailedExplanation,
            attachmentUrl,
        } = req.body || {};

        if (!allocationId || !category || !reasonSummary || !detailedExplanation) {
            return res.status(400).json({
                success: false,
                message:
                    "Allocation ID, category, reason summary, and detailed explanation are required.",
            });
        }

        const validCategories = [
            "INTEREST_MISMATCH",
            "TECHNOLOGY_ISSUE",
            "TEAM_ISSUE",
            "PROJECT_DIFFICULTY",
        ];
        if (!validCategories.includes(category)) {
            return res.status(400).json({
                success: false,
                message:
                    "Invalid category. Must be INTEREST_MISMATCH, TECHNOLOGY_ISSUE, TEAM_ISSUE, or PROJECT_DIFFICULTY.",
            });
        }

        const uploadedAttachmentUrl = req.file
            ? `/uploads/concerns/${req.file.filename}`
            : attachmentUrl
                ? String(attachmentUrl).trim()
                : null;

        const concern = await submitConcern({
            studentUserId: req.user.id,
            allocationId: Number(allocationId),
            category,
            reasonSummary: String(reasonSummary).trim(),
            detailedExplanation: String(detailedExplanation).trim(),
            attachmentUrl: uploadedAttachmentUrl,
        });

        return res.status(201).json({
            success: true,
            message: "Concern submitted successfully.",
            concern,
        });
    } catch (error) {
        return handleError(res, error, "Unable to submit concern.");
    }
};

// GET /api/concerns — List concerns (role-scoped)
export const handleListConcerns = async (req, res) => {
    try {
        const result = await listConcerns(
            {
                page: req.query.page,
                limit: req.query.limit,
                search: req.query.search,
                status: req.query.status,
                category: req.query.category,
            },
            req.user
        );

        return res.status(200).json({
            success: true,
            message: "Concerns fetched successfully.",
            ...result,
        });
    } catch (error) {
        return handleError(res, error, "Unable to fetch concerns.");
    }
};

// GET /api/concerns/stats — Concern statistics
export const handleGetConcernStats = async (req, res) => {
    try {
        const stats = await getConcernStats(req.user);
        return res.status(200).json({
            success: true,
            message: "Concern statistics fetched successfully.",
            stats,
        });
    } catch (error) {
        return handleError(res, error, "Unable to fetch concern statistics.");
    }
};

// GET /api/concerns/:id — Single concern detail
export const handleGetConcernById = async (req, res) => {
    try {
        const concern = await getConcernById(Number(req.params.id), req.user);
        return res.status(200).json({
            success: true,
            message: "Concern fetched successfully.",
            concern,
        });
    } catch (error) {
        return handleError(res, error, "Unable to fetch concern details.");
    }
};

// PATCH /api/concerns/:id/review — Faculty/Admin review decision
export const handleReviewConcern = async (req, res) => {
    try {
        const { decision, reviewNotes } = req.body || {};

        if (!decision) {
            return res.status(400).json({
                success: false,
                message: "Review decision is required.",
            });
        }

        const validDecisions = ["APPROVED", "REJECTED", "UNDER_DISCUSSION"];
        const upperDecision = String(decision).toUpperCase();
        if (!validDecisions.includes(upperDecision)) {
            return res.status(400).json({
                success: false,
                message:
                    "Invalid decision. Must be APPROVED, REJECTED, or UNDER_DISCUSSION.",
            });
        }

        const concern = await reviewConcern({
            concernId: Number(req.params.id),
            decision: upperDecision,
            actorUser: req.user,
            reviewNotes: reviewNotes ? String(reviewNotes).trim() : null,
        });

        return res.status(200).json({
            success: true,
            message: `Concern ${upperDecision.toLowerCase().replace("_", " ")} successfully.`,
            concern,
        });
    } catch (error) {
        return handleError(res, error, "Unable to review concern.");
    }
};

// PATCH /api/concerns/:id/reassign — Faculty/Admin reassign project
export const handleReassignProject = async (req, res) => {
    try {
        const { newProjectId, newFacultyId, reassignmentReason } = req.body || {};

        if (!newProjectId) {
            return res.status(400).json({
                success: false,
                message: "New project ID is required for reassignment.",
            });
        }

        const result = await reassignProject({
            concernId: Number(req.params.id),
            newProjectId: Number(newProjectId),
            newFacultyId: newFacultyId ? Number(newFacultyId) : null,
            reassignmentReason: reassignmentReason
                ? String(reassignmentReason).trim()
                : null,
            actorUser: req.user,
        });

        return res.status(200).json({
            success: true,
            message: "Student reassigned to new project successfully.",
            ...result,
        });
    } catch (error) {
        return handleError(res, error, "Unable to reassign project.");
    }
};

// GET /api/concerns/export — Export concerns ledger to Excel
export const handleExportConcerns = async (req, res) => {
    try {
        const concerns = await listConcernsForExport(
            {
                search: req.query.search,
                status: req.query.status,
                category: req.query.category,
            },
            req.user
        );

        const workbook = new ExcelJS.Workbook();
        workbook.creator = "Project Allocation System — MCA Department";
        workbook.created = new Date();

        const sheet = workbook.addWorksheet("Student Concerns");
        sheet.columns = [
            { header: "Concern ID", key: "id", width: 12 },
            { header: "Allocation Code", key: "allocationCode", width: 18 },
            { header: "Student Name", key: "studentName", width: 22 },
            { header: "College ID", key: "collegeId", width: 16 },
            { header: "Batch", key: "batch", width: 12 },
            { header: "Project Code", key: "projectCode", width: 16 },
            { header: "Project Title", key: "projectTitle", width: 32 },
            { header: "Supervisor", key: "facultyName", width: 22 },
            { header: "Category", key: "category", width: 20 },
            { header: "Reason Summary", key: "reasonSummary", width: 32 },
            { header: "Detailed Explanation", key: "detailedExplanation", width: 44 },
            { header: "Status", key: "status", width: 18 },
            { header: "Submitted At", key: "submittedAt", width: 20 },
            { header: "Resolved At", key: "resolvedAt", width: 20 },
        ];
        sheet.getRow(1).font = { bold: true };

        for (const item of concerns) {
            sheet.addRow({
                id: item.id,
                allocationCode: item.allocationCode || "",
                studentName: item.studentName || "",
                collegeId: item.collegeId || "",
                batch: item.batch || "",
                projectCode: item.projectCode || "",
                projectTitle: item.projectTitle || "",
                facultyName: item.facultyName || "",
                category: item.category || "",
                reasonSummary: item.reasonSummary || "",
                detailedExplanation: item.detailedExplanation || "",
                status: item.status || "",
                submittedAt: item.submittedAt
                    ? new Date(item.submittedAt).toISOString().slice(0, 19).replace("T", " ")
                    : "",
                resolvedAt: item.resolvedAt
                    ? new Date(item.resolvedAt).toISOString().slice(0, 19).replace("T", " ")
                    : "",
            });
        }

        const buffer = await workbook.xlsx.writeBuffer();
        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            "attachment; filename=\"student-concerns-export.xlsx\""
        );
        return res.status(200).send(Buffer.from(buffer));
    } catch (error) {
        return handleError(res, error, "Unable to export concerns.");
    }
};

// GET /api/concerns/:id/attachment — Authenticated attachment download
export const handleDownloadConcernAttachment = async (req, res) => {
    try {
        const concern = await getConcernById(Number(req.params.id), req.user);
        if (!concern.attachmentUrl) {
            return res.status(404).json({
                success: false,
                message: "No supporting document attached to this concern.",
            });
        }

        if (/^https?:\/\//i.test(concern.attachmentUrl)) {
            return res.redirect(concern.attachmentUrl);
        }

        const safeFileName = path.basename(concern.attachmentUrl);
        const filePath = path.resolve(CONCERN_UPLOAD_DIR, safeFileName);
        if (!filePath.startsWith(CONCERN_UPLOAD_DIR) || !fs.existsSync(filePath)) {
            return res.status(404).json({
                success: false,
                message: "Attachment file not found on server.",
            });
        }

        return res.download(filePath, safeFileName);
    } catch (error) {
        return handleError(res, error, "Unable to download attachment.");
    }
};