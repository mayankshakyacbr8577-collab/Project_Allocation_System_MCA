// Student Concerns & Project Reassignment — service layer.
// Uses canonical schema from backend/db/migrations/001_init_schema.sql:
//   student_concerns: id, allocation_id, student_id, faculty_id, category,
//     reason_summary, detailed_explanation, attachment_url,
//     status (PENDING_REVIEW, UNDER_DISCUSSION, APPROVED, REJECTED),
//     submitted_at, resolved_at
//   project_allocations: id, allocation_code, project_id, target_type,
//     team_id, student_id, faculty_id, allocation_type,
//     status (PENDING_APPROVAL, ASSIGNED, IN_PROGRESS, CHANGED, COMPLETED),
//     allocation_type (STUDENT_SELECTED, FACULTY_ASSIGNED, FACULTY_REASSIGNED)
//   notifications: id, recipient_user_id, title, message, is_read, created_at

import crypto from "crypto";
import { db } from "../config/db.js";
import {
    buildMilestoneSeedRows,
    computeAllocationProgress,
    formatAllocationCode,
    toSqlDate,
} from "../utils/allocationHelper.js";

export class AppError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "AppError";
        this.statusCode = statusCode;
    }
}

const VALID_CONCERN_CATEGORIES = [
    "INTEREST_MISMATCH",
    "TECHNOLOGY_ISSUE",
    "TEAM_ISSUE",
    "PROJECT_DIFFICULTY",
];

const VALID_CONCERN_STATUSES = [
    "PENDING_REVIEW",
    "UNDER_DISCUSSION",
    "APPROVED",
    "REJECTED",
];

