import { db } from "../config/db.js";

// Get all alumni with optional search, graduation year, invitation status & submitted ideas count
export const getAllAlumni = async (filters = "") => {
    const opts = typeof filters === "string" ? { search: filters } : (filters || {});
    const search = String(opts.search || "").trim();
    const graduationYear = opts.graduationYear ? Number(opts.graduationYear) : null;
    const invitationStatus = opts.invitationStatus ? String(opts.invitationStatus).trim() : "";

    const clauses = [];
    const params = [];

    if (search) {
        const like = `%${search}%`;
        clauses.push("(a.name LIKE ? OR a.email LIKE ? OR COALESCE(a.company, '') LIKE ? OR COALESCE(a.designation, '') LIKE ?)");
        params.push(like, like, like, like);
    }

    if (Number.isInteger(graduationYear) && graduationYear > 1900) {
        clauses.push("a.graduation_year = ?");
        params.push(graduationYear);
    }

    if (invitationStatus) {
        clauses.push("a.invitation_status = ?");
        params.push(invitationStatus);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";

    const [rows] = await db.execute(
        `SELECT a.id, a.email, a.invite_token, a.invite_expires_at, a.name,
                a.graduation_year, a.company, a.designation, a.invitation_status,
                a.last_contact_at, a.created_at,
                COUNT(DISTINCT pi.id) AS ideasCount
         FROM alumni a
         LEFT JOIN project_ideas pi ON pi.alumni_id = a.id
         ${whereSql}
         GROUP BY a.id, a.email, a.invite_token, a.invite_expires_at, a.name,
                  a.graduation_year, a.company, a.designation, a.invitation_status,
                  a.last_contact_at, a.created_at
         ORDER BY a.created_at DESC, a.id DESC`,
        params
    );

    return rows.map((row) => {
        const count = Number(row.ideasCount || 0);
        return {
            ...row,
            ideasCount: count,
            ideas_count: count
        };
    });
};

// Get alumni outreach funnel statistics & recent contacts
export const getAlumniInvitationStats = async () => {
    const [
        [summaryRows],
        [ideaRows],
        [yearRows],
        [recentRows]
    ] = await Promise.all([
        db.execute(
            `SELECT
                COUNT(*) AS totalAlumni,
                SUM(CASE WHEN invitation_status = 'NOT_INVITED' THEN 1 ELSE 0 END) AS notInvited,
                SUM(CASE WHEN invitation_status = 'INVITATION_SENT' THEN 1 ELSE 0 END) AS invitationSent,
                SUM(CASE WHEN invitation_status = 'LINK_OPENED' THEN 1 ELSE 0 END) AS linkOpened,
                SUM(CASE WHEN invitation_status = 'IDEA_SUBMITTED' THEN 1 ELSE 0 END) AS ideaSubmitted
             FROM alumni`
        ),
        db.execute(
            `SELECT COUNT(*) AS totalSubmittedIdeas
             FROM project_ideas
             WHERE alumni_id IS NOT NULL`
        ),
        db.execute(
            `SELECT DISTINCT graduation_year
             FROM alumni
             WHERE graduation_year IS NOT NULL
             ORDER BY graduation_year DESC`
        ),
        db.execute(
            `SELECT a.id, a.name, a.email, a.company, a.designation, a.graduation_year,
                    a.invitation_status, a.last_contact_at, a.created_at,
                    COUNT(DISTINCT pi.id) AS ideasCount
             FROM alumni a
             LEFT JOIN project_ideas pi ON pi.alumni_id = a.id
             GROUP BY a.id, a.name, a.email, a.company, a.designation, a.graduation_year,
                      a.invitation_status, a.last_contact_at, a.created_at
             ORDER BY COALESCE(a.last_contact_at, a.created_at) DESC
             LIMIT 6`
        )
    ]);

    const s = summaryRows[0] || {};
    const totalAlumni = Number(s.totalAlumni || 0);
    const notInvited = Number(s.notInvited || 0);
    const invitationSent = Number(s.invitationSent || 0);
    const linkOpened = Number(s.linkOpened || 0);
    const ideaSubmitted = Number(s.ideaSubmitted || 0);
    const contactedCount = invitationSent + linkOpened + ideaSubmitted;

    return {
        totalAlumni,
        notInvited,
        invitationSent,
        linkOpened,
        ideaSubmitted,
        contactedCount,
        totalSubmittedIdeas: Number(ideaRows[0]?.totalSubmittedIdeas || 0),
        responseRate:
            contactedCount > 0
                ? Number(((ideaSubmitted / contactedCount) * 100).toFixed(1))
                : 0,
        graduationYears: yearRows.map((y) => y.graduation_year),
        recentActivity: recentRows.map((row) => ({
            ...row,
            ideasCount: Number(row.ideasCount || 0)
        }))
    };
};

// Bulk import alumni records from spreadsheet rows
export const bulkImportAlumni = async (records = []) => {
    let imported = 0;
    let skipped = 0;
    const errors = [];

    for (let i = 0; i < records.length; i++) {
        const item = records[i];
        const rowNum = i + 2;
        const name = String(item.name || "").trim();
        const email = String(item.email || "").trim().toLowerCase();
        const graduationYear = item.graduationYear ? Number(item.graduationYear) : null;
        const company = item.company ? String(item.company).trim() : null;
        const designation = item.designation ? String(item.designation).trim() : null;

        if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            errors.push(`Row ${rowNum}: Missing or invalid name/email.`);
            skipped++;
            continue;
        }

        const [existing] = await db.execute(
            "SELECT id FROM alumni WHERE LOWER(email) = ? LIMIT 1",
            [email]
        );
        if (existing.length > 0) {
            skipped++;
            continue;
        }

        await db.execute(
            `INSERT INTO alumni (name, email, graduation_year, company, designation)
             VALUES (?, ?, ?, ?, ?)`,
            [
                name,
                email,
                Number.isInteger(graduationYear) && graduationYear > 1900 ? graduationYear : null,
                company,
                designation
            ]
        );
        imported++;
    }

    return {
        total: records.length,
        imported,
        skipped,
        errors
    };
};

