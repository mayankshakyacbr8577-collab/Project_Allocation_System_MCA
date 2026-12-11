import { db } from "../config/db.js";
import { invalidateLookupTagsCache } from "./projectService.js";

const SETTINGS_CACHE_TTL_MS = 60_000;
let settingsCache = null;
let settingsExpiresAt = 0;

const DEFAULT_SETTINGS = {
    id: 1,
    department_name: "MCA Department",
    academic_year: "2025-26",
    project_coordinator: "Dr. Rajeev Saxena",
    selection_deadline: "2026-12-31",
    max_team_size: 4,
    team_invitation_expiry_hours: 72,
    allow_student_self_selection: true,
    require_faculty_approval: false
};

/**
 * Fetch the singleton system_settings row (auto-seeding if missing).
 */
export const getSystemSettings = async () => {
    if (settingsCache && settingsExpiresAt > Date.now()) {
        return settingsCache;
    }

    const [rows] = await db.execute(
        `SELECT
            id,
            department_name,
            academic_year,
            project_coordinator,
            DATE_FORMAT(selection_deadline, '%Y-%m-%d') AS selection_deadline,
            max_team_size,
            team_invitation_expiry_hours,
            allow_student_self_selection,
            require_faculty_approval,
            updated_at
         FROM system_settings
         WHERE id = 1
         LIMIT 1`
    );

    if (rows.length === 0) {
        await db.execute(
            `INSERT IGNORE INTO system_settings (
                id, department_name, academic_year, project_coordinator,
                selection_deadline, max_team_size, team_invitation_expiry_hours,
                allow_student_self_selection, require_faculty_approval
            ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                DEFAULT_SETTINGS.department_name,
                DEFAULT_SETTINGS.academic_year,
                DEFAULT_SETTINGS.project_coordinator,
                DEFAULT_SETTINGS.selection_deadline,
                DEFAULT_SETTINGS.max_team_size,
                DEFAULT_SETTINGS.team_invitation_expiry_hours,
                DEFAULT_SETTINGS.allow_student_self_selection,
                DEFAULT_SETTINGS.require_faculty_approval
            ]
        );
        settingsCache = { ...DEFAULT_SETTINGS };
        settingsExpiresAt = Date.now() + SETTINGS_CACHE_TTL_MS;
        return settingsCache;
    }

    const row = rows[0];
    settingsCache = {
        ...row,
        max_team_size: Number(row.max_team_size),
        team_invitation_expiry_hours: Number(row.team_invitation_expiry_hours || 72),
        allow_student_self_selection: Boolean(row.allow_student_self_selection),
        require_faculty_approval: Boolean(row.require_faculty_approval)
    };
    settingsExpiresAt = Date.now() + SETTINGS_CACHE_TTL_MS;
    return settingsCache;
};

/**
 * Update the singleton system_settings row.
 */
export const updateSystemSettings = async (payload) => {
    const current = await getSystemSettings();

    const departmentName =
        payload.department_name !== undefined
            ? String(payload.department_name).trim()
            : current.department_name;

    const academicYear =
        payload.academic_year !== undefined
            ? String(payload.academic_year).trim()
            : current.academic_year;

    const projectCoordinator =
        payload.project_coordinator !== undefined
            ? String(payload.project_coordinator).trim()
            : current.project_coordinator;

    const selectionDeadline =
        payload.selection_deadline !== undefined
            ? payload.selection_deadline || null
            : current.selection_deadline;

    const maxTeamSize =
        payload.max_team_size !== undefined
            ? Number(payload.max_team_size)
            : current.max_team_size;

    const teamInvitationExpiryHours =
        payload.team_invitation_expiry_hours !== undefined
            ? Number(payload.team_invitation_expiry_hours)
            : Number(current.team_invitation_expiry_hours || 72);

    const allowSelfSelection =
        payload.allow_student_self_selection !== undefined
            ? Boolean(payload.allow_student_self_selection)
            : current.allow_student_self_selection;

    const requireFacultyApproval =
        payload.require_faculty_approval !== undefined
            ? Boolean(payload.require_faculty_approval)
            : current.require_faculty_approval;

    if (!departmentName || !academicYear || !projectCoordinator) {
        const error = new Error(
            "Department name, academic year, and project coordinator are required."
        );
        error.statusCode = 400;
        throw error;
    }

    if (!Number.isInteger(maxTeamSize) || maxTeamSize < 1 || maxTeamSize > 10) {
        const error = new Error("Max team size must be between 1 and 10.");
        error.statusCode = 400;
        throw error;
    }

    if (
        !Number.isInteger(teamInvitationExpiryHours) ||
        teamInvitationExpiryHours < 1 ||
        teamInvitationExpiryHours > 720
    ) {
        const error = new Error("Team invitation expiry must be between 1 and 720 hours.");
        error.statusCode = 400;
        throw error;
    }

    await db.execute(
        `UPDATE system_settings
         SET department_name = ?,
             academic_year = ?,
             project_coordinator = ?,
             selection_deadline = ?,
             max_team_size = ?,
             team_invitation_expiry_hours = ?,
             allow_student_self_selection = ?,
             require_faculty_approval = ?
         WHERE id = 1`,
        [
            departmentName,
            academicYear,
            projectCoordinator,
            selectionDeadline,
            maxTeamSize,
            teamInvitationExpiryHours,
            allowSelfSelection,
            requireFacultyApproval
        ]
    );

    settingsCache = null;
    settingsExpiresAt = 0;
    return getSystemSettings();
};

/**
 * List lookup tags (CATEGORY, SDG, DOMAIN).
 */
export const listLookupTags = async ({ tagType, includeInactive = true } = {}) => {
    let query = `
        SELECT id, tag_type, code, label, is_active
        FROM lookup_tags
        WHERE 1 = 1
    `;
    const params = [];

    if (tagType) {
        query += " AND tag_type = ?";
        params.push(String(tagType).toUpperCase());
    }

    if (!includeInactive) {
        query += " AND is_active = TRUE";
    }

    query += " ORDER BY tag_type ASC, label ASC";

    const [rows] = await db.execute(query, params);
    return rows.map((row) => ({
        ...row,
        is_active: Boolean(row.is_active)
    }));
};

/**
 * Create a new lookup tag.
 */
export const createLookupTag = async ({ tag_type, code, label }) => {
    const allowedTypes = ["CATEGORY", "SDG", "DOMAIN"];
    const normalizedType = String(tag_type || "").toUpperCase();

    if (!allowedTypes.includes(normalizedType)) {
        const error = new Error("tag_type must be CATEGORY, SDG, or DOMAIN.");
        error.statusCode = 400;
        throw error;
    }

    const cleanCode = String(code || "")
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "_");
    const cleanLabel = String(label || "").trim();

    if (!cleanCode || !cleanLabel) {
        const error = new Error("Code and label are required.");
        error.statusCode = 400;
        throw error;
    }

    try {
        const [result] = await db.execute(
            `INSERT INTO lookup_tags (tag_type, code, label, is_active)
             VALUES (?, ?, ?, TRUE)`,
            [normalizedType, cleanCode.slice(0, 32), cleanLabel.slice(0, 100)]
        );

        invalidateLookupTagsCache();

        return {
            id: result.insertId,
            tag_type: normalizedType,
            code: cleanCode.slice(0, 32),
            label: cleanLabel.slice(0, 100),
            is_active: true
        };
    } catch (err) {
        if (err.code === "ER_DUP_ENTRY") {
            const error = new Error("A tag with this type and code already exists.");
            error.statusCode = 409;
            throw error;
        }
        throw err;
    }
};

/**
 * Enable or disable a lookup tag.
 */
export const updateLookupTagStatus = async (tagId, isActive) => {
    const [result] = await db.execute(
        `UPDATE lookup_tags SET is_active = ? WHERE id = ?`,
        [Boolean(isActive), tagId]
    );

    if (result.affectedRows === 0) {
        const error = new Error("Lookup tag not found.");
        error.statusCode = 404;
        throw error;
    }

    invalidateLookupTagsCache();

    const [rows] = await db.execute(
        `SELECT id, tag_type, code, label, is_active FROM lookup_tags WHERE id = ? LIMIT 1`,
        [tagId]
    );

    return {
        ...rows[0],
        is_active: Boolean(rows[0].is_active)
    };
};

