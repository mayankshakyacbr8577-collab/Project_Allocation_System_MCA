import crypto from "crypto";
import ExcelJS from "exceljs";
import { db } from "../config/db.js";
import {
    buildMilestoneSeedRows,
    computeAllocationProgress,
    formatAllocationCode,
    MILESTONE_STAGES,
    toSqlDate,
    VALID_ALLOCATION_STATUSES,
    VALID_ALLOCATION_TYPES,
    VALID_MILESTONE_STATUSES
} from "../utils/allocationHelper.js";

/**
 * Custom error carrying an HTTP status code for clean controller responses.
 */
export class AppError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "AppError";
        this.statusCode = statusCode;
    }
}

const ACTIVE_ALLOCATION_STATUSES = ["PENDING_APPROVAL", "ASSIGNED", "IN_PROGRESS"];

/**
 * Safely inserts notifications without breaking the outer transaction if optional recipients are empty.
 */
export const insertNotifications = async (connection, recipientUserIds, title, message) => {
    const uniqueIds = [...new Set(recipientUserIds.filter(Boolean))];
    if (uniqueIds.length === 0) return;

    const placeholders = uniqueIds.map(() => "(?, ?, ?)").join(", ");
    const params = uniqueIds.flatMap((uid) => [uid, title, message]);

    await connection.execute(
        `INSERT INTO notifications (recipient_user_id, title, message) VALUES ${placeholders}`,
        params
    );
};

/**
 * Checks whether a team or student already holds an active project allocation (locked for concurrency).
 */
const assertTargetHasNoActiveAllocation = async (connection, targetType, targetId) => {
    if (targetType === "TEAM") {
        const [teamRows] = await connection.execute(
            `SELECT id, team_name, batch FROM teams WHERE id = ? LIMIT 1 FOR UPDATE`,
            [targetId]
        );
        if (teamRows.length === 0) {
            throw new AppError(`Team with ID ${targetId} was not found.`, 404);
        }

        const [teamAllocations] = await connection.execute(
            `SELECT id, allocation_code
             FROM project_allocations
             WHERE target_type = 'TEAM'
               AND team_id = ?
               AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
             LIMIT 1 FOR UPDATE`,
            [targetId]
        );
        if (teamAllocations.length > 0) {
            throw new AppError(
                `Team "${teamRows[0].team_name}" already has an active allocation (${teamAllocations[0].allocation_code}).`,
                409
            );
        }

        const [memberConflicts] = await connection.execute(
            `SELECT u.name, pa.allocation_code
             FROM team_members tm
             INNER JOIN users u ON u.id = tm.student_id
             LEFT JOIN team_members tm2 ON tm2.student_id = tm.student_id
             INNER JOIN project_allocations pa
               ON (
                   (pa.target_type = 'STUDENT' AND pa.student_id = tm.student_id)
                   OR (pa.target_type = 'TEAM' AND pa.team_id = tm2.team_id)
               )
             WHERE tm.team_id = ?
               AND pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
             LIMIT 1`,
            [targetId]
        );
        if (memberConflicts.length > 0) {
            throw new AppError(
                `Team member "${memberConflicts[0].name}" already has an active allocation (${memberConflicts[0].allocation_code}).`,
                409
            );
        }

        const [members] = await connection.execute(
            `SELECT student_id FROM team_members WHERE team_id = ?`,
            [targetId]
        );
        return {
            targetName: teamRows[0].team_name,
            defaultBatch: teamRows[0].batch,
            studentIds: members.map((m) => m.student_id)
        };
    }

    const [studentRows] = await connection.execute(
        `SELECT u.id, u.name, sp.batch
         FROM users u
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         WHERE u.id = ? AND u.role = 'STUDENT'
         LIMIT 1 FOR UPDATE`,
        [targetId]
    );
    if (studentRows.length === 0) {
        throw new AppError(`Student with ID ${targetId} was not found.`, 404);
    }

    const [studentAllocations] = await connection.execute(
        `SELECT pa.id, pa.allocation_code
         FROM project_allocations pa
         WHERE pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
           AND (
               (pa.target_type = 'STUDENT' AND pa.student_id = ?)
               OR (pa.target_type = 'TEAM' AND pa.team_id IN (
                   SELECT tm.team_id FROM team_members tm WHERE tm.student_id = ?
               ))
           )
         LIMIT 1 FOR UPDATE`,
        [targetId, targetId]
    );
    if (studentAllocations.length > 0) {
        throw new AppError(
            `Student "${studentRows[0].name}" already has an active allocation (${studentAllocations[0].allocation_code}).`,
            409
        );
    }

    return {
        targetName: studentRows[0].name,
        defaultBatch: studentRows[0].batch || "2025-27",
        studentIds: [Number(targetId)]
    };
};

/**
 * Core reusable transactional helper (also usable by Person 5 during concern reassignment).
 * Expects caller to manage connection transaction (beginTransaction / commit / rollback).
 */
