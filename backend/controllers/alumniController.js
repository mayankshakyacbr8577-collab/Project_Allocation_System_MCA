import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes } from "crypto";
import { Readable } from "stream";
import ExcelJS from "exceljs";

import {
    getAllAlumni,
    getAlumniInvitationStats,
    addAlumni,
    updateAlumni,
    deleteAlumni,
    upsertAlumniBatch
} from "../services/alumniService.js";

import {
    createProjectForAlumni,
    getLookupTags
} from "../services/projectService.js";

import { isEmailConfigured, sendEmail } from "../services/emailService.js";
import { db } from "../config/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const KIET_LOGO_PATH = path.resolve(__dirname, "../../frontend/src/assets/logo.png");
const ALLOWED_DURATIONS = [24, 48, 72, 120, 168, 360];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const escapeHtml = (value = "") =>
    String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

const formatDeadlineDate = (dateObj) =>
    dateObj.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });

const buildAlumniInvitationEmail = ({ alumniName, invitationLink, expiryDate }) => {
    const firstName = String(alumniName || "Alumni").trim().split(/\s+/)[0] || "Alumni";
    const formattedDeadline = formatDeadlineDate(expiryDate);
    const hasLogo = fs.existsSync(KIET_LOGO_PATH);

    const subject = "Invitation to contribute a project idea · KIET MCA";
    const html = `
        <div style="background-color:#f8fafc;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#475569;">
            <div style="max-width:580px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:8px;padding:36px 40px;">
                ${
                    hasLogo
                        ? `<div style="margin-bottom:24px;">
                               <img src="cid:kiet-logo" alt="KIET University" style="height:60px;width:auto;display:block;" />
                           </div>`
                        : `<div style="margin-bottom:20px;font-size:18px;font-weight:700;color:#1e3a8a;">KIET University</div>`
                }

                <h1 style="margin:0 0 20px;font-size:22px;line-height:1.3;font-weight:500;color:#1e3a8a;">
                    Help shape the next generation of engineers
                </h1>

                <p style="margin:0 0 14px;font-size:13.5px;line-height:1.6;color:#475569;">
                    Dear ${escapeHtml(firstName)},
                </p>

                <p style="margin:0 0 14px;font-size:13.5px;line-height:1.6;color:#475569;">
                    The MCA Department at KIET Group of Institutions invites you to share an industry-oriented project idea with our students.
                </p>

                <p style="margin:0 0 26px;font-size:13.5px;line-height:1.6;color:#475569;">
                    Your experience can help students work on relevant challenges, develop practical skills and create solutions with measurable impact.
                </p>

                <div style="text-align:center;margin:26px 0 12px;">
                    <a href="${escapeHtml(invitationLink)}"
                       style="background-color:#1e3a8a;color:#ffffff;padding:12px 26px;text-decoration:none;border-radius:8px;font-size:13.5px;font-weight:600;display:inline-block;">
                        Submit Project Idea
                    </a>
                </div>

                <p style="margin:0 0 28px;text-align:center;font-size:11px;color:#94a3b8;">
                    Unique invitation link &middot; Submission deadline: ${escapeHtml(formattedDeadline)}
                </p>

                <div style="font-size:13px;line-height:1.6;color:#475569;">
                    <p style="margin:0 0 2px;">Warm regards,</p>
                    <p style="margin:0;font-weight:700;color:#334155;">Department Project Coordinator</p>
                    <p style="margin:0;color:#475569;">KIET Group of Institutions</p>
                </div>
            </div>
        </div>
    `;

    const attachments = hasLogo
        ? [{ filename: "logo.png", path: KIET_LOGO_PATH, cid: "kiet-logo" }]
        : undefined;

    return { subject, html, attachments };
};

// Get all alumni
export const fetchAlumni = async (req, res) => {
    try {
        const alumni = await getAllAlumni({
            search: req.query.search || "",
            graduationYear: req.query.graduationYear || "",
            invitationStatus: req.query.invitationStatus || ""
        });

        return res.status(200).json({
            success: true,
            total: alumni.length,
            alumni
        });
    } catch (error) {
        console.error("Fetch alumni error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch alumni."
        });
    }
};

// Get alumni outreach funnel statistics
export const fetchAlumniStats = async (req, res) => {
    try {
        const stats = await getAlumniInvitationStats();
        return res.status(200).json({
            success: true,
            stats,
            smtpConfigured: isEmailConfigured()
        });
    } catch (error) {
        console.error("Fetch alumni stats error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to fetch alumni outreach statistics."
        });
    }
};

