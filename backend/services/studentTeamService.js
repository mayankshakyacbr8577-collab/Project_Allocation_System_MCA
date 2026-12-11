import { createHash, randomBytes } from "crypto";
import { db } from "../config/db.js";
import { isEmailConfigured, sendEmail } from "./emailService.js";
import { createBulkNotifications, createNotification } from "./notificationService.js";
import { getSystemSettings } from "./adminService.js";

export class TeamServiceError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = "TeamServiceError";
        this.statusCode = statusCode;
    }
}

const TEAM_CODE_REGEX = /^[A-Za-z0-9_-]{3,32}$/;

const escapeHtml = (value = "") =>
    String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const formatDateTime = (dateValue) => {
    const parsed = new Date(dateValue);
    if (Number.isNaN(parsed.getTime())) return "Soon";
    return parsed.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
    });
};

const resolveMaxStudentTeamSize = (settings) => {
    const configured = Number(settings?.max_team_size || 4);
    return Math.min(Math.max(Number.isInteger(configured) ? configured : 4, 2), 4);
};

const generateUniqueTeamCode = async (connection) => {
    const year = new Date().getFullYear();
    const prefix = `TM-${year}-`;
    const [rows] = await connection.execute(
        `SELECT team_code FROM teams WHERE team_code LIKE ? ORDER BY id DESC LIMIT 10`,
        [`${prefix}%`]
    );

    let maxNum = 0;
    for (const row of rows) {
        const suffix = Number.parseInt(String(row.team_code).slice(prefix.length), 10);
        if (!Number.isNaN(suffix) && suffix > maxNum) {
            maxNum = suffix;
        }
    }

    for (let offset = 1; offset <= 25; offset += 1) {
        const candidate = `${prefix}${String(maxNum + offset).padStart(4, "0")}`;
        const [dup] = await connection.execute(
            `SELECT id FROM teams WHERE team_code = ? LIMIT 1`,
            [candidate]
        );
        if (!dup.length) return candidate;
    }

    return `${prefix}${randomBytes(3).toString("hex").toUpperCase()}`.slice(0, 32);
};

const expireOverdueInvitations = async (conn, filterSql = "", params = []) => {
    await conn.execute(
        `UPDATE team_invitations
         SET status = 'EXPIRED'
         WHERE status = 'PENDING'
           AND expires_at <= NOW()
           ${filterSql}`,
        params
    );
};

const buildTeamInvitationEmail = ({
    inviteeName,
    teamName,
    teamCode,
    leaderName,
    leaderEmail,
    expiresAt,
    portalLink
}) => {
    const firstName = String(inviteeName || "Student").trim().split(/\s+/)[0] || "Student";
    const expiryLabel = formatDateTime(expiresAt);

    return {
        subject: `Team Invitation: Join "${teamName}" · ProjectHub KIET`,
        html: `
            <div style="background-color:#f8fafc;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#334155;">
                <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:32px 36px;">
                    <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#1e3a8a;">
                        ProjectHub · KIET Department Portal
                    </p>
                    <h1 style="margin:0 0 18px;font-size:21px;line-height:1.3;color:#0f172a;">
                        You are invited to join a project team
                    </h1>
                    <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">
                        Hi ${escapeHtml(firstName)},
                    </p>
                    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;">
                        <strong>${escapeHtml(leaderName)}</strong> has invited you to join team
                        <strong>${escapeHtml(teamName)}</strong> (${escapeHtml(teamCode)}) on ProjectHub.
                    </p>
                    <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:16px 18px;margin:0 0 22px;font-size:13px;line-height:1.7;">
                        <div><strong>Team Name:</strong> ${escapeHtml(teamName)}</div>
                        <div><strong>Team ID:</strong> ${escapeHtml(teamCode)}</div>
                        <div><strong>Team Leader:</strong> ${escapeHtml(leaderName)} (${escapeHtml(leaderEmail)})</div>
                        <div><strong>Expires On:</strong> ${escapeHtml(expiryLabel)}</div>
                    </div>
                    <div style="text-align:center;margin:24px 0 14px;">
                        <a href="${escapeHtml(portalLink)}"
                           style="background-color:#1e3a8a;color:#ffffff;padding:12px 24px;text-decoration:none;border-radius:8px;font-size:13.5px;font-weight:600;display:inline-block;">
                            Review Invitation on Dashboard
                        </a>
                    </div>
                    <p style="margin:0;font-size:12px;color:#64748b;text-align:center;">
                        Sign in to your Student Dashboard to Accept or Reject this invitation before it expires.
                    </p>
                </div>
            </div>
        `
    };
};

