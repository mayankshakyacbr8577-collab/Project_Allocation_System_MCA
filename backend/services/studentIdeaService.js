import { db } from "../config/db.js";
import { createNotification } from "./notificationService.js";
import { invalidateLookupTagsCache, resolveOrCreateDomainId } from "./projectService.js";

const DIFFICULTIES = ["EASY", "INTERMEDIATE", "ADVANCED"];

const isPositiveInt = (value) => {
    const n = Number(value);
    return Number.isInteger(n) && n > 0;
};

export class StudentIdeaError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "StudentIdeaError";
        this.statusCode = statusCode;
    }
}

const normalizeTechStack = (rawStack) => {
    const items = Array.isArray(rawStack)
        ? rawStack
        : String(rawStack || "")
              .split(",")
              .map((part) => part.trim());

    const seen = new Set();
    const cleaned = [];
    for (const item of items) {
        const value = String(item || "").trim().slice(0, 50);
        if (!value) continue;
        const key = value.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        cleaned.push(value);
        if (cleaned.length >= 15) break;
    }
    return cleaned;
};

const validateIdeaPayload = (payload = {}) => {
    const title = String(payload.title || "").trim();
    const description = String(payload.description || "").trim();
    const problemStatement = String(payload.problemStatement ?? payload.problem_statement ?? "").trim();
    const proposedSolution = String(payload.proposedSolution ?? payload.proposed_solution ?? "").trim();
    const expectedOutcome = String(payload.expectedOutcome ?? payload.expected_outcome ?? "").trim();
    const categoryId = payload.category_id ?? payload.categoryId;
    const sdgId = payload.sdg_id ?? payload.sdgId;
    const domainId = payload.domain_id ?? payload.domainId;
    const customDomain = String(payload.custom_domain ?? payload.customDomain ?? "").trim();
    const difficulty = String(payload.difficulty || "INTERMEDIATE").trim().toUpperCase();
    const techList = normalizeTechStack(
        payload.tags ?? payload.technologyStack ?? payload.technology_stack
    );

    if (title.length < 3 || title.length > 200) {
        throw new StudentIdeaError("Project Title must be between 3 and 200 characters.", 400);
    }
    if (!description || description.length < 10) {
        throw new StudentIdeaError("Description must be at least 10 characters.", 400);
    }
    if (!isPositiveInt(categoryId)) {
        throw new StudentIdeaError("Please select a valid Category.", 400);
    }
    if (!isPositiveInt(sdgId)) {
        throw new StudentIdeaError("Please select a valid SDG.", 400);
    }
    const isCustomDomain = domainId === "OTHER" || !domainId;
    if (!isPositiveInt(domainId) && (!isCustomDomain || !customDomain)) {
        throw new StudentIdeaError(
            domainId === "OTHER" ? "Please specify a custom domain." : "Please select a valid Domain.",
            400
        );
    }
    if (!DIFFICULTIES.includes(difficulty)) {
        throw new StudentIdeaError("Difficulty must be Easy, Intermediate, or Advanced.", 400);
    }

    const techString = techList.join(", ").slice(0, 500);

    return {
        title,
        description,
        problemStatement,
        proposedSolution,
        categoryId: Number(categoryId),
        sdgId: Number(sdgId),
        domainId,
        customDomain,
        difficulty,
        techList,
        techString,
        expectedOutcome
    };
};

const verifyActiveLookupTag = async (connection, id, expectedType, label) => {
    const [rows] = await connection.execute(
        `SELECT id FROM lookup_tags WHERE id = ? AND tag_type = ? AND is_active = TRUE LIMIT 1`,
        [id, expectedType]
    );
    if (!rows.length) {
        throw new StudentIdeaError(`Selected ${label} is invalid or inactive.`, 400);
    }
};

const shapeIdeaRow = (row) => {
    const tags = normalizeTechStack(row.technologyStack);
    return {
        id: row.id,
        ideaCode: row.ideaCode,
        projectId: row.projectId || null,
        studentId: row.studentId,
        studentName: row.studentName,
        studentCollegeId: row.studentCollegeId,
        studentEmail: row.studentEmail,
        studentBatch: row.studentBatch,
        teamName: row.teamName || null,
        category_id: row.categoryId || null,
        categoryId: row.categoryId || null,
        categoryName: row.categoryName || null,
        sdg_id: row.sdgId || null,
        sdgId: row.sdgId || null,
        sdgCode: row.sdgCode || null,
        sdgName: row.sdgName || null,
        domain_id: row.domainId || null,
        domainId: row.domainId || null,
        domainName: row.domainName || null,
        difficulty: row.difficulty || "INTERMEDIATE",
        title: row.title,
        description: row.description,
        problemStatement: row.problemStatement,
        proposedSolution: row.proposedSolution,
        tags,
        technologyStack: tags,
        technologyStackText: row.technologyStack,
        expectedOutcome: row.expectedOutcome,
        submittedAt: row.createdAt,
        updatedAt: row.updatedAt
    };
};