// Add new alumni
export const createAlumni = async (req, res) => {
    try {
        const { name, email } = req.body;

        if (!name || !email) {
            return res.status(400).json({
                success: false,
                message: "Name and email are required."
            });
        }

        const id = await addAlumni(req.body);

        return res.status(201).json({
            success: true,
            message: "Alumni added successfully.",
            id
        });
    } catch (error) {
        console.error("Create alumni error:", error.message);

        return res.status(error.code === "ER_DUP_ENTRY" ? 409 : 500).json({
            success: false,
            message: error.code === "ER_DUP_ENTRY"
                ? "This email already exists."
                : "Unable to add alumni."
        });
    }
};

// Update alumni
export const editAlumni = async (req, res) => {
    try {
        const { name, email } = req.body;

        if (!name || !email) {
            return res.status(400).json({
                success: false,
                message: "Name and email are required."
            });
        }

        const updated = await updateAlumni(req.params.id, req.body);

        if (!updated) {
            return res.status(404).json({
                success: false,
                message: "Alumni not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Alumni updated successfully."
        });
    } catch (error) {
        console.error("Update alumni error:", error.message);

        return res.status(error.code === "ER_DUP_ENTRY" ? 409 : 500).json({
            success: false,
            message: error.code === "ER_DUP_ENTRY"
                ? "This email already exists."
                : "Unable to update alumni."
        });
    }
};

// Delete alumni
export const removeAlumni = async (req, res) => {
    try {
        const deleted = await deleteAlumni(req.params.id);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                message: "Alumni not found."
            });
        }

        return res.status(200).json({
            success: true,
            message: "Alumni deleted successfully."
        });
    } catch (error) {
        console.error("Delete alumni error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to delete alumni."
        });
    }
};

const issueInvitationForAlumniRecord = async ({ alumni, durationHours, customMessage = "" }) => {
    const token = randomBytes(32).toString("hex");
    const expiryDate = new Date(Date.now() + durationHours * 60 * 60 * 1000);
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");
    const invitationLink = `${clientUrl}/alumni/invitation?token=${token}`;

    await db.execute(
        `UPDATE alumni
         SET invite_token = ?,
             invite_expires_at = ?,
             invitation_status = 'INVITATION_SENT',
             last_contact_at = NOW()
         WHERE id = ?`,
        [token, expiryDate, alumni.id]
    );

    let emailDelivered = false;
    let warning = null;
    try {
        const { subject, html, attachments } = buildAlumniInvitationEmail({
            alumniName: alumni.name,
            invitationLink,
            expiryDate
        });
        const finalHtml = customMessage
            ? html.replace(
                  "<div style=\"text-align:center;",
                  `<p style="margin:0 0 18px;padding:12px 14px;background:#f8fafc;border-left:3px solid #1e3a8a;font-size:13px;color:#334155;">${escapeHtml(customMessage)}</p><div style="text-align:center;`
              )
            : html;
        await sendEmail({
            to: alumni.email,
            subject,
            html: finalHtml,
            attachments
        });
        emailDelivered = true;
    } catch (emailErr) {
        warning = emailErr.code === "EMAIL_NOT_CONFIGURED"
            ? "SMTP email credentials are not configured; invitation link generated."
            : emailErr.message;
    }

    return {
        id: alumni.id,
        name: alumni.name,
        email: alumni.email,
        invitationLink,
        expiresAt: expiryDate,
        emailDelivered,
        warning
    };
};

// Bulk register/upsert multiple alumni
export const bulkCreateAlumni = async (req, res) => {
    try {
        const alumniList = Array.isArray(req.body?.alumniList) ? req.body.alumniList : [];

        if (alumniList.length === 0) {
            return res.status(400).json({
                success: false,
                message: "At least one alumni entry is required."
            });
        }

        for (const item of alumniList) {
            if (!item?.name || !String(item.name).trim() || !item?.email || !EMAIL_REGEX.test(String(item.email).trim())) {
                return res.status(400).json({
                    success: false,
                    message: "Each alumni entry must include a valid name and email address."
                });
            }
        }

        const saved = await upsertAlumniBatch(alumniList);
        const createdCount = saved.filter((s) => s.created).length;

        return res.status(201).json({
            success: true,
            message: `${createdCount} new alumni added (${saved.length - createdCount} existing updated).`,
            alumni: saved
        });
    } catch (error) {
        console.error("Bulk create alumni error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to save alumni records."
        });
    }
};