export const getStudentTeamState = async (studentUserId) => {
    const settings = await getSystemSettings();
    const maxTeamSize = resolveMaxStudentTeamSize(settings);
    const defaultExpiryHours = Number(settings?.team_invitation_expiry_hours || 72);

    await expireOverdueInvitations(db);

    const [teamRows] = await db.execute(
        `SELECT t.id, t.team_code AS teamCode, t.team_name AS teamName, t.batch,
                t.leader_student_id AS leaderStudentId, t.assigned_faculty_id AS assignedFacultyId,
                t.created_at AS createdAt,
                l.name AS leaderName, l.email AS leaderEmail, l.college_id AS leaderCollegeId,
                f.name AS assignedFacultyName
         FROM team_members tm
         INNER JOIN teams t ON t.id = tm.team_id
         INNER JOIN users l ON l.id = t.leader_student_id
         LEFT JOIN users f ON f.id = t.assigned_faculty_id
         WHERE tm.student_id = ?
         LIMIT 1`,
        [studentUserId]
    );

    let team = null;
    let role = null;
    let sentInvitations = [];

    if (teamRows.length > 0) {
        const baseTeam = teamRows[0];
        const isLeader = Number(baseTeam.leaderStudentId) === Number(studentUserId);
        role = isLeader ? "LEADER" : "MEMBER";

        const [memberRows, allocRows, sentRows] = await Promise.all([
            db.execute(
                `SELECT u.id, u.name, u.college_id AS collegeId, u.email,
                        sp.batch, tm.joined_at AS joinedAt
                 FROM team_members tm
                 INNER JOIN users u ON u.id = tm.student_id
                 LEFT JOIN student_profiles sp ON sp.user_id = u.id
                 WHERE tm.team_id = ?
                 ORDER BY CASE WHEN u.id = ? THEN 0 ELSE 1 END, u.name ASC`,
                [baseTeam.id, baseTeam.leaderStudentId]
            ),
            db.execute(
                `SELECT pa.id, pa.allocation_code AS allocationCode, pa.status,
                        pi.title AS projectTitle, pi.project_code AS projectCode
                 FROM project_allocations pa
                 INNER JOIN project_ideas pi ON pi.id = pa.project_id
                 WHERE pa.target_type = 'TEAM'
                   AND pa.team_id = ?
                   AND pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
                 ORDER BY pa.created_at DESC
                 LIMIT 1`,
                [baseTeam.id]
            ),
            isLeader
                ? db.execute(
                      `SELECT ti.id, ti.invited_student_id AS studentId,
                              u.name AS studentName, u.college_id AS studentCollegeId, u.email AS studentEmail,
                              ti.status, ti.expires_at AS expiresAt, ti.responded_at AS respondedAt,
                              ti.created_at AS createdAt
                       FROM team_invitations ti
                       INNER JOIN users u ON u.id = ti.invited_student_id
                       WHERE ti.team_id = ?
                       ORDER BY CASE WHEN ti.status = 'PENDING' THEN 0 ELSE 1 END, ti.created_at DESC`,
                      [baseTeam.id]
                  )
                : Promise.resolve([[]])
        ]);

        const members = memberRows[0].map((m) => ({
            ...m,
            isLeader: Number(m.id) === Number(baseTeam.leaderStudentId)
        }));

        const activeAllocation = allocRows[0][0] || null;
        sentInvitations = sentRows[0] || [];

        team = {
            ...baseTeam,
            memberCount: members.length,
            maxTeamSize,
            members,
            hasActiveAllocation: Boolean(activeAllocation),
            activeAllocation
        };
    }

    const [receivedRows] = await db.execute(
        `SELECT ti.id, ti.team_id AS teamId, t.team_code AS teamCode, t.team_name AS teamName,
                t.batch, ti.status, ti.expires_at AS expiresAt, ti.responded_at AS respondedAt,
                ti.created_at AS createdAt,
                l.name AS leaderName, l.college_id AS leaderCollegeId, l.email AS leaderEmail,
                (SELECT COUNT(*) FROM team_members tm WHERE tm.team_id = t.id) AS memberCount
         FROM team_invitations ti
         INNER JOIN teams t ON t.id = ti.team_id
         INNER JOIN users l ON l.id = ti.invited_by_user_id
         WHERE ti.invited_student_id = ?
         ORDER BY CASE WHEN ti.status = 'PENDING' THEN 0 ELSE 1 END, ti.created_at DESC`,
        [studentUserId]
    );

    const receivedInvitations = receivedRows.map((inv) => ({
        ...inv,
        memberCount: Number(inv.memberCount || 0),
        maxTeamSize
    }));

    return {
        team,
        role,
        sentInvitations,
        receivedInvitations,
        settings: {
            maxTeamSize,
            defaultInvitationExpiryHours: defaultExpiryHours
        }
    };
};