export const createAllocationWithMilestones = async (
    connection,
    {
        projectId,
        targetType,
        targetId,
        facultyId,
        allocationType,
        batch,
        assignedDate,
        deadlineDate = null,
        remarks = null,
        pendingApproval = false,
        nextAvailabilityStatus = "FACULTY_ASSIGNED"
    }
) => {
    if (!["TEAM", "STUDENT"].includes(targetType)) {
        throw new AppError("Target type must be TEAM or STUDENT.", 400);
    }
    if (!VALID_ALLOCATION_TYPES.includes(allocationType)) {
        throw new AppError("Invalid allocation type.", 400);
    }

    const targetMeta = await assertTargetHasNoActiveAllocation(connection, targetType, targetId);

    const assignedDateSql = toSqlDate(assignedDate) || toSqlDate(new Date());
    const deadlineDateSql = toSqlDate(deadlineDate);
    if (deadlineDate && !deadlineDateSql) {
        throw new AppError("Invalid deadline date format.", 400);
    }
    if (deadlineDateSql && deadlineDateSql < assignedDateSql) {
        throw new AppError("Project deadline cannot be earlier than the assignment date.", 400);
    }

    const initialStatus = pendingApproval ? "PENDING_APPROVAL" : "ASSIGNED";
    const milestoneSeeds = buildMilestoneSeedRows({
        assignedDate: assignedDateSql,
        deadlineDate: deadlineDateSql,
        pendingApproval
    });
    const { progressPercent } = computeAllocationProgress(
        milestoneSeeds.map((m) => ({ status: m.status })),
        initialStatus
    );

    const tempCode = `TMP-${crypto.randomUUID().slice(0, 12)}`;
    const resolvedBatch = (batch || targetMeta.defaultBatch || "2025-27").trim();

    const [insertResult] = await connection.execute(
        `INSERT INTO project_allocations (
            allocation_code, project_id, target_type, team_id, student_id,
            faculty_id, allocation_type, status, progress_percent,
            batch, assigned_date, deadline_date, remarks
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            tempCode,
            projectId,
            targetType,
            targetType === "TEAM" ? targetId : null,
            targetType === "STUDENT" ? targetId : null,
            facultyId,
            allocationType,
            initialStatus,
            progressPercent,
            resolvedBatch,
            assignedDateSql,
            deadlineDateSql,
            remarks ? String(remarks).trim() : null
        ]
    );

    const allocationId = insertResult.insertId;
    const allocationCode = formatAllocationCode(allocationId);

    await connection.execute(
        `UPDATE project_allocations SET allocation_code = ? WHERE id = ?`,
        [allocationCode, allocationId]
    );

    const milestonePlaceholders = milestoneSeeds
        .map(() => "(?, ?, ?, ?, ?, ?)")
        .join(", ");
    const milestoneParams = milestoneSeeds.flatMap((m) => [
        allocationId,
        m.stageOrder,
        m.title,
        m.dueDate,
        m.completedAt,
        m.status
    ]);

    await connection.execute(
        `INSERT INTO allocation_milestones
            (allocation_id, stage_order, title, due_date, completed_at, status)
         VALUES ${milestonePlaceholders}`,
        milestoneParams
    );

    await connection.execute(
        `UPDATE project_ideas SET availability_status = ? WHERE id = ?`,
        [nextAvailabilityStatus, projectId]
    );

    if (facultyId) {
        if (targetType === "TEAM") {
            await connection.execute(
                `UPDATE teams SET assigned_faculty_id = ? WHERE id = ?`,
                [facultyId, targetId]
            );
        }
        if (targetMeta.studentIds.length > 0) {
            const studentPlaceholders = targetMeta.studentIds.map(() => "?").join(", ");
            await connection.execute(
                `UPDATE student_profiles
                 SET assigned_faculty_id = ?
                 WHERE user_id IN (${studentPlaceholders})`,
                [facultyId, ...targetMeta.studentIds]
            );
        }
    }

    return {
        id: allocationId,
        allocationCode,
        targetType,
        targetId,
        targetName: targetMeta.targetName,
        studentIds: targetMeta.studentIds,
        status: initialStatus,
        progressPercent,
        batch: resolvedBatch,
        assignedDate: assignedDateSql,
        deadlineDate: deadlineDateSql
    };
};

/**
 * Fetches approved projects, teams, and students for the Faculty 2-Step Assignment wizard.
 */
export const getAssignmentOptions = async () => {
    // Execute all independent queries in parallel to minimize remote DB RTTs
    const [
        [projects],
        [techRows],
        [teams],
        [students],
        [facultyRows],
        [batchRows]
    ] = await Promise.all([
        db.execute(
            `SELECT
                pi.id,
                pi.project_code AS projectCode,
                pi.title,
                pi.description,
                pi.contributor_type AS contributorType,
                pi.faculty_id AS contributorFacultyId,
                pi.difficulty,
                pi.approval_status AS approvalStatus,
                pi.availability_status AS availabilityStatus,
                pi.allow_multiple_teams AS allowMultipleTeams,
                MAX(cat.label) AS category,
                MAX(sdg.code) AS sdgCode,
                MAX(sdg.label) AS sdgLabel,
                MAX(dom.label) AS domain,
                COUNT(DISTINCT CASE WHEN pa.status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS') THEN pa.id END) AS activeAllocationsCount
             FROM project_ideas pi
             LEFT JOIN lookup_tags cat ON cat.id = pi.category_id
             LEFT JOIN lookup_tags sdg ON sdg.id = pi.sdg_id
             LEFT JOIN lookup_tags dom ON dom.id = pi.domain_id
             LEFT JOIN project_allocations pa ON pa.project_id = pi.id
             WHERE pi.approval_status = 'APPROVED' AND pi.deleted_at IS NULL
             GROUP BY
                pi.id, pi.project_code, pi.title, pi.description,
                pi.contributor_type, pi.faculty_id, pi.difficulty,
                pi.approval_status, pi.availability_status, pi.allow_multiple_teams, pi.created_at
             ORDER BY pi.created_at DESC, pi.id DESC`
        ),
        db.execute(
            `SELECT project_id AS projectId, tech_name AS techName FROM project_tech_tags`
        ),
        db.execute(
            `SELECT
                t.id,
                t.team_code AS teamCode,
                t.team_name AS teamName,
                t.batch,
                leader.name AS leaderName,
                COUNT(DISTINCT tm.student_id) AS memberCount,
                MAX(CASE WHEN pa.status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS') THEN pa.allocation_code END) AS activeAllocationCode
             FROM teams t
             INNER JOIN users leader ON leader.id = t.leader_student_id
             LEFT JOIN team_members tm ON tm.team_id = t.id
             LEFT JOIN project_allocations pa
               ON pa.target_type = 'TEAM' AND pa.team_id = t.id AND pa.status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS')
             GROUP BY t.id, t.team_code, t.team_name, t.batch, leader.name
             ORDER BY t.team_code ASC`
        ),
        db.execute(
            `SELECT
                u.id,
                u.name,
                u.email,
                u.college_id AS collegeId,
                u.section,
                COALESCE(MAX(sp.batch), '2025-27') AS batch,
                MAX(sp.semester) AS semester,
                MAX(tm.team_id) AS teamId,
                MAX(CASE WHEN pa.status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS') THEN pa.allocation_code END) AS activeAllocationCode
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             LEFT JOIN team_members tm ON tm.student_id = u.id
             LEFT JOIN project_allocations pa
               ON (
                   (pa.target_type = 'STUDENT' AND pa.student_id = u.id)
                   OR (pa.target_type = 'TEAM' AND pa.team_id = tm.team_id)
               )
               AND pa.status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS')
             WHERE u.role = 'STUDENT' AND u.account_status IN ('ACTIVE', 'PENDING_ACTIVATION')
             GROUP BY u.id, u.name, u.email, u.college_id, u.section
             ORDER BY u.name ASC`
        ),
        db.execute(
            `SELECT
                u.id,
                u.name,
                u.email,
                u.college_id AS collegeId,
                MAX(fp.department) AS department,
                COALESCE(MAX(fp.designation), 'Faculty') AS designation,
                COALESCE(MAX(fp.max_supervision_limit), 10) AS maxSupervisionLimit,
                COUNT(DISTINCT CASE WHEN pa.status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS') THEN pa.id END) AS activeSupervisions
             FROM users u
             LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
             LEFT JOIN project_allocations pa ON pa.faculty_id = u.id
             WHERE u.role = 'FACULTY' AND u.account_status = 'ACTIVE'
             GROUP BY u.id, u.name, u.email, u.college_id
             ORDER BY u.name ASC`
        ),
        db.execute(
            `SELECT DISTINCT batch
             FROM (
                 SELECT batch FROM student_profiles WHERE batch IS NOT NULL AND TRIM(batch) <> ''
                 UNION
                 SELECT batch FROM teams WHERE batch IS NOT NULL AND TRIM(batch) <> ''
                 UNION
                 SELECT batch FROM project_allocations WHERE batch IS NOT NULL AND TRIM(batch) <> ''
             ) AS all_batches
             ORDER BY batch DESC`
        )
    ]);

    const techMap = new Map();
    for (const row of techRows) {
        if (!techMap.has(row.projectId)) techMap.set(row.projectId, []);
        techMap.get(row.projectId).push(row.techName);
    }

    const formattedProjects = projects.map((p) => ({
        ...p,
        allowMultipleTeams: Boolean(p.allowMultipleTeams),
        activeAllocationsCount: Number(p.activeAllocationsCount || 0),
        techStack: techMap.get(p.id) || []
    }));

    const batches = batchRows.map((row) => row.batch).filter(Boolean);
    return {
        projects: formattedProjects,
        teams: teams.map((t) => ({
            ...t,
            memberCount: Number(t.memberCount || 0),
            hasActiveAllocation: Boolean(t.activeAllocationCode)
        })),
        students: students.map((s) => ({
            ...s,
            hasActiveAllocation: Boolean(s.activeAllocationCode)
        })),
        faculty: facultyRows.map((f) => ({
            ...f,
            maxSupervisionLimit: Number(f.maxSupervisionLimit || 10),
            activeSupervisions: Number(f.activeSupervisions || 0)
        })),
        batches: batches.length > 0 ? batches : ["2025-27"]
    };
};

/**
 * Faculty multi-target project assignment inside a single ACID transaction.
 */
export const facultyAssignProject = async ({
    projectId,
    targets,
    facultyId,
    actorUser,
    batch,
    assignedDate,
    deadlineDate,
    remarks
}) => {
    if (!projectId) {
        throw new AppError("Please select a project idea.", 400);
    }
    if (!Array.isArray(targets) || targets.length === 0) {
        throw new AppError("Please select at least one team or individual student.", 400);
    }

    const deduplicatedTargets = [];
    const seenKeys = new Set();
    for (const t of targets) {
        const key = `${t.targetType}:${Number(t.targetId)}`;
        if (!["TEAM", "STUDENT"].includes(t.targetType) || !Number.isInteger(Number(t.targetId))) {
            throw new AppError("Invalid assignment target payload.", 400);
        }
        if (!seenKeys.has(key)) {
            seenKeys.add(key);
            deduplicatedTargets.push({ targetType: t.targetType, targetId: Number(t.targetId) });
        }
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        let resolvedFacultyId = null;
        if (actorUser?.role === "FACULTY") {
            resolvedFacultyId = actorUser.id;
        } else if (facultyId !== null && facultyId !== undefined && String(facultyId).trim() !== "") {
            const candidateId = Number(facultyId);
            if (!Number.isInteger(candidateId) || candidateId <= 0) {
                throw new AppError("Invalid faculty mentor selection.", 400);
            }
            const [facultyRows] = await connection.execute(
                `SELECT id FROM users WHERE id = ? AND role = 'FACULTY' AND account_status = 'ACTIVE' LIMIT 1`,
                [candidateId]
            );
            if (facultyRows.length === 0) {
                throw new AppError("Selected faculty mentor was not found or is inactive.", 400);
            }
            resolvedFacultyId = candidateId;
        }

        const [projectRows] = await connection.execute(
            `SELECT id, project_code, title, approval_status, availability_status, allow_multiple_teams
             FROM project_ideas
             WHERE id = ? AND deleted_at IS NULL
             LIMIT 1 FOR UPDATE`,
            [projectId]
        );
        if (projectRows.length === 0) {
            throw new AppError("Selected project idea was not found.", 404);
        }

        const project = projectRows[0];
        if (project.approval_status !== "APPROVED") {
            throw new AppError("Only approved project ideas can be assigned.", 400);
        }

        if (!project.allow_multiple_teams) {
            if (deduplicatedTargets.length > 1) {
                throw new AppError(
                    `Project "${project.project_code}" does not allow multiple teams/targets.`,
                    409
                );
            }
            const [existingActive] = await connection.execute(
                `SELECT allocation_code
                 FROM project_allocations
                 WHERE project_id = ?
                   AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
                 LIMIT 1 FOR UPDATE`,
                [projectId]
            );
            if (existingActive.length > 0) {
                throw new AppError(
                    `Project "${project.project_code}" is already assigned (${existingActive[0].allocation_code}) and does not allow multiple teams.`,
                    409
                );
            }
        }

        const createdAllocations = [];
        const allNotifiedStudents = [];

        for (const target of deduplicatedTargets) {
            const created = await createAllocationWithMilestones(connection, {
                projectId: project.id,
                targetType: target.targetType,
                targetId: target.targetId,
                facultyId: resolvedFacultyId,
                allocationType: "FACULTY_ASSIGNED",
                batch,
                assignedDate,
                deadlineDate,
                remarks,
                pendingApproval: false,
                nextAvailabilityStatus: project.allow_multiple_teams ? "AVAILABLE" : "FACULTY_ASSIGNED"
            });
            createdAllocations.push(created);
            allNotifiedStudents.push(...created.studentIds);
        }

        await insertNotifications(
            connection,
            allNotifiedStudents,
            "Project Assigned",
            `You have been assigned project "${project.title}" (${project.project_code}).`
        );

        if (resolvedFacultyId && Number(resolvedFacultyId) !== Number(actorUser?.id)) {
            await insertNotifications(
                connection,
                [resolvedFacultyId],
                "Assigned as Faculty Mentor",
                `You have been assigned to supervise "${project.title}" (${project.project_code}) for ${createdAllocations.length} target(s).`
            );
        }

        await connection.commit();

        return {
            project: {
                id: project.id,
                projectCode: project.project_code,
                title: project.title
            },
            allocations: createdAllocations
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/**
 * Student self-selection with SELECT ... FOR UPDATE concurrency protection (NFR-02).
 */
export const studentSelectProject = async ({ studentUserId, projectId, remarks = null }) => {
    if (!projectId) {
        throw new AppError("Project ID is required.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        // Enforce configurable business rules (BR-01, BR-02, BR-03)
        const [settingsRows] = await connection.execute(
            `SELECT selection_deadline, allow_student_self_selection, require_faculty_approval
             FROM system_settings
             WHERE id = 1
             LIMIT 1`
        );
        const settings = settingsRows[0] || {
            selection_deadline: null,
            allow_student_self_selection: 1,
            require_faculty_approval: 0
        };

        if (!settings.allow_student_self_selection) {
            throw new AppError("Student self-selection is currently disabled by department settings.", 403);
        }

        if (settings.selection_deadline) {
            const todaySql = toSqlDate(new Date());
            const deadlineSql = toSqlDate(settings.selection_deadline);
            if (deadlineSql && todaySql > deadlineSql) {
                throw new AppError(
                    `The project self-selection deadline (${deadlineSql}) has passed.`,
                    403
                );
            }
        }

        // Row-level lock on project_ideas to prevent concurrent conflicting selections
        const [projectRows] = await connection.execute(
            `SELECT id, project_code, title, faculty_id, approval_status, availability_status, allow_multiple_teams
             FROM project_ideas
             WHERE id = ? AND deleted_at IS NULL
             LIMIT 1 FOR UPDATE`,
            [projectId]
        );
        if (projectRows.length === 0) {
            throw new AppError("Project idea not found.", 404);
        }

        const project = projectRows[0];
        if (project.approval_status !== "APPROVED") {
            throw new AppError("This project idea has not been approved yet.", 400);
        }

        const isAvailableForSelection =
            project.availability_status === "AVAILABLE" ||
            (Boolean(project.allow_multiple_teams) && project.availability_status === "SELECTED");

        if (!isAvailableForSelection) {
            throw new AppError(
                `Project "${project.project_code}" is no longer available for selection.`,
                409
            );
        }

        // Determine if student belongs to a team
        const [teamMemberships] = await connection.execute(
            `SELECT t.id AS team_id, t.team_name, t.leader_student_id, t.assigned_faculty_id, t.batch,
                    leader.name AS leader_name
             FROM team_members tm
             INNER JOIN teams t ON t.id = tm.team_id
             INNER JOIN users leader ON leader.id = t.leader_student_id
             WHERE tm.student_id = ?
             LIMIT 1`,
            [studentUserId]
        );

        let targetType = "STUDENT";
        let targetId = studentUserId;
        let resolvedBatch = null;
        let supervisorId = project.faculty_id || null;
        let teamLeaderName = "";

        if (teamMemberships.length > 0) {
            const team = teamMemberships[0];
            if (Number(team.leader_student_id) !== Number(studentUserId)) {
                throw new AppError(
                    `Only your team leader can select a project for "${team.team_name}".`,
                    403
                );
            }
            targetType = "TEAM";
            targetId = team.team_id;
            resolvedBatch = team.batch;
            supervisorId = supervisorId || team.assigned_faculty_id || null;
            teamLeaderName = team.leader_name || "Your Team Leader";
        } else {
            const [profileRows] = await connection.execute(
                `SELECT batch, assigned_faculty_id FROM student_profiles WHERE user_id = ? LIMIT 1`,
                [studentUserId]
            );
            resolvedBatch = profileRows[0]?.batch || "2025-27";
            supervisorId = supervisorId || profileRows[0]?.assigned_faculty_id || null;
        }

        const pendingApproval = Boolean(settings.require_faculty_approval);
        const created = await createAllocationWithMilestones(connection, {
            projectId: project.id,
            targetType,
            targetId,
            facultyId: supervisorId,
            allocationType: "STUDENT_SELECTED",
            batch: resolvedBatch,
            assignedDate: toSqlDate(new Date()),
            deadlineDate: settings.selection_deadline ? toSqlDate(settings.selection_deadline) : null,
            remarks,
            pendingApproval,
            nextAvailabilityStatus: project.allow_multiple_teams ? "AVAILABLE" : "SELECTED"
        });

        if (targetType === "TEAM" && created.studentIds.length > 0) {
            await insertNotifications(
                connection,
                created.studentIds,
                "Project Selected by Team Leader",
                `${teamLeaderName} selected project "${project.title}" (${project.project_code}) for team "${created.targetName}".`
            );
        }

        if (supervisorId) {
            await insertNotifications(
                connection,
                [supervisorId],
                pendingApproval ? "Project Selection Pending Approval" : "New Student Project Selection",
                `${created.targetName} selected "${project.title}" (${project.project_code}).`
            );
        } else {
            const [adminUsers] = await connection.execute(
                `SELECT id FROM users WHERE role = 'ADMIN' AND account_status = 'ACTIVE'`
            );
            await insertNotifications(
                connection,
                adminUsers.map((u) => u.id),
                "Project Selected — Mentor Needed",
                `${created.targetName} selected "${project.title}" (${project.project_code}). No faculty mentor is assigned yet.`
            );
        }

        await connection.commit();
        return created;
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/**
 * Faculty/Admin approves or rejects a PENDING_APPROVAL student self-selection.
 */
export const decidePendingAllocation = async ({ allocationId, decision, actorUser, remarks }) => {
    if (!["APPROVE", "REJECT"].includes(decision)) {
        throw new AppError("Decision must be APPROVE or REJECT.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT pa.*, pi.title AS project_title, pi.project_code
             FROM project_allocations pa
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE pa.id = ?
             LIMIT 1 FOR UPDATE`,
            [allocationId]
        );
        if (rows.length === 0) {
            throw new AppError("Allocation record not found.", 404);
        }

        const allocation = rows[0];
        if (actorUser.role === "FACULTY" && Number(allocation.faculty_id) !== Number(actorUser.id)) {
            throw new AppError("You can only review allocations assigned to you.", 403);
        }
        if (allocation.status !== "PENDING_APPROVAL") {
            throw new AppError("Only allocations pending approval can be reviewed.", 400);
        }

        const studentRecipients = [];
        if (allocation.target_type === "TEAM" && allocation.team_id) {
            const [members] = await connection.execute(
                `SELECT student_id FROM team_members WHERE team_id = ?`,
                [allocation.team_id]
            );
            studentRecipients.push(...members.map((m) => m.student_id));
        } else if (allocation.student_id) {
            studentRecipients.push(allocation.student_id);
        }

        if (decision === "APPROVE") {
            const today = toSqlDate(new Date());
            await connection.execute(
                `UPDATE allocation_milestones
                 SET status = 'COMPLETED', completed_at = ?
                 WHERE allocation_id = ? AND stage_order = 1`,
                [today, allocationId]
            );
            await connection.execute(
                `UPDATE allocation_milestones
                 SET status = 'CURRENT'
                 WHERE allocation_id = ? AND stage_order = 2`,
                [allocationId]
            );
            const initialProgress = Math.round((1 / MILESTONE_STAGES.length) * 100);
            await connection.execute(
                `UPDATE project_allocations
                 SET status = 'IN_PROGRESS',
                     progress_percent = ?,
                     remarks = COALESCE(?, remarks)
                 WHERE id = ?`,
                [initialProgress, remarks ? String(remarks).trim() : null, allocationId]
            );

            await insertNotifications(
                connection,
                studentRecipients,
                "Project Selection Approved",
                `Your selection of "${allocation.project_title}" (${allocation.allocation_code}) was approved.`
            );
        } else {
            await connection.execute(
                `UPDATE project_allocations
                 SET status = 'CHANGED',
                     progress_percent = 0,
                     remarks = COALESCE(?, remarks)
                 WHERE id = ?`,
                [remarks ? String(remarks).trim() : "Selection rejected by faculty", allocationId]
            );

            // Revert project availability if no active allocations remain on this project
            const [remaining] = await connection.execute(
                `SELECT id FROM project_allocations
                 WHERE project_id = ? AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')
                 LIMIT 1`,
                [allocation.project_id]
            );
            if (remaining.length === 0) {
                await connection.execute(
                    `UPDATE project_ideas SET availability_status = 'AVAILABLE' WHERE id = ?`,
                    [allocation.project_id]
                );
            }

            await insertNotifications(
                connection,
                studentRecipients,
                "Project Selection Rejected",
                `Your selection request for "${allocation.project_title}" (${allocation.allocation_code}) was declined.`
            );
        }

        await connection.commit();
        return getAllocationById(allocationId, actorUser);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/**
 * Shared filter builder for both ledger listing and Excel export.
 */
const buildLedgerWhereClause = (filters, actorUser) => {
    const conditions = [];
    const params = [];

    if (actorUser.role === "FACULTY" && filters.scope !== "all") {
        conditions.push("pa.faculty_id = ?");
        params.push(actorUser.id);
    }

    if (filters.batch) {
        conditions.push("pa.batch = ?");
        params.push(filters.batch);
    }

    if (filters.allocationType && VALID_ALLOCATION_TYPES.includes(filters.allocationType)) {
        conditions.push("pa.allocation_type = ?");
        params.push(filters.allocationType);
    }

    if (filters.status && VALID_ALLOCATION_STATUSES.includes(filters.status)) {
        conditions.push("pa.status = ?");
        params.push(filters.status);
    }

    if (filters.search && filters.search.trim()) {
        const term = `%${filters.search.trim()}%`;
        conditions.push(
            `(pa.allocation_code LIKE ?
              OR pi.title LIKE ?
              OR pi.project_code LIKE ?
              OR t.team_name LIKE ?
              OR t.team_code LIKE ?
              OR stu.name LIKE ?
              OR stu.college_id LIKE ?
              OR fac.name LIKE ?)`
        );
        params.push(term, term, term, term, term, term, term, term);
    }

    return {
        whereSql: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
        params
    };
};

/**
 * Queries the auditable allocation ledger with 4 KPI counters, filters, and pagination.
 */
export const getAllocationLedger = async (filters, actorUser) => {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 10));
    const offset = (page - 1) * limit;

    // Summary counters scoped to the user role (Admin = department-wide, Faculty = supervised)
    const scopeWhere = actorUser.role === "FACULTY" && filters.scope !== "all"
        ? "WHERE faculty_id = ?"
        : "";
    const scopeParams = scopeWhere ? [actorUser.id] : [];

    const { whereSql, params } = buildLedgerWhereClause(filters, actorUser);

    const baseFrom = `
        FROM project_allocations pa
        INNER JOIN project_ideas pi ON pi.id = pa.project_id
        LEFT JOIN users fac ON fac.id = pa.faculty_id
        LEFT JOIN teams t ON t.id = pa.team_id
        LEFT JOIN users stu ON stu.id = pa.student_id
    `;

    const [
        [summaryRows],
        [batchRows],
        [countRows],
        [rows]
    ] = await Promise.all([
        db.execute(
            `SELECT
                COUNT(*) AS total,
                SUM(CASE WHEN allocation_type = 'STUDENT_SELECTED' THEN 1 ELSE 0 END) AS studentSelected,
                SUM(CASE WHEN allocation_type = 'FACULTY_ASSIGNED' THEN 1 ELSE 0 END) AS facultyAssigned,
                SUM(CASE WHEN allocation_type = 'FACULTY_REASSIGNED' THEN 1 ELSE 0 END) AS reassigned
             FROM project_allocations
             ${scopeWhere}`,
            scopeParams
        ),
        db.execute(
            `SELECT DISTINCT batch FROM project_allocations ${scopeWhere} ORDER BY batch DESC`,
            scopeParams
        ),
        db.execute(
            `SELECT COUNT(*) AS totalCount ${baseFrom} ${whereSql}`,
            params
        ),
        db.query(
            `SELECT
                pa.id,
                pa.allocation_code AS allocationCode,
                pa.project_id AS projectId,
                pi.project_code AS projectCode,
                pi.title AS projectTitle,
                pa.target_type AS targetType,
                pa.team_id AS teamId,
                pa.student_id AS studentId,
                COALESCE(t.team_name, stu.name) AS targetName,
                COALESCE(t.team_code, stu.college_id) AS targetCode,
                pa.faculty_id AS facultyId,
                fac.name AS facultyName,
                pa.allocation_type AS allocationType,
                pa.status,
                pa.progress_percent AS progressPercent,
                pa.batch,
                DATE_FORMAT(pa.assigned_date, '%Y-%m-%d') AS assignedDate,
                DATE_FORMAT(pa.deadline_date, '%Y-%m-%d') AS deadlineDate,
                pa.remarks,
                pa.created_at AS createdAt
             ${baseFrom}
             ${whereSql}
             ORDER BY pa.created_at DESC, pa.id DESC
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        )
    ]);
    const filteredTotal = Number(countRows[0]?.totalCount || 0);

    const s = summaryRows[0] || {};
    return {
        summary: {
            total: Number(s.total || 0),
            studentSelected: Number(s.studentSelected || 0),
            facultyAssigned: Number(s.facultyAssigned || 0),
            reassigned: Number(s.reassigned || 0)
        },
        batches: batchRows.map((b) => b.batch),
        allocations: rows,
        pagination: {
            page,
            limit,
            total: filteredTotal,
            totalPages: Math.max(1, Math.ceil(filteredTotal / limit))
        }
    };
};

/**
 * Fetches full details (including milestones and team members) for a single allocation.
 */
export const getAllocationById = async (allocationId, actorUser) => {
    const [rows] = await db.execute(
        `SELECT
            pa.id,
            pa.allocation_code AS allocationCode,
            pa.project_id AS projectId,
            pi.project_code AS projectCode,
            pi.title AS projectTitle,
            pi.description AS projectDescription,
            pi.difficulty,
            dom.label AS domain,
            sdg.code AS sdgCode,
            sdg.label AS sdgLabel,
            cat.label AS category,
            pa.target_type AS targetType,
            pa.team_id AS teamId,
            pa.student_id AS studentId,
            COALESCE(t.team_name, stu.name) AS targetName,
            COALESCE(t.team_code, stu.college_id) AS targetCode,
            pa.faculty_id AS facultyId,
            fac.name AS facultyName,
            fac.email AS facultyEmail,
            fp.designation AS facultyDesignation,
            fp.department AS facultyDepartment,
            fp.room_no AS facultyRoomNo,
            fp.extension_no AS facultyExtensionNo,
            pa.allocation_type AS allocationType,
            pa.status,
            pa.progress_percent AS progressPercent,
            pa.batch,
            DATE_FORMAT(pa.assigned_date, '%Y-%m-%d') AS assignedDate,
            DATE_FORMAT(pa.deadline_date, '%Y-%m-%d') AS deadlineDate,
            pa.remarks,
            pa.created_at AS createdAt
         FROM project_allocations pa
         INNER JOIN project_ideas pi ON pi.id = pa.project_id
         LEFT JOIN users fac ON fac.id = pa.faculty_id
         LEFT JOIN faculty_profiles fp ON fp.user_id = fac.id
         LEFT JOIN lookup_tags dom ON dom.id = pi.domain_id
         LEFT JOIN lookup_tags sdg ON sdg.id = pi.sdg_id
         LEFT JOIN lookup_tags cat ON cat.id = pi.category_id
         LEFT JOIN teams t ON t.id = pa.team_id
         LEFT JOIN users stu ON stu.id = pa.student_id
         WHERE pa.id = ?
         LIMIT 1`,
        [allocationId]
    );

    if (rows.length === 0) {
        throw new AppError("Allocation record not found.", 404);
    }

    const allocation = rows[0];

    const membersPromise =
        allocation.targetType === "TEAM" && allocation.teamId
            ? db.execute(
                  `SELECT u.id, u.name, u.email, u.college_id AS collegeId,
                          (t.leader_student_id = u.id) AS isLeader
                   FROM team_members tm
                   INNER JOIN users u ON u.id = tm.student_id
                   INNER JOIN teams t ON t.id = tm.team_id
                   WHERE tm.team_id = ?
                   ORDER BY isLeader DESC, u.name ASC`,
                  [allocation.teamId]
              )
            : allocation.studentId
              ? db.execute(
                    `SELECT id, name, email, college_id AS collegeId FROM users WHERE id = ? LIMIT 1`,
                    [allocation.studentId]
                )
              : Promise.resolve([[]]);

    const [[memberRows], [milestones], [techRows]] = await Promise.all([
        membersPromise,
        db.execute(
            `SELECT
                id,
                stage_order AS stageOrder,
                title,
                DATE_FORMAT(due_date, '%Y-%m-%d') AS dueDate,
                DATE_FORMAT(completed_at, '%Y-%m-%d') AS completedAt,
                status
             FROM allocation_milestones
             WHERE allocation_id = ?
             ORDER BY stage_order ASC`,
            [allocationId]
        ),
        db.execute(
            `SELECT tech_name AS techName FROM project_tech_tags WHERE project_id = ?`,
            [allocation.projectId]
        )
    ]);

    const members =
        allocation.targetType === "TEAM" && allocation.teamId
            ? memberRows.map((m) => ({ ...m, isLeader: Boolean(m.isLeader) }))
            : memberRows.map((s) => ({ ...s, isLeader: false }));

    if (actorUser.role === "STUDENT") {
        const isMember = members.some((m) => Number(m.id) === Number(actorUser.id));
        if (!isMember) {
            throw new AppError("Access denied to this allocation record.", 403);
        }
    }

    return {
        ...allocation,
        techStack: techRows.map((r) => r.techName),
        members,
        milestones
    };
};

/**
 * Generates an ExcelJS workbook buffer for the filtered allocation ledger.
 */
export const buildAllocationsExcelWorkbook = async (filters, actorUser) => {
    const { whereSql, params } = buildLedgerWhereClause(filters, actorUser);

    const [rows] = await db.query(
        `SELECT
            pa.allocation_code AS allocationCode,
            COALESCE(t.team_name, stu.name) AS targetName,
            COALESCE(t.team_code, stu.college_id) AS targetCode,
            pa.target_type AS targetType,
            pi.title AS projectTitle,
            pi.project_code AS projectCode,
            fac.name AS facultyName,
            pa.allocation_type AS allocationType,
            pa.batch,
            DATE_FORMAT(pa.assigned_date, '%Y-%m-%d') AS assignedDate,
            DATE_FORMAT(pa.deadline_date, '%Y-%m-%d') AS deadlineDate,
            pa.status,
            pa.progress_percent AS progressPercent
         FROM project_allocations pa
         INNER JOIN project_ideas pi ON pi.id = pa.project_id
         LEFT JOIN users fac ON fac.id = pa.faculty_id
         LEFT JOIN teams t ON t.id = pa.team_id
         LEFT JOIN users stu ON stu.id = pa.student_id
         ${whereSql}
         ORDER BY pa.created_at DESC, pa.id DESC`,
        params
    );

    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Project Allocation System";
    const sheet = workbook.addWorksheet("Project Allocations");

    sheet.columns = [
        { header: "Allocation ID", key: "allocationCode", width: 16 },
        { header: "Student / Team", key: "targetName", width: 26 },
        { header: "College ID / Team Code", key: "targetCode", width: 22 },
        { header: "Target Type", key: "targetType", width: 14 },
        { header: "Project Title", key: "projectTitle", width: 34 },
        { header: "Project ID", key: "projectCode", width: 16 },
        { header: "Faculty", key: "facultyName", width: 24 },
        { header: "Type", key: "allocationType", width: 20 },
        { header: "Batch", key: "batch", width: 12 },
        { header: "Assigned Date", key: "assignedDate", width: 14 },
        { header: "Deadline", key: "deadlineDate", width: 14 },
        { header: "Status", key: "status", width: 18 },
        { header: "Progress (%)", key: "progressPercent", width: 14 }
    ];

    sheet.getRow(1).font = { bold: true };
    rows.forEach((row) =>
        sheet.addRow({
            ...row,
            facultyName: row.facultyName || "No faculty assigned"
        })
    );

    return workbook;
};

/**
 * Retrieves the currently authenticated student's active project allocation & milestones.
 */
export const getStudentActiveProject = async (studentUserId) => {
    const [rows] = await db.execute(
        `SELECT pa.id
         FROM project_allocations pa
         WHERE pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
           AND (
               (pa.target_type = 'STUDENT' AND pa.student_id = ?)
               OR (pa.target_type = 'TEAM' AND pa.team_id IN (
                   SELECT tm.team_id FROM team_members tm WHERE tm.student_id = ?
               ))
           )
         ORDER BY CASE pa.status
                    WHEN 'IN_PROGRESS' THEN 1
                    WHEN 'ASSIGNED' THEN 2
                    WHEN 'PENDING_APPROVAL' THEN 3
                    ELSE 4
                  END,
                  pa.created_at DESC
         LIMIT 1`,
        [studentUserId, studentUserId]
    );

    if (rows.length === 0) {
        return null;
    }

    return getAllocationById(rows[0].id, { id: studentUserId, role: "STUDENT" });
};

/**
 * Updates a milestone stage (1..7), auto-recalculates allocation progress & status, and notifies students.
 */
export const updateMilestoneStage = async ({
    allocationId,
    stageOrder,
    status,
    dueDate,
    completedAt,
    actorUser
}) => {
    const stageNum = Number(stageOrder);
    if (!Number.isInteger(stageNum) || stageNum < 1 || stageNum > MILESTONE_STAGES.length) {
        throw new AppError(
            `Milestone stage must be an integer between 1 and ${MILESTONE_STAGES.length}.`,
            400
        );
    }
    if (status && !VALID_MILESTONE_STATUSES.includes(status)) {
        throw new AppError("Invalid milestone status.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [allocRows] = await connection.execute(
            `SELECT pa.*, pi.title AS project_title
             FROM project_allocations pa
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE pa.id = ?
             LIMIT 1 FOR UPDATE`,
            [allocationId]
        );
        if (allocRows.length === 0) {
            throw new AppError("Allocation record not found.", 404);
        }

        const allocation = allocRows[0];
        if (actorUser.role === "FACULTY" && Number(allocation.faculty_id) !== Number(actorUser.id)) {
            throw new AppError("Only the assigned faculty supervisor can update milestones.", 403);
        }
        if (allocation.status === "CHANGED" || allocation.status === "PENDING_APPROVAL") {
            throw new AppError(
                `Milestones cannot be modified while allocation status is ${allocation.status}.`,
                400
            );
        }

        const [milestoneRows] = await connection.execute(
            `SELECT id, stage_order, title, due_date, completed_at, status
             FROM allocation_milestones
             WHERE allocation_id = ?
             ORDER BY stage_order ASC
             FOR UPDATE`,
            [allocationId]
        );
        const targetMilestone = milestoneRows.find((m) => m.stage_order === stageNum);
        if (!targetMilestone) {
            throw new AppError(`Milestone stage ${stageNum} not found.`, 404);
        }

        const nextStatus = status || targetMilestone.status;
        const nextDueDate = dueDate !== undefined ? toSqlDate(dueDate) : toSqlDate(targetMilestone.due_date);
        let nextCompletedAt = toSqlDate(targetMilestone.completed_at);

        if (nextStatus === "COMPLETED") {
            nextCompletedAt = toSqlDate(completedAt) || nextCompletedAt || toSqlDate(new Date());
        } else {
            nextCompletedAt = null;
        }

        await connection.execute(
            `UPDATE allocation_milestones
             SET status = ?, due_date = ?, completed_at = ?
             WHERE id = ?`,
            [nextStatus, nextDueDate, nextCompletedAt, targetMilestone.id]
        );

        // Auto-promote the next UPCOMING stage to CURRENT when completing a stage
        if (nextStatus === "COMPLETED" && stageNum < milestoneRows.length) {
            const nextStage = milestoneRows.find((m) => m.stage_order === stageNum + 1);
            if (nextStage && nextStage.status === "UPCOMING") {
                await connection.execute(
                    `UPDATE allocation_milestones SET status = 'CURRENT' WHERE id = ?`,
                    [nextStage.id]
                );
                nextStage.status = "CURRENT";
            }
        }

        targetMilestone.status = nextStatus;

        const { progressPercent, nextStatus: nextAllocationStatus } = computeAllocationProgress(
            milestoneRows,
            allocation.status
        );

        await connection.execute(
            `UPDATE project_allocations
             SET progress_percent = ?, status = ?
             WHERE id = ?`,
            [progressPercent, nextAllocationStatus, allocationId]
        );

        const recipientIds = [];
        if (allocation.target_type === "TEAM" && allocation.team_id) {
            const [members] = await connection.execute(
                `SELECT student_id FROM team_members WHERE team_id = ?`,
                [allocation.team_id]
            );
            recipientIds.push(...members.map((m) => m.student_id));
        } else if (allocation.student_id) {
            recipientIds.push(allocation.student_id);
        }

        await insertNotifications(
            connection,
            recipientIds,
            "Milestone Updated",
            `Stage ${stageNum} ("${targetMilestone.title}") for "${allocation.project_title}" is now ${nextStatus}.`
        );

        await connection.commit();
        return getAllocationById(allocationId, actorUser);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

/**
 * Assigns or updates the faculty mentor for an existing allocation and syncs team/student profiles.
 */
export const updateAllocationFaculty = async ({ allocationId, facultyId, actorUser }) => {
    if (actorUser?.role !== "ADMIN") {
        throw new AppError("Only administrators can assign or change faculty mentors.", 403);
    }

    const normalizedFacultyId =
        facultyId === null || facultyId === undefined || String(facultyId).trim() === ""
            ? null
            : Number(facultyId);

    if (
        normalizedFacultyId !== null &&
        (!Number.isInteger(normalizedFacultyId) || normalizedFacultyId <= 0)
    ) {
        throw new AppError("Invalid faculty mentor selection.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [allocRows] = await connection.execute(
            `SELECT pa.*, pi.title AS project_title, pi.project_code
             FROM project_allocations pa
             INNER JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE pa.id = ?
             LIMIT 1 FOR UPDATE`,
            [allocationId]
        );
        if (allocRows.length === 0) {
            throw new AppError("Allocation record not found.", 404);
        }

        const allocation = allocRows[0];
        if (allocation.status === "CHANGED") {
            throw new AppError("Cannot modify the faculty mentor on a reassigned allocation.", 400);
        }

        let facultyUser = null;
        if (normalizedFacultyId !== null) {
            const [facultyRows] = await connection.execute(
                `SELECT id, name FROM users WHERE id = ? AND role = 'FACULTY' AND account_status = 'ACTIVE' LIMIT 1`,
                [normalizedFacultyId]
            );
            if (facultyRows.length === 0) {
                throw new AppError("Selected faculty mentor was not found or is inactive.", 400);
            }
            facultyUser = facultyRows[0];
        }

        await connection.execute(
            `UPDATE project_allocations SET faculty_id = ? WHERE id = ?`,
            [normalizedFacultyId, allocationId]
        );

        await connection.execute(
            `UPDATE student_concerns
             SET faculty_id = ?
             WHERE allocation_id = ? AND status IN ('PENDING_REVIEW', 'UNDER_DISCUSSION')`,
            [normalizedFacultyId, allocationId]
        );

        const studentIds = [];
        if (allocation.target_type === "TEAM" && allocation.team_id) {
            await connection.execute(
                `UPDATE teams SET assigned_faculty_id = ? WHERE id = ?`,
                [normalizedFacultyId, allocation.team_id]
            );
            const [members] = await connection.execute(
                `SELECT student_id FROM team_members WHERE team_id = ?`,
                [allocation.team_id]
            );
            studentIds.push(...members.map((m) => m.student_id));
        } else if (allocation.student_id) {
            studentIds.push(allocation.student_id);
        }

        if (studentIds.length > 0) {
            const placeholders = studentIds.map(() => "?").join(", ");
            await connection.execute(
                `UPDATE student_profiles SET assigned_faculty_id = ? WHERE user_id IN (${placeholders})`,
                [normalizedFacultyId, ...studentIds]
            );
        }

        if (facultyUser) {
            await insertNotifications(
                connection,
                [facultyUser.id],
                "Assigned as Faculty Mentor",
                `You have been assigned to mentor "${allocation.project_title}" (${allocation.allocation_code}).`
            );
            await insertNotifications(
                connection,
                studentIds,
                "Faculty Mentor Assigned",
                `${facultyUser.name} has been assigned as your faculty mentor for "${allocation.project_title}".`
            );
        }

        await connection.commit();
        return getAllocationById(allocationId, actorUser);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};