const generateIdeaCode = async (connection) => {
    const year = new Date().getFullYear();
    const prefix = `SPI-${year}-`;
    const [[spiRows], [piRows]] = await Promise.all([
        connection.execute(
            `SELECT idea_code AS code FROM student_project_ideas WHERE idea_code LIKE ? ORDER BY id DESC LIMIT 10`,
            [`${prefix}%`]
        ),
        connection.execute(
            `SELECT project_code AS code FROM project_ideas WHERE project_code LIKE ? ORDER BY id DESC LIMIT 10`,
            [`${prefix}%`]
        )
    ]);

    let maxNum = 0;
    for (const row of [...spiRows, ...piRows]) {
        const parsed = Number.parseInt(String(row.code).slice(prefix.length), 10);
        if (!Number.isNaN(parsed) && parsed > maxNum) {
            maxNum = parsed;
        }
    }

    return `${prefix}${String(maxNum + 1).padStart(4, "0")}`;
};

const BASE_SELECT = `
    SELECT
        spi.id,
        spi.idea_code AS ideaCode,
        spi.project_id AS projectId,
        spi.student_id AS studentId,
        spi.category_id AS categoryId,
        cat.label AS categoryName,
        spi.sdg_id AS sdgId,
        sdg.code AS sdgCode,
        sdg.label AS sdgName,
        spi.domain_id AS domainId,
        dom.label AS domainName,
        spi.difficulty,
        u.name AS studentName,
        u.college_id AS studentCollegeId,
        u.email AS studentEmail,
        sp.batch AS studentBatch,
        t.team_name AS teamName,
        spi.title,
        spi.description,
        spi.problem_statement AS problemStatement,
        spi.proposed_solution AS proposedSolution,
        spi.technology_stack AS technologyStack,
        spi.expected_outcome AS expectedOutcome,
        spi.created_at AS createdAt,
        spi.updated_at AS updatedAt
    FROM student_project_ideas spi
    INNER JOIN users u ON u.id = spi.student_id
    LEFT JOIN student_profiles sp ON sp.user_id = u.id
    LEFT JOIN team_members tm ON tm.student_id = u.id
    LEFT JOIN teams t ON t.id = tm.team_id
    LEFT JOIN lookup_tags cat ON cat.id = spi.category_id
    LEFT JOIN lookup_tags sdg ON sdg.id = spi.sdg_id
    LEFT JOIN lookup_tags dom ON dom.id = spi.domain_id
`;

export const listStudentIdeas = async ({ actorUser, search = "", batch = "" }) => {
    const where = ["spi.deleted_at IS NULL"];
    const params = [];

    if (actorUser.role === "STUDENT") {
        where.push("spi.student_id = ?");
        params.push(actorUser.id);
    } else if (batch && String(batch).trim()) {
        where.push("sp.batch = ?");
        params.push(String(batch).trim());
    }

    const cleanSearch = String(search || "").trim();
    if (cleanSearch) {
        const like = `%${cleanSearch}%`;
        where.push(
            `(spi.title LIKE ? OR spi.idea_code LIKE ? OR spi.technology_stack LIKE ? OR u.name LIKE ? OR u.college_id LIKE ?)`
        );
        params.push(like, like, like, like, like);
    }

    const [rows] = await db.execute(
        `${BASE_SELECT}
         WHERE ${where.join(" AND ")}
         ORDER BY spi.created_at DESC, spi.id DESC`,
        params
    );

    return rows.map(shapeIdeaRow);
};

export const getStudentIdeaById = async ({ ideaId, actorUser }) => {
    const [rows] = await db.execute(
        `${BASE_SELECT}
         WHERE spi.id = ? AND spi.deleted_at IS NULL
         LIMIT 1`,
        [Number(ideaId)]
    );

    if (!rows.length) {
        throw new StudentIdeaError("Project idea not found.", 404);
    }

    const idea = shapeIdeaRow(rows[0]);
    if (actorUser.role === "STUDENT" && Number(idea.studentId) !== Number(actorUser.id)) {
        throw new StudentIdeaError("You can only view your own submitted project ideas.", 403);
    }

    return idea;
};