// Bulk import alumni from Excel (.xlsx) or CSV (.csv)
export const importAlumniRecords = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please upload an .xlsx or .csv file."
            });
        }

        const ext = path.extname(req.file.originalname || "").toLowerCase();
        const workbook = new ExcelJS.Workbook();
        if (ext === ".csv") {
            await workbook.csv.read(Readable.from(req.file.buffer));
        } else {
            await workbook.xlsx.load(req.file.buffer);
        }

        const sheet = workbook.worksheets[0];
        if (!sheet || sheet.rowCount < 2) {
            return res.status(400).json({
                success: false,
                message: "Uploaded file contains no data rows."
            });
        }

        const normalizeCell = (val) => {
            if (val == null) return "";
            if (typeof val === "object" && val.text) return String(val.text).trim();
            if (typeof val === "object" && val.result !== undefined) return String(val.result).trim();
            return String(val).trim();
        };

        const headerRow = sheet.getRow(1);
        const headers = {};
        headerRow.eachCell((cell, colNumber) => {
            const key = normalizeCell(cell.value).toLowerCase().replace(/[^a-z0-9]/g, "");
            if (key) headers[key] = colNumber;
        });

        const getCol = (row, keys) => {
            for (const k of keys) {
                const col = headers[k];
                if (col) {
                    const text = normalizeCell(row.getCell(col).value);
                    if (text) return text;
                }
            }
            return "";
        };

        const parsedList = [];
        const skipped = [];

        for (let rowIdx = 2; rowIdx <= sheet.rowCount; rowIdx++) {
            const row = sheet.getRow(rowIdx);
            const firstName = getCol(row, ["firstname", "first"]);
            const lastName = getCol(row, ["lastname", "last"]);
            const fullName = getCol(row, ["name", "alumniname", "fullname"]) || `${firstName} ${lastName}`.trim();
            const email = getCol(row, ["email", "emailaddress", "mail"]).toLowerCase();
            const gradRaw = getCol(row, ["graduationyear", "passoutyear", "batchyear", "graduation", "year"]);
            const company = getCol(row, ["company", "organization", "organisation"]);
            const designation = getCol(row, ["designation", "role", "title", "position"]);

            if (!fullName && !email) continue;

            if (!fullName || !email || !EMAIL_REGEX.test(email)) {
                skipped.push({ row: rowIdx, email: email || "(missing)" });
                continue;
            }

            const gradNum = /^\d{4}$/.test(gradRaw) ? Number(gradRaw) : null;
            parsedList.push({
                name: fullName,
                email,
                graduationYear: gradNum,
                company: company || null,
                designation: designation || null
            });
        }

        if (parsedList.length === 0) {
            return res.status(400).json({
                success: false,
                message: "No valid alumni records found. Ensure Name and Email columns are present."
            });
        }

        const saved = await upsertAlumniBatch(parsedList);
        const createdCount = saved.filter((s) => s.created).length;
        const updatedCount = saved.length - createdCount;

        return res.status(200).json({
            success: true,
            message: `Imported ${saved.length} alumni (${createdCount} added, ${updatedCount} updated${skipped.length ? `, ${skipped.length} skipped` : ""}).`,
            createdCount,
            updatedCount,
            skippedCount: skipped.length,
            summary: { total: parsedList.length + skipped.length, imported: saved.length, skipped: skipped.length }
        });
    } catch (error) {
        console.error("Bulk alumni import error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to process alumni import file."
        });
    }
};

export const importAlumni = importAlumniRecords;

// Send or resend invitation with selected expiry
export const sendAlumniInvitation = async (req, res) => {
    try {
        const { id } = req.params;
        const durationHours = Number(req.body?.durationHours || 168);

        if (!ALLOWED_DURATIONS.includes(durationHours)) {
            return res.status(400).json({
                success: false,
                message: "Select a valid invitation duration."
            });
        }

        const [rows] = await db.execute(
            "SELECT * FROM alumni WHERE id = ?",
            [id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Alumni not found."
            });
        }

        const result = await issueInvitationForAlumniRecord({
            alumni: rows[0],
            durationHours,
            customMessage: req.body?.customMessage || ""
        });

        return res.status(200).json({
            success: true,
            message: result.emailDelivered
                ? "Invitation sent successfully."
                : "Invitation token generated and saved (SMTP email not configured on server).",
            ...result
        });

    } catch (error) {
        console.error("Alumni invitation error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to send invitation."
        });
    }
};

