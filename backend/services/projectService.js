// Project Ideas & Marketplace — service layer (canonical schema).
//
// Canonical schema: backend/db/migrations/001_init_schema.sql
//   project_ideas: id BIGINT, project_code, title VARCHAR(200), description,
//     contributor_type ENUM('ALUMNI','FACULTY','ADMIN'), alumni_id, faculty_id,
//     category_id/sdg_id/domain_id -> lookup_tags.id,
//     difficulty ENUM('EASY','INTERMEDIATE','ADVANCED'),
//     approval_status ENUM('PENDING_REVIEW','APPROVED','REJECTED'),
//     availability_status ENUM('AVAILABLE','FACULTY_ASSIGNED','SELECTED'),
//     allow_multiple_teams BOOLEAN, created_at
//   lookup_tags: id, tag_type ENUM('CATEGORY','SDG','DOMAIN'), code, label, is_active
//   project_tech_tags: project_id BIGINT, tech_name VARCHAR(50), PK(project_id,tech_name)
//
// API-facing aliases kept for frontend compatibility (Phase 3 will align UI):
//   contributor_id  -> faculty_id (FACULTY) / alumni_id (ALUMNI) / NULL (ADMIN)
//   contributor_name-> users.name / alumni.name / 'Department Admin' (ADMIN)
//   multi_team_eligible -> allow_multiple_teams
//   tags            -> project_tech_tags.tech_name
//   *_name          -> lookup_tags.label
//
// Cross-module exports for other teammates:
//   createProjectForAlumni(payload)      -> Mahi's alumni submission module
//   validateSelectable(projectId)        -> Person 4 allocation module
//   updateAvailability(projectId, status)-> availability writer (semantics pending)
//   updateProjectStatus(projectId, status, actor)
//   getLookupTags()

import { db } from "../config/db.js";
import { createNotification } from "./notificationService.js";

const PROJECT_SELECT = `
    p.id,
    p.project_code,
    p.title,
    p.description,
    p.problem_statement,
    p.proposed_solution,
    p.expected_outcome,
    p.expected_outcome AS expected_outcomes,
    p.contributor_type,
    CASE
        WHEN p.contributor_type = 'FACULTY' THEN p.faculty_id
        WHEN p.contributor_type = 'ALUMNI' THEN p.alumni_id
        WHEN p.contributor_type = 'STUDENT' THEN p.student_id
        ELSE NULL
    END AS contributor_id,
    COALESCE(
        fu.name,
        au.name,
        su.name,
        CASE WHEN p.contributor_type = 'ADMIN' THEN 'Department Admin' ELSE NULL END
    ) AS contributor_name,
    p.faculty_id,
    p.alumni_id,
    p.student_id,
    p.category_id,
    cat.label AS category_name,
    p.sdg_id,
    sdg.code AS sdg_code,
    sdg.label AS sdg_name,
    p.domain_id,
    dom.label AS domain_name,
    p.difficulty,
    p.approval_status,
    p.availability_status,
    p.allow_multiple_teams AS multi_team_eligible,
    p.allow_multiple_teams,
    p.created_at
`;

const PROJECT_FROM = `
    FROM project_ideas p
    LEFT JOIN users fu
        ON fu.id = p.faculty_id
       AND p.contributor_type = 'FACULTY'
    LEFT JOIN alumni au
        ON au.id = p.alumni_id
       AND p.contributor_type = 'ALUMNI'
    LEFT JOIN users su
        ON su.id = p.student_id
       AND p.contributor_type = 'STUDENT'
    LEFT JOIN lookup_tags cat
        ON cat.id = p.category_id
       AND cat.tag_type = 'CATEGORY'
    LEFT JOIN lookup_tags sdg
        ON sdg.id = p.sdg_id
       AND sdg.tag_type = 'SDG'
    LEFT JOIN lookup_tags dom
        ON dom.id = p.domain_id
       AND dom.tag_type = 'DOMAIN'
`;

// ---------------------------------------------------------------------------
// Validation helpers (manual — repo has no validation library)
// ---------------------------------------------------------------------------