// ---------------------------------------------------------------------------
// Submit a new concern (student only)
// ---------------------------------------------------------------------------
export const submitConcern = async ({
    studentUserId,
    allocationId,
    category,
    reasonSummary,
    detailedExplanation,
    attachmentUrl,
}) => {
    if (!VALID_CONCERN_CATEGORIES.includes(category)) {
        throw new AppError("Invalid concern category.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        // Verify the allocation exists and belongs to this student
        const [allocRows] = await connection.execute(
            `SELECT pa.id, pa.student_id, pa.team_id, pa.target_type,
                    pa.faculty_id, pa.status, pa.allocation_type,
                    pi.title AS project_title, pi.project_code AS project_code,
                    pa.allocation_code
             FROM project_allocations pa
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE pa.id = ?
             LIMIT 1 FOR UPDATE`,
            [allocationId]
        );

        if (allocRows.length === 0) {
            throw new AppError("Allocation not found.", 404);
        }

        const allocation = allocRows[0];

        if (allocation.status === "CHANGED" || allocation.status === "COMPLETED") {
            throw new AppError(
                `Cannot raise a concern for an allocation with status ${allocation.status}.`,
                400
            );
        }

        // Determine the student(s) involved
        let studentIds = [];
        if (allocation.target_type === "TEAM" && allocation.team_id) {
            const [members] = await connection.execute(
                `SELECT student_id FROM team_members WHERE team_id = ?`,
                [allocation.team_id]
            );
            studentIds = members.map((m) => m.student_id);

            // Only team leader can raise a concern for a team
            const [team] = await connection.execute(
                `SELECT leader_student_id FROM teams WHERE id = ? LIMIT 1`,
                [allocation.team_id]
            );
            if (team.length === 0 || Number(team[0].leader_student_id) !== Number(studentUserId)) {
                throw new AppError("Only the team leader can raise a concern for a team allocation.", 403);
            }
        } else if (allocation.student_id) {
            studentIds = [allocation.student_id];
            if (Number(allocation.student_id) !== Number(studentUserId)) {
                throw new AppError("You can only raise concerns on your own allocation.", 403);
            }
        }

        if (studentIds.length === 0 || !studentIds.includes(Number(studentUserId))) {
            throw new AppError("You are not a member of this allocation.", 403);
        }

        // Check if there's already a pending concern for this allocation
        const [existing] = await connection.execute(
            `SELECT id FROM student_concerns
             WHERE allocation_id = ? AND status IN ('PENDING_REVIEW', 'UNDER_DISCUSSION')
             LIMIT 1`,
            [allocationId]
        );
        if (existing.length > 0) {
            throw new AppError(
                "A concern is already under review for this allocation. Please wait for it to be resolved.",
                409
            );
        }

        // Insert the concern
        const [result] = await connection.execute(
            `INSERT INTO student_concerns
                (allocation_id, student_id, faculty_id, category,
                 reason_summary, detailed_explanation, attachment_url,
                 status, submitted_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', NOW())`,
            [
                allocationId,
                studentUserId,
                allocation.faculty_id,
                category,
                reasonSummary,
                detailedExplanation,
                attachmentUrl,
            ]
        );

        const concernId = result.insertId;

        // Notify the faculty supervisor (or active admins if no faculty is assigned yet)
        if (allocation.faculty_id) {
            await connection.execute(
                `INSERT INTO notifications (recipient_user_id, title, message)
                 VALUES (?, ?, ?)`,
                [
                    allocation.faculty_id,
                    "New Student Concern Raised",
                    `A concern has been raised for allocation ${allocation.allocation_code || allocationId} (${allocation.project_title}).`,
                ]
            );
        } else {
            const [adminUsers] = await connection.execute(
                `SELECT id FROM users WHERE role = 'ADMIN' AND account_status = 'ACTIVE'`
            );
            if (adminUsers.length > 0) {
                const placeholders = adminUsers.map(() => "(?, ?, ?)").join(", ");
                const params = adminUsers.flatMap((u) => [
                    u.id,
                    "New Student Concern Raised",
                    `A concern was raised for unmentored allocation ${allocation.allocation_code || allocationId} (${allocation.project_title}).`,
                ]);
                await connection.execute(
                    `INSERT INTO notifications (recipient_user_id, title, message) VALUES ${placeholders}`,
                    params
                );
            }
        }

        await connection.commit();

        return {
            id: concernId,
            allocationId,
            allocationCode: allocation.allocation_code,
            projectTitle: allocation.project_title,
            projectCode: allocation.project_code,
            category,
            reasonSummary,
            detailedExplanation,
            attachmentUrl: attachmentUrl || null,
            status: "PENDING_REVIEW",
            submittedAt: new Date().toISOString(),
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// ---------------------------------------------------------------------------
// List concerns (role-scoped)
// ---------------------------------------------------------------------------
export const listConcerns = async (filters, actorUser) => {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 10));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    // Role-based scoping
    if (actorUser.role === "STUDENT") {
        conditions.push("sc.student_id = ?");
        params.push(actorUser.id);
    } else if (actorUser.role === "FACULTY") {
        conditions.push("sc.faculty_id = ?");
        params.push(actorUser.id);
    }
    // ADMIN sees all

    if (filters.status && VALID_CONCERN_STATUSES.includes(filters.status)) {
        conditions.push("sc.status = ?");
        params.push(filters.status);
    }

    if (filters.category && VALID_CONCERN_CATEGORIES.includes(filters.category)) {
        conditions.push("sc.category = ?");
        params.push(filters.category);
    }

    if (filters.search && String(filters.search).trim()) {
        const term = `%${String(filters.search).trim()}%`;
        conditions.push(
            `(sc.reason_summary LIKE ? OR sc.detailed_explanation LIKE ? OR pi.title LIKE ? OR pi.project_code LIKE ? OR stu.name LIKE ? OR stu.college_id LIKE ? OR pa.allocation_code LIKE ?)`
        );
        params.push(term, term, term, term, term, term, term);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Count & Fetch in parallel
    const safeLimit = Math.max(1, Math.min(100, Number(limit) || 10));
    const safeOffset = Math.max(0, Number(offset) || 0);

    const [[countRows], [rows]] = await Promise.all([
        db.execute(
            `SELECT COUNT(*) AS total FROM student_concerns sc
             INNER JOIN project_allocations pa ON pa.id = sc.allocation_id
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             INNER JOIN users stu ON stu.id = sc.student_id
             ${whereSql}`,
            params
        ),
        db.execute(
            `SELECT
                sc.id,
                sc.allocation_id AS allocationId,
                pa.allocation_code AS allocationCode,
                pa.status AS allocationStatus,
                sc.student_id AS studentId,
                stu.name AS studentName,
                stu.college_id AS collegeId,
                sc.faculty_id AS facultyId,
                fac.name AS facultyName,
                sc.category,
                sc.reason_summary AS reasonSummary,
                sc.detailed_explanation AS detailedExplanation,
                sc.attachment_url AS attachmentUrl,
                sc.status,
                sc.submitted_at AS submittedAt,
                sc.resolved_at AS resolvedAt,
                pi.id AS projectId,
                pi.project_code AS projectCode,
                pi.title AS projectTitle
             FROM student_concerns sc
             INNER JOIN project_allocations pa ON pa.id = sc.allocation_id
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             INNER JOIN users stu ON stu.id = sc.student_id
             LEFT JOIN users fac ON fac.id = sc.faculty_id
             ${whereSql}
             ORDER BY sc.submitted_at DESC, sc.id DESC
             LIMIT ${safeLimit} OFFSET ${safeOffset}`,
            params
        )
    ]);
    const total = Number(countRows[0]?.total || 0);
    return {
        concerns: rows,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
        },
    };
};

// ---------------------------------------------------------------------------
// Get single concern by ID (with access control)
// ---------------------------------------------------------------------------
export const getConcernById = async (concernId, actorUser) => {
    const [rows] = await db.execute(
        `SELECT
            sc.id,
            sc.allocation_id AS allocationId,
            pa.allocation_code AS allocationCode,
            sc.student_id AS studentId,
            stu.name AS studentName,
            stu.email AS studentEmail,
            stu.college_id AS collegeId,
            sc.faculty_id AS facultyId,
            fac.name AS facultyName,
            sc.category,
            sc.reason_summary AS reasonSummary,
            sc.detailed_explanation AS detailedExplanation,
            sc.attachment_url AS attachmentUrl,
            sc.status,
            sc.submitted_at AS submittedAt,
            sc.resolved_at AS resolvedAt,
            pi.id AS projectId,
            pi.project_code AS projectCode,
            pi.title AS projectTitle,
            pi.description AS projectDescription
         FROM student_concerns sc
         INNER JOIN project_allocations pa ON pa.id = sc.allocation_id
         INNER JOIN project_ideas pi ON pi.id = pa.project_id
         INNER JOIN users stu ON stu.id = sc.student_id
         LEFT JOIN users fac ON fac.id = sc.faculty_id
         WHERE sc.id = ?
         LIMIT 1`,
        [concernId]
    );

    if (rows.length === 0) {
        throw new AppError("Concern not found.", 404);
    }

    const concern = rows[0];

    // Access control
    if (actorUser.role === "STUDENT" && Number(concern.studentId) !== Number(actorUser.id)) {
        throw new AppError("Access denied to this concern.", 403);
    }
    if (actorUser.role === "FACULTY" && Number(concern.facultyId) !== Number(actorUser.id)) {
        throw new AppError("Access denied to this concern.", 403);
    }

    return concern;
};

// ---------------------------------------------------------------------------
// Review concern (Faculty/Admin decision)
// ---------------------------------------------------------------------------
export const reviewConcern = async ({
    concernId,
    decision,
    actorUser,
    reviewNotes,
}) => {
    if (!["APPROVED", "REJECTED", "UNDER_DISCUSSION"].includes(decision)) {
        throw new AppError("Invalid review decision.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT sc.id, sc.allocation_id, sc.student_id AS concern_student_id,
                    sc.faculty_id AS concern_faculty_id, sc.status,
                    pa.faculty_id, pa.student_id, pa.team_id, pa.target_type,
                    pi.title AS project_title, pi.project_code AS project_code,
                    pa.allocation_code
             FROM student_concerns sc
             INNER JOIN project_allocations pa ON pa.id = sc.allocation_id
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE sc.id = ?
             LIMIT 1 FOR UPDATE`,
            [concernId]
        );

        if (rows.length === 0) {
            throw new AppError("Concern not found.", 404);
        }

        const concern = rows[0];

        // Faculty can only review concerns assigned to them; Admin can review any
        if (
            actorUser.role === "FACULTY" &&
            Number(concern.faculty_id) !== Number(actorUser.id)
        ) {
            throw new AppError("You can only review concerns assigned to you.", 403);
        }

        if (!["PENDING_REVIEW", "UNDER_DISCUSSION"].includes(concern.status)) {
            throw new AppError("Only pending or under-discussion concerns can be reviewed.", 400);
        }

        const now = new Date();
        const nowSql = now.toISOString().slice(0, 19).replace("T", " ");

        await connection.execute(
            `UPDATE student_concerns
             SET status = ?,
                 resolved_at = CASE WHEN ? IN ('APPROVED', 'REJECTED') THEN ? ELSE NULL END
             WHERE id = ?`,
            [
                decision,
                decision,
                nowSql,
                concernId,
            ]
        );

        // Notify the student(s)
        let studentRecipients = [];
        if (concern.target_type === "TEAM" && concern.team_id) {
            const [members] = await connection.execute(
                `SELECT student_id FROM team_members WHERE team_id = ?`,
                [concern.team_id]
            );
            studentRecipients = members.map((m) => m.student_id);
        } else if (concern.student_id) {
            studentRecipients = [concern.student_id];
        }

        if (studentRecipients.length > 0) {
            const placeholders = studentRecipients.map(() => "(?, ?, ?)").join(", ");
            const params = studentRecipients.flatMap((uid) => [
                uid,
                `Concern ${decision.toLowerCase().replace("_", " ")}`,
                `Your concern for allocation ${concern.allocation_code || concernId} (${concern.project_title}) has been ${decision.toLowerCase().replace("_", " ")}.`,
            ]);
            await connection.execute(
                `INSERT INTO notifications (recipient_user_id, title, message) VALUES ${placeholders}`,
                params
            );
        }

        await connection.commit();

        return {
            id: concernId,
            status: decision,
            reviewedAt: nowSql,
            reviewedBy: actorUser.id,
            reviewNotes: reviewNotes || null,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// ---------------------------------------------------------------------------
// Reassign project (Faculty/Admin)
// ---------------------------------------------------------------------------
export const reassignProject = async ({
    concernId,
    newProjectId,
    newFacultyId,
    reassignmentReason,
    actorUser,
}) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT sc.id, sc.allocation_id, sc.faculty_id, sc.status,
                    pa.faculty_id AS currentFacultyId, pa.student_id, pa.team_id,
                    pa.target_type, pa.project_id AS currentProjectId,
                    pa.batch, pa.deadline_date,
                    pi.title AS project_title, pi.project_code AS project_code,
                    pa.allocation_code
             FROM student_concerns sc
             INNER JOIN project_allocations pa ON pa.id = sc.allocation_id
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE sc.id = ?
             LIMIT 1 FOR UPDATE`,
            [concernId]
        );

        if (rows.length === 0) {
            throw new AppError("Concern not found.", 404);
        }

        const concern = rows[0];

        if (
            actorUser.role === "FACULTY" &&
            Number(concern.faculty_id) !== Number(actorUser.id)
        ) {
            throw new AppError("You can only reassign concerns assigned to you.", 403);
        }

        if (concern.status !== "APPROVED") {
            throw new AppError("Only approved concerns can be reassigned.", 400);
        }

        // Verify the new project exists and is approved
        const [projectRows] = await connection.execute(
            `SELECT id, project_code, title, approval_status, availability_status, allow_multiple_teams, faculty_id
             FROM project_ideas
             WHERE id = ? AND deleted_at IS NULL
             LIMIT 1 FOR UPDATE`,
            [newProjectId]
        );

        if (projectRows.length === 0) {
            throw new AppError("New project not found.", 404);
        }

        const newProject = projectRows[0];
        if (newProject.approval_status !== "APPROVED") {
            throw new AppError("The new project is not approved for allocation.", 400);
        }

        if (!newProject.allow_multiple_teams && newProject.availability_status !== "AVAILABLE") {
            throw new AppError("The new project is not available for assignment.", 409);
        }

        // Determine the new faculty (allow null if neither explicit nor project faculty exists)
        const resolvedFacultyId = newFacultyId ?? newProject.faculty_id ?? null;

        // Determine target type and ID from the original allocation
        const targetType = concern.target_type;
        const targetId =
            targetType === "TEAM" ? concern.team_id : concern.student_id;

        // Check if target already has an active allocation
        const targetCondition =
            targetType === "TEAM"
                ? "target_type = 'TEAM' AND team_id = ?"
                : "target_type = 'STUDENT' AND student_id = ?";
        const [activeAlloc] = await connection.execute(
            `SELECT id, allocation_code FROM project_allocations
             WHERE ${targetCondition}
             AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
             AND id != ?
             LIMIT 1`,
            [targetId, concern.allocation_id]
        );

        if (activeAlloc.length > 0) {
            throw new AppError(
                `Target already has an active allocation (${activeAlloc[0].allocation_code}).`,
                409
            );
        }

        // Mark the current allocation as CHANGED (reassigned away)
        await connection.execute(
            `UPDATE project_allocations
             SET status = 'CHANGED',
                 allocation_type = 'FACULTY_REASSIGNED',
                 remarks = COALESCE(?, remarks)
             WHERE id = ?`,
            [
                reassignmentReason || `Reassigned due to concern #${concernId}`,
                concern.allocation_id,
            ]
        );

        // Revert current project availability if no active allocations remain
        const [remaining] = await connection.execute(
            `SELECT id FROM project_allocations
             WHERE project_id = ? AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
             LIMIT 1`,
            [concern.currentProjectId]
        );
        if (remaining.length === 0) {
            await connection.execute(
                `UPDATE project_ideas SET availability_status = 'AVAILABLE' WHERE id = ?`,
                [concern.currentProjectId]
            );
        }

        // Create new FACULTY_REASSIGNED allocation with 5 milestone stages
        const today = toSqlDate(new Date());
        const deadlineDateSql = toSqlDate(concern.deadline_date);
        const milestoneSeeds = buildMilestoneSeedRows({
            assignedDate: today,
            deadlineDate: deadlineDateSql,
            pendingApproval: false,
        });
        const { progressPercent } = computeAllocationProgress(
            milestoneSeeds.map((m) => ({ status: m.status })),
            "ASSIGNED"
        );

        const [insertResult] = await connection.execute(
            `INSERT INTO project_allocations
                (allocation_code, project_id, target_type, team_id, student_id,
                 faculty_id, allocation_type, status, progress_percent,
                 batch, assigned_date, deadline_date, remarks)
             VALUES (?, ?, ?, ?, ?, ?, 'FACULTY_REASSIGNED', 'ASSIGNED', ?,
                     ?, ?, ?, ?)`,
            [
                `TMP-${crypto.randomUUID().slice(0, 12)}`,
                newProjectId,
                targetType,
                targetType === "TEAM" ? targetId : null,
                targetType === "STUDENT" ? targetId : null,
                resolvedFacultyId,
                progressPercent,
                concern.batch || "2025-27",
                today,
                deadlineDateSql,
                reassignmentReason || `Reassigned from ${concern.project_code} due to approved concern #${concernId}`,
            ]
        );

        const newAllocationId = insertResult.insertId;
        const allocationCode = formatAllocationCode(newAllocationId);

        await connection.execute(
            `UPDATE project_allocations SET allocation_code = ? WHERE id = ?`,
            [allocationCode, newAllocationId]
        );

        const milestonePlaceholders = milestoneSeeds
            .map(() => "(?, ?, ?, ?, ?, ?)")
            .join(", ");
        const milestoneParams = milestoneSeeds.flatMap((m) => [
            newAllocationId,
            m.stageOrder,
            m.title,
            m.dueDate,
            m.completedAt,
            m.status,
        ]);
        await connection.execute(
            `INSERT INTO allocation_milestones
                (allocation_id, stage_order, title, due_date, completed_at, status)
             VALUES ${milestonePlaceholders}`,
            milestoneParams
        );

        // Update new project availability for single-team projects
        if (!newProject.allow_multiple_teams) {
            await connection.execute(
                `UPDATE project_ideas SET availability_status = 'FACULTY_ASSIGNED' WHERE id = ?`,
                [newProjectId]
            );
        }

        // Update student/faculty profiles
        const studentIds = [];
        if (targetType === "TEAM" && targetId) {
            const [members] = await connection.execute(
                `SELECT student_id FROM team_members WHERE team_id = ?`,
                [targetId]
            );
            studentIds.push(...members.map((m) => m.student_id));
        } else if (targetId) {
            studentIds.push(targetId);
        }

        if (studentIds.length > 0 && resolvedFacultyId) {
            const placeholders = studentIds.map(() => "?").join(", ");
            await connection.execute(
                `UPDATE student_profiles SET assigned_faculty_id = ? WHERE user_id IN (${placeholders})`,
                [resolvedFacultyId, ...studentIds]
            );
        }

        // Mark concern as resolved
        const nowSql = new Date().toISOString().slice(0, 19).replace("T", " ");
        await connection.execute(
            `UPDATE student_concerns
             SET status = 'APPROVED',
                 resolved_at = ?
             WHERE id = ?`,
            [nowSql, concernId]
        );

        // Notify students of reassignment
        if (studentIds.length > 0) {
            const placeholders = studentIds.map(() => "(?, ?, ?)").join(", ");
            const params = studentIds.flatMap((uid) => [
                uid,
                "Project Reassigned",
                `You have been reassigned from ${concern.project_code} to ${newProject.project_code} (${allocationCode}).`,
            ]);
            await connection.execute(
                `INSERT INTO notifications (recipient_user_id, title, message) VALUES ${placeholders}`,
                params
            );
        }

        await connection.commit();

        return {
            concernId,
            newAllocationId,
            allocationCode: allocationCode,
            newProject: {
                id: newProject.id,
                projectCode: newProject.project_code,
                title: newProject.title,
            },
            facultyId: resolvedFacultyId,
            studentIds,
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// ---------------------------------------------------------------------------
// Concern statistics for dashboard KPI cards
// ---------------------------------------------------------------------------
export const getConcernStats = async (actorUser) => {
    const scopeWhere = actorUser.role === "STUDENT"
        ? "WHERE sc.student_id = ?"
        : actorUser.role === "FACULTY"
            ? "WHERE sc.faculty_id = ?"
            : "";
    const scopeParams = scopeWhere ? [actorUser.id] : [];

    const [rows] = await db.execute(
        `SELECT
            COUNT(*) AS total,
            SUM(CASE WHEN sc.status = 'PENDING_REVIEW' THEN 1 ELSE 0 END) AS pendingReview,
            SUM(CASE WHEN sc.status = 'UNDER_DISCUSSION' THEN 1 ELSE 0 END) AS underDiscussion,
            SUM(CASE WHEN sc.status = 'APPROVED' THEN 1 ELSE 0 END) AS approved,
            SUM(CASE WHEN sc.status = 'REJECTED' THEN 1 ELSE 0 END) AS rejected,
            SUM(
                CASE WHEN sc.status = 'APPROVED'
                     AND YEAR(sc.resolved_at) = YEAR(CURDATE())
                     AND MONTH(sc.resolved_at) = MONTH(CURDATE())
                THEN 1 ELSE 0 END
            ) AS approvedThisMonth,
            AVG(
                CASE WHEN sc.resolved_at IS NOT NULL
                THEN TIMESTAMPDIFF(HOUR, sc.submitted_at, sc.resolved_at)
                ELSE NULL END
            ) AS avgResponseHours
         FROM student_concerns sc
         ${scopeWhere}`,
        scopeParams
    );

    const s = rows[0] || {};
    return {
        total: Number(s.total || 0),
        pendingReview: Number(s.pendingReview || 0),
        underDiscussion: Number(s.underDiscussion || 0),
        approved: Number(s.approved || 0),
        rejected: Number(s.rejected || 0),
        approvedThisMonth: Number(s.approvedThisMonth || 0),
        avgResponseHours:
            s.avgResponseHours !== null && s.avgResponseHours !== undefined
                ? Number(Number(s.avgResponseHours).toFixed(1))
                : null,
    };
};

// ---------------------------------------------------------------------------
// Export role-scoped concerns list (all matching rows, up to 2000)
// ---------------------------------------------------------------------------
export const listConcernsForExport = async (filters, actorUser) => {
    const result = await listConcerns(
        {
            page: 1,
            limit: 100,
            search: filters.search,
            status: filters.status,
            category: filters.category,
        },
        actorUser
    );
    const allConcerns = [...(result.concerns || [])];
    const totalPages = result.pagination?.totalPages || 1;
    for (let page = 2; page <= Math.min(totalPages, 20); page++) {
        const next = await listConcerns(
            {
                page,
                limit: 100,
                search: filters.search,
                status: filters.status,
                category: filters.category,
            },
            actorUser
        );
        allConcerns.push(...(next.concerns || []));
    }
    return allConcerns;
};