// Batch send alumni invitations
export const sendBatchAlumniInvitations = async (req, res) => {
    try {
        const { alumniIds, durationHours = 168, customMessage = "" } = req.body || {};
        const parsedDuration = Number(durationHours);

        if (!ALLOWED_DURATIONS.includes(parsedDuration)) {
            return res.status(400).json({
                success: false,
                message: "Select a valid invitation duration."
            });
        }

        if (!Array.isArray(alumniIds) || alumniIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Select at least one alumni record to invite."
            });
        }

        const cleanIds = [...new Set(alumniIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
        if (cleanIds.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid alumni IDs selected."
            });
        }

        const placeholders = cleanIds.map(() => "?").join(",");
        const [rows] = await db.execute(
            `SELECT * FROM alumni WHERE id IN (${placeholders})`,
            cleanIds
        );

        const results = [];
        let emailDeliveredCount = 0;
        let emailFailedCount = 0;

        for (const alumni of rows) {
            const outcome = await issueInvitationForAlumniRecord({
                alumni,
                durationHours: parsedDuration,
                customMessage
            });
            if (outcome.emailDelivered) {
                emailDeliveredCount++;
            } else {
                emailFailedCount++;
            }
            results.push(outcome);
        }

        return res.status(200).json({
            success: true,
            message:
                emailDeliveredCount > 0
                    ? `Invitations processed for ${results.length} alumni (${emailDeliveredCount} emails sent).`
                    : `Invitation links generated for ${results.length} alumni (SMTP email not configured on server).`,
            smtpConfigured: isEmailConfigured(),
            updatedCount: results.length,
            emailDeliveredCount,
            emailFailedCount,
            results
        });
    } catch (error) {
        console.error("Batch alumni invitation error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to send batch alumni invitations."
        });
    }
};

// Bulk send invitations to multiple alumni (supports existing alumniIds and/or new alumniList)
export const sendBulkAlumniInvitations = async (req, res) => {
    try {
        const durationHours = Number(req.body?.durationHours || 48);
        if (!ALLOWED_DURATIONS.includes(durationHours)) {
            return res.status(400).json({
                success: false,
                message: "Select a valid invitation duration."
            });
        }

        const alumniIds = Array.isArray(req.body?.alumniIds)
            ? [...new Set(req.body.alumniIds.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0))]
            : [];
        const alumniList = Array.isArray(req.body?.alumniList) ? req.body.alumniList : [];

        if (alumniIds.length === 0 && alumniList.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Select or add at least one alumni recipient."
            });
        }

        for (const item of alumniList) {
            if (!item?.name || !String(item.name).trim() || !item?.email || !EMAIL_REGEX.test(String(item.email).trim())) {
                return res.status(400).json({
                    success: false,
                    message: "Each alumni entry must include a valid name and email address."
                });
            }
        }

        const targetIds = [...alumniIds];
        if (alumniList.length > 0) {
            const upserted = await upsertAlumniBatch(alumniList);
            for (const row of upserted) {
                if (!targetIds.includes(row.id)) targetIds.push(row.id);
            }
        }

        const placeholders = targetIds.map(() => "?").join(", ");
        const [recipients] = await db.execute(
            `SELECT * FROM alumni WHERE id IN (${placeholders})`,
            targetIds
        );

        if (recipients.length === 0) {
            return res.status(404).json({
                success: false,
                message: "No matching alumni recipients found."
            });
        }

        const results = [];
        let sentCount = 0;
        let failedCount = 0;

        for (const alumni of recipients) {
            const outcome = await issueInvitationForAlumniRecord({
                alumni,
                durationHours,
                customMessage: req.body?.customMessage || ""
            });
            if (outcome.emailDelivered) {
                sentCount += 1;
                results.push({ id: alumni.id, email: alumni.email, status: "SENT" });
            } else {
                failedCount += 1;
                results.push({
                    id: alumni.id,
                    email: alumni.email,
                    status: "FAILED",
                    error: outcome.warning
                });
            }
        }

        const statusCode = sentCount > 0 ? 200 : 500;
        return res.status(statusCode).json({
            success: sentCount > 0,
            message:
                failedCount === 0
                    ? `Invitation sent to ${sentCount} alumni.`
                    : `Sent to ${sentCount} alumni; ${failedCount} failed.`,
            sentCount,
            failedCount,
            results
        });
    } catch (error) {
        console.error("Bulk alumni invitation error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to send bulk invitations."
        });
    }
};