export const searchCandidateStudents = async ({ studentUserId, query = "" }) => {
    const clean = String(query || "").trim();
    if (clean.length < 2) return [];

    const like = `%${clean}%`;
    const [rows] = await db.execute(
        `SELECT u.id, u.name, u.college_id AS collegeId, u.email,
                sp.batch, MAX(tm.team_id) AS teamId
         FROM users u
         LEFT JOIN student_profiles sp ON sp.user_id = u.id
         LEFT JOIN team_members tm ON tm.student_id = u.id
         WHERE u.role = 'STUDENT'
           AND u.account_status IN ('ACTIVE', 'PENDING_ACTIVATION')
           AND u.id <> ?
           AND (LOWER(u.email) LIKE LOWER(?) OR LOWER(u.college_id) LIKE LOWER(?) OR LOWER(u.name) LIKE LOWER(?))
         GROUP BY u.id, u.name, u.college_id, u.email, sp.batch
         ORDER BY CASE WHEN MAX(tm.team_id) IS NULL THEN 0 ELSE 1 END, u.name ASC
         LIMIT 8`,
        [studentUserId, like, like, like]
    );

    return rows.map((row) => ({
        ...row,
        inTeam: Boolean(row.teamId)
    }));
};

export const createStudentTeam = async ({ studentUserId, teamName, teamCode }) => {
    const cleanName = String(teamName || "").trim();
    const cleanCode = teamCode ? String(teamCode).trim().toUpperCase() : "";

    if (cleanName.length < 2 || cleanName.length > 100) {
        throw new TeamServiceError("Team Name must be between 2 and 100 characters.", 400);
    }
    if (cleanCode && !TEAM_CODE_REGEX.test(cleanCode)) {
        throw new TeamServiceError(
            "Team ID may only contain letters, numbers, hyphens, or underscores (3–32 characters).",
            400
        );
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [studentRows] = await connection.execute(
            `SELECT u.id, u.name, u.role, sp.batch, sp.assigned_faculty_id
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             WHERE u.id = ? AND u.role = 'STUDENT'
             LIMIT 1 FOR UPDATE`,
            [studentUserId]
        );
        if (!studentRows.length) {
            throw new TeamServiceError("Student account not found.", 404);
        }

        const [existingMembership] = await connection.execute(
            `SELECT t.team_name AS teamName
             FROM team_members tm
             INNER JOIN teams t ON t.id = tm.team_id
             WHERE tm.student_id = ?
             LIMIT 1 FOR UPDATE`,
            [studentUserId]
        );
        if (existingMembership.length) {
            throw new TeamServiceError(
                `You already belong to team "${existingMembership[0].teamName}". A student can join only one active team.`,
                409
            );
        }

        const [existingIndividualAlloc] = await connection.execute(
            `SELECT allocation_code
             FROM project_allocations
             WHERE target_type = 'STUDENT'
               AND student_id = ?
               AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
             LIMIT 1 FOR UPDATE`,
            [studentUserId]
        );
        if (existingIndividualAlloc.length) {
            throw new TeamServiceError(
                `You already hold an active individual allocation (${existingIndividualAlloc[0].allocation_code}) and cannot form a new team.`,
                409
            );
        }

        const [dupName] = await connection.execute(
            `SELECT id FROM teams WHERE LOWER(TRIM(team_name)) = LOWER(?) LIMIT 1`,
            [cleanName]
        );
        if (dupName.length) {
            throw new TeamServiceError(`Team name "${cleanName}" is already taken.`, 409);
        }

        let resolvedCode = cleanCode;
        if (resolvedCode) {
            const [dupCode] = await connection.execute(
                `SELECT id FROM teams WHERE UPPER(team_code) = ? LIMIT 1`,
                [resolvedCode]
            );
            if (dupCode.length) {
                throw new TeamServiceError(`Team ID "${resolvedCode}" already exists.`, 409);
            }
        } else {
            resolvedCode = await generateUniqueTeamCode(connection);
        }

        const resolvedBatch = String(studentRows[0].batch || "2025-27").trim() || "2025-27";
        const [insertTeam] = await connection.execute(
            `INSERT INTO teams (team_code, team_name, batch, leader_student_id, assigned_faculty_id)
             VALUES (?, ?, ?, ?, ?)`,
            [
                resolvedCode,
                cleanName,
                resolvedBatch,
                studentUserId,
                studentRows[0].assigned_faculty_id || null
            ]
        );

        await connection.execute(
            `INSERT INTO team_members (team_id, student_id) VALUES (?, ?)`,
            [insertTeam.insertId, studentUserId]
        );

        await createNotification(
            studentUserId,
            "Team Created",
            `You created team "${cleanName}" (${resolvedCode}) as Team Leader.`,
            connection
        );

        await connection.commit();
        return getStudentTeamState(studentUserId);
    } catch (error) {
        await connection.rollback();
        if (error.code === "ER_DUP_ENTRY") {
            throw new TeamServiceError(
                "A team with this Team Name or Team ID already exists, or you already belong to a team.",
                409
            );
        }
        throw error;
    } finally {
        connection.release();
    }
};