const CONTRIBUTOR_TYPES = ["ADMIN", "FACULTY", "ALUMNI", "STUDENT"];
const DIFFICULTIES = ["EASY", "INTERMEDIATE", "ADVANCED"];
const APPROVAL_STATUSES = ["PENDING_REVIEW", "APPROVED", "REJECTED"];
const AVAILABILITY_STATUSES = ["AVAILABLE", "FACULTY_ASSIGNED", "SELECTED"];

const MAX_TITLE_LENGTH = 200;
const MAX_TAGS = 15;
const MAX_TAG_LENGTH = 50;

const isPositiveInt = (value) => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0;
};

const normalizeTags = (tags) => {
    if (!Array.isArray(tags)) return [];

    const seen = new Set();
    const result = [];

    for (const raw of tags) {
        const tag = String(raw).trim().slice(0, MAX_TAG_LENGTH);
        if (!tag) continue;

        const key = tag.toLowerCase();
        if (seen.has(key)) continue;

        seen.add(key);
        result.push(tag);
        if (result.length >= MAX_TAGS) break;
    }

    return result;
};

export const resolveOrCreateDomainId = async (connection, domainId, customDomain) => {
    const cleanCustom = customDomain ? String(customDomain).trim().slice(0, 100) : "";
    if (cleanCustom && (domainId === "OTHER" || !domainId)) {
        const baseCode = cleanCustom
            .toUpperCase()
            .replace(/[^A-Z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 26) || "CUSTOM";

        const [existing] = await connection.execute(
            `SELECT id, is_active FROM lookup_tags
             WHERE tag_type = 'DOMAIN' AND (LOWER(label) = LOWER(?) OR code = ?)
             LIMIT 1`,
            [cleanCustom, baseCode]
        );
        if (existing.length > 0) {
            if (!existing[0].is_active) {
                await connection.execute(
                    `UPDATE lookup_tags SET is_active = TRUE WHERE id = ?`,
                    [existing[0].id]
                );
            }
            return existing[0].id;
        }

        const uniqueSuffix = Date.now().toString(36).slice(-4).toUpperCase();
        const [codeConflict] = await connection.execute(
            `SELECT id FROM lookup_tags WHERE tag_type = 'DOMAIN' AND code = ? LIMIT 1`,
            [baseCode]
        );
        const finalCode = codeConflict.length > 0
            ? `${baseCode.slice(0, 25)}_${uniqueSuffix}`.slice(0, 32)
            : baseCode;

        const [ins] = await connection.execute(
            `INSERT INTO lookup_tags (tag_type, code, label, is_active)
             VALUES ('DOMAIN', ?, ?, TRUE)`,
            [finalCode, cleanCustom]
        );
        return ins.insertId;
    }

    if (!isPositiveInt(domainId)) throw new Error("A valid domain_id is required.");
    return Number(domainId);
};

const validateProjectPayload = ({
    title,
    description,
    category_id,
    sdg_id,
    domain_id,
    custom_domain,
    difficulty,
    contributor_type,
}) => {
    if (!title || !String(title).trim()) throw new Error("Title is required.");
    if (String(title).trim().length > MAX_TITLE_LENGTH) {
        throw new Error(`Title cannot exceed ${MAX_TITLE_LENGTH} characters.`);
    }
    if (!description || !String(description).trim()) throw new Error("Description is required.");
    if (!isPositiveInt(category_id)) throw new Error("A valid category_id is required.");
    if (!isPositiveInt(sdg_id)) throw new Error("A valid sdg_id is required.");
    const hasCustomDomain = Boolean(custom_domain && String(custom_domain).trim());
    if (!isPositiveInt(domain_id) && !hasCustomDomain) {
        throw new Error("A valid domain or custom domain is required.");
    }
    if (!DIFFICULTIES.includes(difficulty)) throw new Error("Invalid difficulty.");
    if (contributor_type && !CONTRIBUTOR_TYPES.includes(contributor_type)) {
        throw new Error("Invalid contributor_type.");
    }
};

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

// Fetch tech tags for a list of project rows and attach them as `tags` arrays.
const attachTags = async (projects) => {
    if (projects.length === 0) return projects;

    const ids = projects.map((p) => p.id);
    const placeholders = ids.map(() => "?").join(",");

    const [rows] = await db.execute(
        `SELECT project_id, tech_name AS tag
         FROM project_tech_tags
         WHERE project_id IN (${placeholders})
         ORDER BY tech_name`,
        ids
    );

    const tagMap = new Map();
    for (const row of rows) {
        if (!tagMap.has(row.project_id)) tagMap.set(row.project_id, []);
        tagMap.get(row.project_id).push(row.tag);
    }

    return projects.map((p) => ({
        ...p,
        multi_team_eligible: Boolean(p.multi_team_eligible),
        allow_multiple_teams: Boolean(p.allow_multiple_teams),
        tags: tagMap.get(p.id) || [],
    }));
};

const shapeProjects = async (rows) => attachTags(rows);

// Generate PRJ-YYYY-XXXX inside the caller's transaction.
// Relies on UNIQUE project_code; concurrent duplicates surface as DB errors.
const generateProjectCode = async (connection, year = new Date().getFullYear()) => {
    const prefix = `PRJ-${year}-`;

    const [rows] = await connection.execute(
        `SELECT project_code
         FROM project_ideas
         WHERE project_code LIKE ?
         ORDER BY project_code DESC
         LIMIT 1`,
        [`${prefix}%`]
    );

    let next = 1;
    if (rows.length > 0) {
        const last = rows[0].project_code.slice(prefix.length);
        const parsed = parseInt(last, 10);
        if (!Number.isNaN(parsed)) next = parsed + 1;
    }

    return `${prefix}${String(next).padStart(4, "0")}`;
};

// ---------------------------------------------------------------------------
// Core create (transaction: project_ideas + project_tech_tags)
// ---------------------------------------------------------------------------

// contributor: { type, facultyId, alumniId }
const insertProject = async (payload, contributor) => {
    validateProjectPayload({ ...payload, contributor_type: contributor.type });

    if (contributor.type === "FACULTY" && !isPositiveInt(contributor.facultyId)) {
        throw new Error("A valid faculty contributor is required.");
    }
    if (contributor.type === "ALUMNI" && !isPositiveInt(contributor.alumniId)) {
        throw new Error("A valid alumni_id is required for alumni submissions.");
    }

    const tags = normalizeTags(payload.tags);
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const resolvedDomainId = await resolveOrCreateDomainId(
            connection,
            payload.domain_id,
            payload.custom_domain
        );
        const projectCode = await generateProjectCode(connection);
        const allowMultipleTeams =
            payload.allow_multiple_teams ?? payload.multi_team_eligible ?? false;

        const [result] = await connection.execute(
            `INSERT INTO project_ideas
                (project_code, title, description, contributor_type,
                 alumni_id, faculty_id,
                 category_id, sdg_id, domain_id, difficulty,
                 approval_status, availability_status, allow_multiple_teams)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_REVIEW', 'AVAILABLE', ?)`,
            [
                projectCode,
                String(payload.title).trim(),
                String(payload.description).trim(),
                contributor.type,
                contributor.alumniId ?? null,
                contributor.facultyId ?? null,
                Number(payload.category_id),
                Number(payload.sdg_id),
                resolvedDomainId,
                payload.difficulty,
                allowMultipleTeams ? 1 : 0,
            ]
        );

        const projectId = result.insertId;

        if (tags.length > 0) {
            const values = tags.map(() => "(?, ?)").join(", ");
            const params = tags.flatMap((tag) => [projectId, tag]);

            await connection.execute(
                `INSERT INTO project_tech_tags (project_id, tech_name)
                 VALUES ${values}`,
                params
            );
        }

        await connection.commit();

        return getProjectById(projectId);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

// HTTP-facing create (ADMIN / FACULTY via route; req.user supplies contributor)
export const createProject = async (payload, user) => {
    if (!["ADMIN", "FACULTY"].includes(user.role)) {
        const error = new Error("You are not allowed to create projects.");
        error.statusCode = 403;
        throw error;
    }

    return insertProject(payload, {
        type: user.role,
        facultyId: user.role === "FACULTY" ? user.id : null,
        alumniId: null,
    });
};

// ---------------------------------------------------------------------------
// Alumni contract — for Mahi's alumni submission module.
// Requires canonical alumni_id; contributor_name is derived from alumni.name.
// ---------------------------------------------------------------------------
export const createProjectForAlumni = async (payload) => {
    if (!isPositiveInt(payload.alumni_id)) {
        throw new Error("A valid alumni_id is required for alumni submissions.");
    }

    const [alumniRows] = await db.execute(
        `SELECT id FROM alumni WHERE id = ? LIMIT 1`,
        [Number(payload.alumni_id)]
    );
    if (alumniRows.length === 0) {
        throw new Error("Invalid alumni_id.");
    }

    return insertProject(
        { ...payload, allow_multiple_teams: false, multi_team_eligible: false },
        {
            type: "ALUMNI",
            facultyId: null,
            alumniId: Number(payload.alumni_id),
        }
    );
};

// ---------------------------------------------------------------------------
// List / search / filter / paginate
// ---------------------------------------------------------------------------
export const listProjects = async ({
    search,
    category_id,
    sdg_id,
    domain_id,
    difficulty,
    contributor_type,
    approval_status,
    availability_status,
    role,
    page = 1,
    limit = 10,
}) => {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const safeLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const offset = (safePage - 1) * safeLimit;

    const where = ["p.deleted_at IS NULL"];
    const params = [];

    // Students only ever see approved projects.
    if (role === "STUDENT") {
        where.push("p.approval_status = 'APPROVED'");
    } else if (approval_status && APPROVAL_STATUSES.includes(approval_status)) {
        where.push("p.approval_status = ?");
        params.push(approval_status);
    }

    if (availability_status && AVAILABILITY_STATUSES.includes(availability_status)) {
        where.push("p.availability_status = ?");
        params.push(availability_status);
    }

    if (category_id && isPositiveInt(category_id)) {
        where.push("p.category_id = ?");
        params.push(Number(category_id));
    }

    if (sdg_id && isPositiveInt(sdg_id)) {
        where.push("p.sdg_id = ?");
        params.push(Number(sdg_id));
    }

    if (domain_id && isPositiveInt(domain_id)) {
        where.push("p.domain_id = ?");
        params.push(Number(domain_id));
    }

    if (difficulty && DIFFICULTIES.includes(difficulty)) {
        where.push("p.difficulty = ?");
        params.push(difficulty);
    }

    if (contributor_type && CONTRIBUTOR_TYPES.includes(contributor_type)) {
        where.push("p.contributor_type = ?");
        params.push(contributor_type);
    }

    if (search && String(search).trim()) {
        where.push("(p.title LIKE ? OR p.project_code LIKE ?)");
        const term = `%${String(search).trim()}%`;
        params.push(term, term);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";

    const [[countRows], [rows]] = await Promise.all([
        db.execute(
            `SELECT COUNT(*) AS total
             FROM project_ideas p
             ${whereSql}`,
            params
        ),
        db.execute(
            `SELECT ${PROJECT_SELECT}
             ${PROJECT_FROM}
             ${whereSql}
             ORDER BY p.created_at DESC, p.id DESC
             LIMIT ${safeLimit} OFFSET ${offset}`,
            params
        )
    ]);
    const total = countRows[0].total;

    const data = await shapeProjects(rows);

    return {
        data,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        },
    };
};

// ---------------------------------------------------------------------------
// Single project (with lookup names via joins + tech tags)
// ---------------------------------------------------------------------------
export const getProjectById = async (id) => {
    if (!isPositiveInt(id)) return null;

    const [rows] = await db.execute(
        `SELECT ${PROJECT_SELECT}
         ${PROJECT_FROM}
         WHERE p.id = ? AND p.deleted_at IS NULL
         LIMIT 1`,
        [Number(id)]
    );

    if (rows.length === 0) return null;

    const [project] = await shapeProjects(rows);
    return project;
};

// ---------------------------------------------------------------------------
// Update project fields + tech tags (ADMIN any project; FACULTY own only).
// approval_status and availability_status are intentionally NOT changed here.
// ---------------------------------------------------------------------------
export const updateProject = async (id, payload, user) => {
    if (!isPositiveInt(id)) throw new Error("Invalid project id.");

    const existing = await getProjectById(id);
    if (!existing) {
        const error = new Error("Project not found.");
        error.statusCode = 404;
        throw error;
    }

    // Faculty may only edit FACULTY projects they contributed.
    if (user.role === "FACULTY") {
        if (
            existing.contributor_type !== "FACULTY" ||
            Number(existing.faculty_id) !== Number(user.id)
        ) {
            const error = new Error("You can only edit your own project ideas.");
            error.statusCode = 403;
            throw error;
        }
    }
    if (!["ADMIN", "FACULTY"].includes(user.role)) {
        const error = new Error("You are not allowed to edit projects.");
        error.statusCode = 403;
        throw error;
    }

    validateProjectPayload(payload);

    const tags = normalizeTags(payload.tags);
    const allowMultipleTeams =
        payload.allow_multiple_teams ?? payload.multi_team_eligible ?? existing.allow_multiple_teams;

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const resolvedDomainId = await resolveOrCreateDomainId(
            connection,
            payload.domain_id,
            payload.custom_domain
        );

        await connection.execute(
            `UPDATE project_ideas
             SET title = ?,
                 description = ?,
                 category_id = ?,
                 sdg_id = ?,
                 domain_id = ?,
                 difficulty = ?,
                 allow_multiple_teams = ?
             WHERE id = ?`,
            [
                String(payload.title).trim(),
                String(payload.description).trim(),
                Number(payload.category_id),
                Number(payload.sdg_id),
                resolvedDomainId,
                payload.difficulty,
                allowMultipleTeams ? 1 : 0,
                Number(id),
            ]
        );

        // Replace tech tags atomically.
        await connection.execute(
            `DELETE FROM project_tech_tags WHERE project_id = ?`,
            [Number(id)]
        );

        if (tags.length > 0) {
            const values = tags.map(() => "(?, ?)").join(", ");
            const params = tags.flatMap((tag) => [Number(id), tag]);

            await connection.execute(
                `INSERT INTO project_tech_tags (project_id, tech_name)
                 VALUES ${values}`,
                params
            );
        }

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    return getProjectById(id);
};

// ---------------------------------------------------------------------------
// Approve / reject / status update (ADMIN + FACULTY via route).
// Canonical statuses: PENDING_REVIEW / APPROVED / REJECTED.
// Transition rules and actor audit are pending business confirmation.
// ---------------------------------------------------------------------------
export const updateProjectStatus = async (id, approvalStatus, actor) => {
    if (!isPositiveInt(id)) throw new Error("Invalid project id.");
    if (!APPROVAL_STATUSES.includes(approvalStatus)) {
        throw new Error("Invalid approval_status.");
    }

    const [existing] = await db.execute(
        `SELECT id, project_code, title, contributor_type, faculty_id FROM project_ideas WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [Number(id)]
    );

    if (existing.length === 0) {
        const error = new Error("Project not found.");
        error.statusCode = 404;
        throw error;
    }

    const row = existing[0];

    await db.execute(
        `UPDATE project_ideas
         SET approval_status = ?
         WHERE id = ?`,
        [approvalStatus, Number(id)]
    );

    if (row.faculty_id && ["APPROVED", "REJECTED"].includes(approvalStatus)) {
        const verb = approvalStatus === "APPROVED" ? "approved" : "rejected";
        try {
            await createNotification(
                row.faculty_id,
                `Project Idea ${approvalStatus === "APPROVED" ? "Approved" : "Rejected"}`,
                `Your project idea "${row.title}" (${row.project_code}) was ${verb} by ${actor?.name || actor?.role || "Coordinator"}.`
            );
        } catch (notifErr) {
            console.error("Project status notification failed:", notifErr.message);
        }
    }

    return getProjectById(id);
};

// ---------------------------------------------------------------------------
// Cross-module contracts for Person 4's allocation module
// ---------------------------------------------------------------------------

// Throws with .statusCode set; returns the project row when selectable.
export const validateSelectable = async (projectId) => {
    const project = await getProjectById(projectId);

    if (!project) {
        const error = new Error("Project not found.");
        error.statusCode = 404;
        throw error;
    }

    if (project.approval_status !== "APPROVED") {
        const error = new Error("Project is not approved for allocation.");
        error.statusCode = 409;
        throw error;
    }

    if (project.availability_status !== "AVAILABLE") {
        const error = new Error("Project is not currently available.");
        error.statusCode = 409;
        throw error;
    }

    return project;
};

// Availability writer. Canonical values: AVAILABLE / FACULTY_ASSIGNED / SELECTED.
// NOTE: Person 4's allocationService currently writes availability_status
// directly; whether this function should remain the sole writer is pending
// confirmation with Person 4.
export const updateAvailability = async (projectId, availabilityStatus) => {
    if (!isPositiveInt(projectId)) throw new Error("Invalid project id.");
    if (!AVAILABILITY_STATUSES.includes(availabilityStatus)) {
        throw new Error("Invalid availability_status.");
    }

    const [existing] = await db.execute(
        `SELECT id FROM project_ideas WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [Number(projectId)]
    );

    if (existing.length === 0) {
        const error = new Error("Project not found.");
        error.statusCode = 404;
        throw error;
    }

    await db.execute(
        `UPDATE project_ideas
         SET availability_status = ?
         WHERE id = ?`,
        [availabilityStatus, Number(projectId)]
    );

    return getProjectById(projectId);
};

// Multi-team eligibility toggle (ADMIN / FACULTY via Project Ideas directory).
export const updateMultiTeamEligibility = async (projectId, allowMultipleTeams) => {
    if (!isPositiveInt(projectId)) throw new Error("Invalid project id.");
    if (typeof allowMultipleTeams !== "boolean") {
        throw new Error("allow_multiple_teams must be a boolean.");
    }

    const [existing] = await db.execute(
        `SELECT id FROM project_ideas WHERE id = ? AND deleted_at IS NULL LIMIT 1`,
        [Number(projectId)]
    );

    if (existing.length === 0) {
        const error = new Error("Project not found.");
        error.statusCode = 404;
        throw error;
    }

    await db.execute(
        `UPDATE project_ideas
         SET allow_multiple_teams = ?
         WHERE id = ?`,
        [allowMultipleTeams ? 1 : 0, Number(projectId)]
    );

    return getProjectById(projectId);
};

// ---------------------------------------------------------------------------
// Lookup tags (Category / SDG / Domain dropdowns)
//
// Canonical lookup_tags: id, tag_type ENUM('CATEGORY','SDG','DOMAIN'),
// code, label, is_active. Only active tags are offered as options.
// ---------------------------------------------------------------------------
const LOOKUP_CACHE_TTL_MS = 60_000;
let lookupTagsCache = null;
let lookupTagsExpiresAt = 0;

export const invalidateLookupTagsCache = () => {
    lookupTagsCache = null;
    lookupTagsExpiresAt = 0;
};

export const getLookupTags = async () => {
    if (lookupTagsCache && lookupTagsExpiresAt > Date.now()) {
        return lookupTagsCache;
    }

    try {
        const [rows] = await db.execute(
            `SELECT id, tag_type, code, label
             FROM lookup_tags
             WHERE is_active = TRUE
             ORDER BY tag_type, label`
        );

        const lookups = { categories: [], sdgs: [], domains: [] };
        const map = { CATEGORY: "categories", SDG: "sdgs", DOMAIN: "domains" };

        for (const row of rows) {
            const key = map[row.tag_type];
            if (key) lookups[key].push({ id: row.id, name: row.label, code: row.code });
        }

        lookupTagsCache = lookups;
        lookupTagsExpiresAt = Date.now() + LOOKUP_CACHE_TTL_MS;
        return lookups;
    } catch (error) {
        // lookup_tags may not exist yet — return empty lists instead of 500.
        console.error("getLookupTags failed:", error.message);
        return { categories: [], sdgs: [], domains: [] };
    }
};