// Get alumni invitation using token
const getAlumniByToken = async (token) => {
    const [rows] = await db.execute(
        `SELECT
            id,
            name,
            email,
            invite_expires_at,
            invitation_status,
            CASE
                WHEN invite_expires_at IS NOT NULL
                     AND invite_expires_at > NOW()
                THEN 1
                ELSE 0
            END AS is_valid
         FROM alumni
         WHERE invite_token = ?`,
        [token]
    );

    return rows[0] || null;
};

// Verify Alumni Invitation Token
export const verifyAlumniInvitation = async (req, res) => {
    try {
        const { token } = req.query;

        if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({
                success: false,
                message: "A valid invitation token is required."
            });
        }

        const alumni = await getAlumniByToken(token);

        if (!alumni) {
            return res.status(404).json({
                success: false,
                message: "Invalid invitation link."
            });
        }

        if (!alumni.is_valid) {
            return res.status(410).json({
                success: false,
                message: "This invitation link has expired."
            });
        }

        if (alumni.invitation_status === "IDEA_SUBMITTED") {
            return res.status(409).json({
                success: false,
                message: "Project idea has already been submitted."
            });
        }

        await db.execute(
            `UPDATE alumni
             SET invitation_status = 'LINK_OPENED'
             WHERE id = ? AND invitation_status != 'IDEA_SUBMITTED'`,
            [alumni.id]
        );

        return res.status(200).json({
            success: true,
            message: "Invitation verified successfully.",
            alumni: {
                id: alumni.id,
                name: alumni.name,
                email: alumni.email
            }
        });

    } catch (error) {
        console.error("Invitation verification error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to verify invitation."
        });
    }
};

// Get Category, SDG and Domain options for Alumni form
export const getAlumniProjectLookups = async (req, res) => {
    try {
        const lookups = await getLookupTags();

        return res.status(200).json({
            success: true,
            message: "Project form options fetched successfully.",
            data: lookups
        });
    } catch (error) {
        console.error("Alumni project lookups error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to fetch project form options."
        });
    }
};

// Submit project idea through a valid Alumni invitation
export const submitAlumniProjectIdea = async (req, res) => {
    try {
        const { token } = req.params;

        if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({
                success: false,
                message: "A valid invitation token is required."
            });
        }

        const alumni = await getAlumniByToken(token);

        if (!alumni) {
            return res.status(404).json({
                success: false,
                message: "Invalid invitation link."
            });
        }

        if (!alumni.is_valid) {
            return res.status(410).json({
                success: false,
                message: "This invitation link has expired."
            });
        }

        if (alumni.invitation_status === "IDEA_SUBMITTED") {
            return res.status(409).json({
                success: false,
                message: "You have already submitted a project idea."
            });
        }

        const {
            title,
            description,
            category_id,
            sdg_id,
            domain_id,
            custom_domain,
            difficulty,
            tags,
            allow_multiple_teams
        } = req.body || {};

        if (
            !title ||
            !String(title).trim() ||
            !description ||
            !String(description).trim()
        ) {
            return res.status(400).json({
                success: false,
                message: "Project title and description are required."
            });
        }

        const hasValidDomain =
            (domain_id && domain_id !== "OTHER") ||
            (custom_domain && String(custom_domain).trim());
        if (!category_id || !sdg_id || !hasValidDomain) {
            return res.status(400).json({
                success: false,
                message: "Category, SDG and Domain are required."
            });
        }

        const project = await createProjectForAlumni({
            alumni_id: alumni.id,
            title,
            description,
            category_id,
            sdg_id,
            domain_id,
            custom_domain,
            difficulty,
            tags,
            allow_multiple_teams
        });

        await db.execute(
            `UPDATE alumni
             SET invitation_status = 'IDEA_SUBMITTED'
             WHERE id = ?
               AND invite_token = ?
               AND invite_expires_at > NOW()
               AND invitation_status != 'IDEA_SUBMITTED'`,
            [alumni.id, token]
        );

        return res.status(201).json({
            success: true,
            message: "Project idea submitted successfully. It is pending review.",
            data: project
        });

    } catch (error) {
        console.error("Alumni project submission error:", error.message);

        const isClientError =
            Boolean(error.statusCode) ||
            /required|Invalid|not found|not allowed|only|must be|cannot/i.test(
                error.message || ""
            );

        return res.status(error.statusCode || (isClientError ? 400 : 500)).json({
            success: false,
            message: error.statusCode || isClientError
                ? error.message
                : "Unable to submit project idea."
        });
    }
};