export const sendTeamInvitation = async ({ leaderUserId, identifier, expiryHours }) => {
    const cleanIdentifier = String(identifier || "").trim();
    if (!cleanIdentifier) {
        throw new TeamServiceError("Enter the student's college email address or College ID.", 400);
    }

    const settings = await getSystemSettings();
    const maxTeamSize = resolveMaxStudentTeamSize(settings);
    const defaultExpiry = Number(settings?.team_invitation_expiry_hours || 72);
    const resolvedExpiryHours =
        expiryHours !== undefined && expiryHours !== null && String(expiryHours).trim() !== ""
            ? Number(expiryHours)
            : defaultExpiry;

    if (
        !Number.isInteger(resolvedExpiryHours) ||
        resolvedExpiryHours < 1 ||
        resolvedExpiryHours > 720
    ) {
        throw new TeamServiceError("Invitation expiry must be between 1 and 720 hours.", 400);
    }

    let emailPayload = null;
    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        const [teamRows] = await connection.execute(
            `SELECT t.id, t.team_code, t.team_name, t.leader_student_id,
                    l.name AS leader_name, l.email AS leader_email
             FROM teams t
             INNER JOIN users l ON l.id = t.leader_student_id
             WHERE t.leader_student_id = ?
             LIMIT 1 FOR UPDATE`,
            [leaderUserId]
        );

        if (!teamRows.length) {
            throw new TeamServiceError("Only a Team Leader can send team invitations.", 403);
        }

        const team = teamRows[0];
        await expireOverdueInvitations(connection, "AND team_id = ?", [team.id]);

        const [currentMembers] = await connection.execute(
            `SELECT student_id FROM team_members WHERE team_id = ? FOR UPDATE`,
            [team.id]
        );

        if (currentMembers.length >= maxTeamSize) {
            throw new TeamServiceError(
                `Your team already has ${maxTeamSize} members. Maximum team size is ${maxTeamSize}.`,
                409
            );
        }

        const [targetRows] = await connection.execute(
            `SELECT id, name, email, college_id, account_status
             FROM users
             WHERE role = 'STUDENT'
               AND (LOWER(email) = LOWER(?) OR LOWER(college_id) = LOWER(?))
             LIMIT 1`,
            [cleanIdentifier, cleanIdentifier]
        );

        if (!targetRows.length) {
            throw new TeamServiceError(
                "No registered student was found matching that college email or College ID.",
                404
            );
        }

        const target = targetRows[0];
        if (!["ACTIVE", "PENDING_ACTIVATION"].includes(target.account_status)) {
            throw new TeamServiceError(
                `${target.name} does not have an eligible active student account.`,
                400
            );
        }

        if (Number(target.id) === Number(leaderUserId)) {
            throw new TeamServiceError("You cannot invite yourself to your own team.", 400);
        }

        if (currentMembers.some((m) => Number(m.student_id) === Number(target.id))) {
            throw new TeamServiceError(`${target.name} is already a member of your team.`, 409);
        }

        const [otherTeamRows] = await connection.execute(
            `SELECT t.team_name AS teamName
             FROM team_members tm
             INNER JOIN teams t ON t.id = tm.team_id
             WHERE tm.student_id = ?
             LIMIT 1 FOR UPDATE`,
            [target.id]
        );
        if (otherTeamRows.length) {
            throw new TeamServiceError(
                `${target.name} is already an accepted member of team "${otherTeamRows[0].teamName}".`,
                409
            );
        }

        const [dupInvite] = await connection.execute(
            `SELECT id
             FROM team_invitations
             WHERE team_id = ?
               AND invited_student_id = ?
               AND status = 'PENDING'
               AND expires_at > NOW()
             LIMIT 1 FOR UPDATE`,
            [team.id, target.id]
        );
        if (dupInvite.length) {
            throw new TeamServiceError(
                `A pending invitation has already been sent to ${target.name}.`,
                409
            );
        }

        const rawToken = randomBytes(32).toString("hex");
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");
        const expiresAt = new Date(Date.now() + resolvedExpiryHours * 60 * 60 * 1000);

        const [inviteResult] = await connection.execute(
            `INSERT INTO team_invitations
                (team_id, invited_by_user_id, invited_student_id, token_hash, status, expires_at)
             VALUES (?, ?, ?, ?, 'PENDING', ?)`,
            [team.id, leaderUserId, target.id, tokenHash, expiresAt]
        );

        await createNotification(
            target.id,
            "New Team Invitation",
            `${team.leader_name} invited you to join team "${team.team_name}" (${team.team_code}). Accept or reject before ${formatDateTime(expiresAt)}.`,
            connection
        );

        const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
        emailPayload = {
            to: target.email,
            ...buildTeamInvitationEmail({
                inviteeName: target.name,
                teamName: team.team_name,
                teamCode: team.team_code,
                leaderName: team.leader_name,
                leaderEmail: team.leader_email,
                expiresAt,
                portalLink: `${clientUrl}/student/dashboard`
            }),
            invitationId: inviteResult.insertId,
            targetName: target.name,
            targetEmail: target.email,
            expiresAt
        };

        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }

    let emailDelivered = false;
    let emailWarning = null;
    if (emailPayload) {
        if (isEmailConfigured()) {
            let timer;
            try {
                const emailPromise = sendEmail({
                    to: emailPayload.to,
                    subject: emailPayload.subject,
                    html: emailPayload.html
                });
                emailPromise.catch(() => {});

                const outcome = await Promise.race([
                    emailPromise.then(() => "SENT"),
                    new Promise((resolve) => {
                        timer = setTimeout(() => resolve("QUEUED"), 3500);
                    })
                ]);
                if (outcome === "SENT") {
                    emailDelivered = true;
                } else {
                    emailWarning =
                        "Invitation sent and in-app notification created; email delivery is still in progress.";
                }
            } catch (mailError) {
                emailWarning = `Invitation saved, but email delivery failed: ${mailError.message}`;
            } finally {
                if (timer) clearTimeout(timer);
            }
        } else {
            emailWarning =
                "Invitation created and in-app notification sent (SMTP email is not configured).";
        }
    }

    const state = await getStudentTeamState(leaderUserId);
    return {
        state,
        emailDelivered,
        warning: emailWarning,
        invitedEmail: emailPayload?.targetEmail,
        invitedName: emailPayload?.targetName
    };
};