// Add new alumni
export const addAlumni = async (data) => {
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const graduationYear = data.graduationYear ? Number(data.graduationYear) : null;
    const company = data.company ? String(data.company).trim() : null;
    const designation = data.designation ? String(data.designation).trim() : null;

    const [result] = await db.execute(
        `INSERT INTO alumni
        (name, email, graduation_year, company, designation)
        VALUES (?, ?, ?, ?, ?)`,
        [
            name,
            email,
            graduationYear,
            company,
            designation
        ]
    );

    return result.insertId;
};

// Update alumni
export const updateAlumni = async (id, data) => {
    const name = String(data.name || "").trim();
    const email = String(data.email || "").trim().toLowerCase();
    const graduationYear = data.graduationYear ? Number(data.graduationYear) : null;
    const company = data.company ? String(data.company).trim() : null;
    const designation = data.designation ? String(data.designation).trim() : null;

    const [result] = await db.execute(
        `UPDATE alumni
         SET name = ?, email = ?, graduation_year = ?,
             company = ?, designation = ?
         WHERE id = ?`,
        [
            name,
            email,
            graduationYear,
            company,
            designation,
            id
        ]
    );

    return result.affectedRows;
};

// Delete alumni
export const deleteAlumni = async (id) => {
    const [result] = await db.execute(
        "DELETE FROM alumni WHERE id = ?",
        [id]
    );

    return result.affectedRows;
};

// Upsert multiple alumni records by email (used by bulk add & bulk invite)
export const upsertAlumniBatch = async (alumniList = []) => {
    const results = [];

    for (const item of alumniList) {
        const name = String(item.name || "").trim();
        const email = String(item.email || "").trim().toLowerCase();
        const graduationYear = item.graduationYear ? Number(item.graduationYear) : null;
        const company = item.company ? String(item.company).trim() : null;
        const designation = item.designation ? String(item.designation).trim() : null;

        const [existing] = await db.execute(
            `SELECT id, name, email FROM alumni WHERE email = ? LIMIT 1`,
            [email]
        );

        if (existing.length > 0) {
            const existingRow = existing[0];
            await db.execute(
                `UPDATE alumni
                 SET name = COALESCE(NULLIF(?, ''), name),
                     graduation_year = COALESCE(?, graduation_year),
                     company = COALESCE(NULLIF(?, ''), company),
                     designation = COALESCE(NULLIF(?, ''), designation)
                 WHERE id = ?`,
                [name, graduationYear, company || "", designation || "", existingRow.id]
            );
            results.push({
                id: existingRow.id,
                name: name || existingRow.name,
                email: existingRow.email,
                created: false
            });
        } else {
            const [insertRes] = await db.execute(
                `INSERT INTO alumni (name, email, graduation_year, company, designation)
                 VALUES (?, ?, ?, ?, ?)`,
                [name, email, graduationYear, company, designation]
            );
            results.push({
                id: insertRes.insertId,
                name,
                email,
                created: true
            });
        }
    }

    return results;
};