export const createStudentIdea = async ({ studentUserId, payload }) => {
    const clean = validateIdeaPayload(payload);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [dupRows] = await connection.execute(
            `SELECT id, title
             FROM student_project_ideas
             WHERE student_id = ?
               AND deleted_at IS NULL
               AND LOWER(TRIM(title)) = LOWER(?)
             LIMIT 1 FOR UPDATE`,
            [studentUserId, clean.title]
        );
        if (dupRows.length) {
            throw new StudentIdeaError(
                `You already submitted an active idea titled "${dupRows[0].title}". Edit it instead of submitting a duplicate.`,
                409
            );
        }

        const [exactAcrossRows] = await connection.execute(
            `SELECT id
             FROM student_project_ideas
             WHERE deleted_at IS NULL
               AND LOWER(TRIM(title)) = LOWER(?)
               AND LOWER(TRIM(description)) = LOWER(?)
             LIMIT 1 FOR UPDATE`,
            [clean.title, clean.description]
        );
        if (exactAcrossRows.length) {
            throw new StudentIdeaError(
                "An active submission with the same project title and description already exists.",
                409
            );
        }

        await verifyActiveLookupTag(connection, clean.categoryId, "CATEGORY", "Category");
        await verifyActiveLookupTag(connection, clean.sdgId, "SDG", "SDG");
        const resolvedDomainId = await resolveOrCreateDomainId(
            connection,
            clean.domainId,
            clean.customDomain
        );

        const ideaCode = await generateIdeaCode(connection);

        const [projectInsert] = await connection.execute(
            `INSERT INTO project_ideas
                (project_code, title, description, problem_statement, proposed_solution, expected_outcome,
                 contributor_type, student_id, category_id, sdg_id, domain_id, difficulty,
                 approval_status, availability_status, allow_multiple_teams)
             VALUES (?, ?, ?, ?, ?, ?, 'STUDENT', ?, ?, ?, ?, ?, 'APPROVED', 'AVAILABLE', FALSE)`,
            [
                ideaCode,
                clean.title,
                clean.description,
                clean.problemStatement,
                clean.proposedSolution,
                clean.expectedOutcome,
                studentUserId,
                clean.categoryId,
                clean.sdgId,
                resolvedDomainId,
                clean.difficulty
            ]
        );
        const linkedProjectId = projectInsert.insertId;

        if (clean.techList.length > 0) {
            const tagValues = clean.techList.map(() => "(?, ?)").join(", ");
            const tagParams = clean.techList.flatMap((tag) => [linkedProjectId, tag]);
            await connection.execute(
                `INSERT INTO project_tech_tags (project_id, tech_name) VALUES ${tagValues}`,
                tagParams
            );
        }

        const [result] = await connection.execute(
            `INSERT INTO student_project_ideas
                (idea_code, student_id, project_id, category_id, sdg_id, domain_id, difficulty,
                 title, description, problem_statement, proposed_solution, technology_stack, expected_outcome)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                ideaCode,
                studentUserId,
                linkedProjectId,
                clean.categoryId,
                clean.sdgId,
                resolvedDomainId,
                clean.difficulty,
                clean.title,
                clean.description,
                clean.problemStatement,
                clean.proposedSolution,
                clean.techString,
                clean.expectedOutcome
            ]
        );

        await connection.commit();
        if (clean.domainId === "OTHER") {
            invalidateLookupTagsCache();
        }
        return getStudentIdeaById({
            ideaId: result.insertId,
            actorUser: { id: studentUserId, role: "STUDENT" }
        });
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const updateStudentIdea = async ({ ideaId, studentUserId, payload }) => {
    const clean = validateIdeaPayload(payload);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT id, student_id, project_id
             FROM student_project_ideas
             WHERE id = ? AND deleted_at IS NULL
             LIMIT 1 FOR UPDATE`,
            [Number(ideaId)]
        );
        if (!rows.length) {
            throw new StudentIdeaError("Submitted project idea not found.", 404);
        }
        if (Number(rows[0].student_id) !== Number(studentUserId)) {
            throw new StudentIdeaError("You can only update your own submitted project ideas.", 403);
        }

        const [dupRows] = await connection.execute(
            `SELECT id, title
             FROM student_project_ideas
             WHERE student_id = ?
               AND id <> ?
               AND deleted_at IS NULL
               AND LOWER(TRIM(title)) = LOWER(?)
             LIMIT 1 FOR UPDATE`,
            [studentUserId, Number(ideaId), clean.title]
        );
        if (dupRows.length) {
            throw new StudentIdeaError(
                `Another active submission already uses the title "${dupRows[0].title}".`,
                409
            );
        }

        await verifyActiveLookupTag(connection, clean.categoryId, "CATEGORY", "Category");
        await verifyActiveLookupTag(connection, clean.sdgId, "SDG", "SDG");
        const resolvedDomainId = await resolveOrCreateDomainId(
            connection,
            clean.domainId,
            clean.customDomain
        );

        await connection.execute(
            `UPDATE student_project_ideas
             SET title = ?,
                 description = ?,
                 problem_statement = ?,
                 proposed_solution = ?,
                 technology_stack = ?,
                 expected_outcome = ?,
                 category_id = ?,
                 sdg_id = ?,
                 domain_id = ?,
                 difficulty = ?
             WHERE id = ?`,
            [
                clean.title,
                clean.description,
                clean.problemStatement,
                clean.proposedSolution,
                clean.techString,
                clean.expectedOutcome,
                clean.categoryId,
                clean.sdgId,
                resolvedDomainId,
                clean.difficulty,
                Number(ideaId)
            ]
        );

        const linkedProjectId = rows[0].project_id;
        if (linkedProjectId) {
            await connection.execute(
                `UPDATE project_ideas
                 SET title = ?,
                     description = ?,
                     problem_statement = ?,
                     proposed_solution = ?,
                     expected_outcome = ?,
                     category_id = ?,
                     sdg_id = ?,
                     domain_id = ?,
                     difficulty = ?
                 WHERE id = ? AND deleted_at IS NULL`,
                [
                    clean.title,
                    clean.description,
                    clean.problemStatement,
                    clean.proposedSolution,
                    clean.expectedOutcome,
                    clean.categoryId,
                    clean.sdgId,
                    resolvedDomainId,
                    clean.difficulty,
                    linkedProjectId
                ]
            );
            await connection.execute(`DELETE FROM project_tech_tags WHERE project_id = ?`, [linkedProjectId]);
            if (clean.techList.length > 0) {
                const tagValues = clean.techList.map(() => "(?, ?)").join(", ");
                const tagParams = clean.techList.flatMap((tag) => [linkedProjectId, tag]);
                await connection.execute(
                    `INSERT INTO project_tech_tags (project_id, tech_name) VALUES ${tagValues}`,
                    tagParams
                );
            }
        }

        await connection.commit();
        if (clean.domainId === "OTHER") {
            invalidateLookupTagsCache();
        }
        return getStudentIdeaById({
            ideaId: Number(ideaId),
            actorUser: { id: studentUserId, role: "STUDENT" }
        });
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const deleteStudentIdea = async ({ ideaId, actorUser }) => {
    if (!["FACULTY", "ADMIN"].includes(actorUser?.role)) {
        throw new StudentIdeaError(
            "Only Faculty or Admin can remove a submitted student project idea.",
            403
        );
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT id, idea_code, student_id, title, project_id
             FROM student_project_ideas
             WHERE id = ? AND deleted_at IS NULL
             LIMIT 1 FOR UPDATE`,
            [Number(ideaId)]
        );
        if (!rows.length) {
            throw new StudentIdeaError("Submitted project idea not found.", 404);
        }

        const idea = rows[0];
        await connection.execute(
            `UPDATE student_project_ideas
             SET deleted_at = NOW(), deleted_by_user_id = ?
             WHERE id = ?`,
            [actorUser.id, idea.id]
        );

        if (idea.project_id) {
            await connection.execute(
                `UPDATE project_ideas
                 SET deleted_at = NOW(), deleted_by_user_id = ?
                 WHERE id = ?`,
                [actorUser.id, idea.project_id]
            );
        }

        await createNotification(
            idea.student_id,
            "Submitted Project Idea Removed",
            `Your submitted idea "${idea.title}" (${idea.idea_code}) was removed from active ideas by ${actorUser.name || actorUser.role}.`,
            connection
        );

        await connection.commit();
        return {
            id: idea.id,
            ideaCode: idea.idea_code,
            title: idea.title
        };
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};