export const respondToTeamInvitation = async ({ studentUserId, invitationId, action }) => {
    const normalizedAction = String(action || "").trim().toUpperCase();
    if (!["ACCEPT", "REJECT"].includes(normalizedAction)) {
        throw new TeamServiceError("Action must be ACCEPT or REJECT.", 400);
    }

    const settings = await getSystemSettings();
    const maxTeamSize = resolveMaxStudentTeamSize(settings);

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [invRows] = await connection.execute(
            `SELECT ti.*, t.team_name, t.team_code, t.leader_student_id, t.assigned_faculty_id,
                    stu.name AS student_name, stu.college_id AS student_college_id
             FROM team_invitations ti
             INNER JOIN teams t ON t.id = ti.team_id
             INNER JOIN users stu ON stu.id = ti.invited_student_id
             WHERE ti.id = ? AND ti.invited_student_id = ?
             LIMIT 1 FOR UPDATE`,
            [invitationId, studentUserId]
        );

        if (!invRows.length) {
            throw new TeamServiceError("Team invitation not found.", 404);
        }

        const invitation = invRows[0];
        if (invitation.status !== "PENDING") {
            throw new TeamServiceError(
                `This invitation has already been ${invitation.status.toLowerCase()}.`,
                400
            );
        }

        if (new Date(invitation.expires_at).getTime() <= Date.now()) {
            await connection.execute(
                `UPDATE team_invitations SET status = 'EXPIRED' WHERE id = ?`,
                [invitation.id]
            );
            await connection.commit();
            throw new TeamServiceError("This team invitation has expired.", 400);
        }

        if (normalizedAction === "REJECT") {
            await connection.execute(
                `UPDATE team_invitations
                 SET status = 'REJECTED', responded_at = NOW()
                 WHERE id = ?`,
                [invitation.id]
            );

            await createNotification(
                invitation.leader_student_id,
                "Team Invitation Rejected",
                `${invitation.student_name} (${invitation.student_college_id}) declined the invitation to join team "${invitation.team_name}".`,
                connection
            );

            await connection.commit();
            return {
                action: "REJECTED",
                state: await getStudentTeamState(studentUserId)
            };
        }

        // ACCEPT: lock team, check student single-team rule, active individual allocation, and team size <= 4
        await connection.execute(
            `SELECT id FROM teams WHERE id = ? LIMIT 1 FOR UPDATE`,
            [invitation.team_id]
        );

        const [existingTeamRows] = await connection.execute(
            `SELECT t.team_name
             FROM team_members tm
             INNER JOIN teams t ON t.id = tm.team_id
             WHERE tm.student_id = ?
             LIMIT 1 FOR UPDATE`,
            [studentUserId]
        );
        if (existingTeamRows.length) {
            throw new TeamServiceError(
                `You already belong to team "${existingTeamRows[0].team_name}" and cannot accept multiple team invitations.`,
                409
            );
        }

        const [individualAlloc] = await connection.execute(
            `SELECT allocation_code
             FROM project_allocations
             WHERE target_type = 'STUDENT'
               AND student_id = ?
               AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
             LIMIT 1 FOR UPDATE`,
            [studentUserId]
        );
        if (individualAlloc.length) {
            throw new TeamServiceError(
                `You already hold an individual allocation (${individualAlloc[0].allocation_code}) and cannot join a team.`,
                409
            );
        }

        const [teamMembers] = await connection.execute(
            `SELECT student_id FROM team_members WHERE team_id = ? FOR UPDATE`,
            [invitation.team_id]
        );

        if (teamMembers.length >= maxTeamSize) {
            throw new TeamServiceError(
                `Team "${invitation.team_name}" already reached the maximum size of ${maxTeamSize} members.`,
                409
            );
        }

        await connection.execute(
            `UPDATE team_invitations
             SET status = 'ACCEPTED', responded_at = NOW()
             WHERE id = ?`,
            [invitation.id]
        );

        await connection.execute(
            `INSERT INTO team_members (team_id, student_id) VALUES (?, ?)`,
            [invitation.team_id, studentUserId]
        );

        if (invitation.assigned_faculty_id) {
            await connection.execute(
                `UPDATE student_profiles SET assigned_faculty_id = ? WHERE user_id = ?`,
                [invitation.assigned_faculty_id, studentUserId]
            );
        }

        const existingMemberIds = teamMembers.map((m) => m.student_id);
        if (existingMemberIds.length > 0) {
            await createBulkNotifications(
                existingMemberIds,
                "Team Invitation Accepted",
                `${invitation.student_name} (${invitation.student_college_id}) accepted the invitation and joined team "${invitation.team_name}".`,
                connection
            );
        }

        await createNotification(
            studentUserId,
            "Joined Project Team",
            `You are now a member of team "${invitation.team_name}" (${invitation.team_code}).`,
            connection
        );

        await connection.commit();
        return {
            action: "ACCEPTED",
            state: await getStudentTeamState(studentUserId)
        };
    } catch (error) {
        await connection.rollback();
        if (error.code === "ER_DUP_ENTRY") {
            throw new TeamServiceError("You already belong to an active team.", 409);
        }
        throw error;
    } finally {
        connection.release();
    }
};

export const cancelTeamInvitation = async ({ leaderUserId, invitationId }) => {
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [rows] = await connection.execute(
            `SELECT ti.id, ti.status
             FROM team_invitations ti
             INNER JOIN teams t ON t.id = ti.team_id
             WHERE ti.id = ? AND t.leader_student_id = ?
             LIMIT 1 FOR UPDATE`,
            [invitationId, leaderUserId]
        );

        if (!rows.length) {
            throw new TeamServiceError("Invitation not found or permission denied.", 404);
        }
        if (rows[0].status !== "PENDING") {
            throw new TeamServiceError("Only pending invitations can be cancelled.", 400);
        }

        await connection.execute(
            `UPDATE team_invitations SET status = 'CANCELLED' WHERE id = ?`,
            [invitationId]
        );

        await connection.commit();
        return getStudentTeamState(leaderUserId);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};

export const removeStudentTeamMember = async ({ leaderUserId, memberStudentId }) => {
    const targetId = Number(memberStudentId);
    if (!Number.isInteger(targetId) || targetId <= 0) {
        throw new TeamServiceError("Invalid team member ID.", 400);
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        const [teamRows] = await connection.execute(
            `SELECT id, team_name, team_code, leader_student_id
             FROM teams
             WHERE leader_student_id = ?
             LIMIT 1 FOR UPDATE`,
            [leaderUserId]
        );

        if (!teamRows.length) {
            throw new TeamServiceError("Only a Team Leader can remove team members.", 403);
        }

        const team = teamRows[0];
        if (Number(team.leader_student_id) === targetId) {
            throw new TeamServiceError("The Team Leader cannot remove themselves from the team.", 400);
        }

        const [allocRows] = await connection.execute(
            `SELECT allocation_code
             FROM project_allocations
             WHERE target_type = 'TEAM'
               AND team_id = ?
               AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
             LIMIT 1 FOR UPDATE`,
            [team.id]
        );

        if (allocRows.length) {
            throw new TeamServiceError(
                `Cannot remove team members after project allocation (${allocRows[0].allocation_code}). Contact Faculty/Admin or raise a Team Issue concern.`,
                409
            );
        }

        const [memberRows] = await connection.execute(
            `SELECT u.id, u.name
             FROM team_members tm
             INNER JOIN users u ON u.id = tm.student_id
             WHERE tm.team_id = ? AND tm.student_id = ?
             LIMIT 1 FOR UPDATE`,
            [team.id, targetId]
        );

        if (!memberRows.length) {
            throw new TeamServiceError("Student is not a member of your team.", 404);
        }

        await connection.execute(
            `DELETE FROM team_members WHERE team_id = ? AND student_id = ?`,
            [team.id, targetId]
        );

        await connection.execute(
            `UPDATE student_profiles SET assigned_faculty_id = NULL WHERE user_id = ?`,
            [targetId]
        );

        const [remainingRows] = await connection.execute(
            `SELECT student_id FROM team_members WHERE team_id = ?`,
            [team.id]
        );

        await createNotification(
            targetId,
            "Removed from Team",
            `You were removed from team "${team.team_name}" (${team.team_code}) by the Team Leader.`,
            connection
        );

        const remainingIds = remainingRows.map((m) => m.student_id);
        if (remainingIds.length > 0) {
            await createBulkNotifications(
                remainingIds,
                "Team Membership Changed",
                `${memberRows[0].name} was removed from team "${team.team_name}".`,
                connection
            );
        }

        await connection.commit();
        return getStudentTeamState(leaderUserId);
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
};
