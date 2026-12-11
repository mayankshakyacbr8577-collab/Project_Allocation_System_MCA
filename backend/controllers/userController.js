import ExcelJS from "exceljs";
import fs from "fs";
import path from "path";
import { Readable } from "node:stream";
import { db } from "../config/db.js";
import { invalidateUserAuthCache } from "../middleware/authMiddleware.js";
import { AVATAR_UPLOAD_DIR } from "../middleware/uploadMiddleware.js";
import {
    deleteCloudinaryImageByUrl,
    uploadAvatarBuffer
} from "../services/cloudinaryService.js";
import { createUser, hashUserPassword } from "../services/userService.js";
import { requestPasswordSetupOrReset } from "../services/passwordService.js";
import { createBulkNotifications, createNotification } from "../services/notificationService.js";

// Existing individual account creation - preserved.
export const createInternalUser = async (req, res) => {
    let createdUser = null;

    try {
        const { name, email, collegeId, role, password } = req.body;

        createdUser = await createUser({
            name,
            email,
            collegeId,
            role,
            password,
            createdBy: req.user.id
        });

        if (createdUser.role === "STUDENT") {
            const { batch, department, course, semester, assignedFacultyId } = req.body;
            await db.execute(
                `INSERT INTO student_profiles (user_id, batch, department, course, semester, assigned_faculty_id)
                 VALUES (?, ?, COALESCE(?, 'MCA Department'), COALESCE(?, 'MCA'), ?, ?)
                 ON DUPLICATE KEY UPDATE batch=COALESCE(VALUES(batch), batch), department=COALESCE(VALUES(department), department),
                 course=COALESCE(VALUES(course), course), semester=COALESCE(VALUES(semester), semester),
                 assigned_faculty_id=COALESCE(VALUES(assigned_faculty_id), assigned_faculty_id)`,
                [createdUser.id, batch || null, department || null, course || null, semester || null, assignedFacultyId || null]
            );
        } else if (createdUser.role === "FACULTY") {
            const { department, designation, roomNo, extensionNo, maxSupervisionLimit } = req.body;
            await db.execute(
                `INSERT INTO faculty_profiles (user_id, department, designation, room_no, extension_no, max_supervision_limit)
                 VALUES (?, COALESCE(?, 'MCA Department'), ?, ?, ?, COALESCE(?, 10))
                 ON DUPLICATE KEY UPDATE department=COALESCE(VALUES(department), department),
                 designation=COALESCE(VALUES(designation), designation), room_no=COALESCE(VALUES(room_no), room_no),
                 extension_no=COALESCE(VALUES(extension_no), extension_no),
                 max_supervision_limit=COALESCE(VALUES(max_supervision_limit), max_supervision_limit)`,
                [createdUser.id, department || null, designation || null, roomNo || null, extensionNo || null, maxSupervisionLimit || null]
            );
        }

        if (createdUser.hasPassword) {
            return res.status(201).json({
                success: true,
                emailDelivered: false,
                message: "Account created and activated with the assigned password.",
                user: createdUser
            });
        }

        let emailDelivered = true;
        try {
            await requestPasswordSetupOrReset(createdUser.email);
        } catch (emailError) {
            emailDelivered = false;
            console.warn(
                `Activation email skipped for ${createdUser.email}:`,
                emailError.message
            );
        }

        return res.status(201).json({
            success: true,
            emailDelivered,
            message: emailDelivered
                ? "Account created and activation email sent."
                : "Account created. Activation email could not be sent (SMTP not configured).",
            user: createdUser
        });

    } catch (error) {
        if (createdUser) {
            try {
                await db.execute(
                    "DELETE FROM users WHERE id = ? AND password_hash IS NULL",
                    [createdUser.id]
                );
            } catch (cleanupError) {
                console.error("Account cleanup failed:", cleanupError.message);
            }
        }

        console.error("User creation error:", error.message);

        return res.status(400).json({
            success: false,
            message: error.message || "Unable to create account."
        });
    }
};


// Convert Excel cell values into strings.
const getCellValue = (row, columnIndex) => {
    return String(row.getCell(columnIndex).text || "").trim();
};


// Common Excel import function for Students and Faculty.
const importUsersByRole = async (req, res, role) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                success: false,
                message: "Please upload an Excel file."
            });
        }

        const extension = String(req.file.originalname || "")
            .toLowerCase()
            .split(".")
            .pop();

        if (!["xlsx", "csv"].includes(extension)) {
            return res.status(400).json({
                success: false,
                message: "Only .xlsx and .csv files are supported."
            });
        }

        const workbook = new ExcelJS.Workbook();

        try {
            if (extension === "csv") {
                await workbook.csv.read(Readable.from([req.file.buffer]));
            } else {
                await workbook.xlsx.load(req.file.buffer);
            }
        } catch {
            return res.status(400).json({
                success: false,
                message: "Invalid file. Please upload a valid .xlsx or .csv file."
            });
        }

        const worksheet = workbook.worksheets[0];

        if (!worksheet) {
            return res.status(400).json({
                success: false,
                message: "The Excel file contains no worksheet."
            });
        }

        // Normalize headers: facultyId, Faculty ID and faculty_id are equivalent.
        const normalizeHeader = (value) =>
            String(value || "")
                .trim()
                .toLowerCase()
                .replace(/[^a-z0-9]/g, "");

        const headers = {};

        worksheet.getRow(1).eachCell((cell, columnNumber) => {
            const header = normalizeHeader(cell.text);
            if (header) headers[header] = columnNumber;
        });

        const idColumn = role === "STUDENT" ? "collegeid" : "facultyid";

        const requiredColumns = role === "STUDENT"
            ? ["name", "email", "collegeid", "section"]
            : ["name", "email", "facultyid"];

        const missingColumns = requiredColumns.filter(column => !headers[column]);

        if (missingColumns.length > 0) {
            return res.status(400).json({
                success: false,
                message: "Required Excel columns are missing.",
                missingColumns
            });
        }

        const getValue = (row, column) => {
            const columnIndex = headers[normalizeHeader(column)];
            return columnIndex ? getCellValue(row, columnIndex) : "";
        };

        const dataRows = [];

        for (let rowNumber = 2; rowNumber <= worksheet.rowCount; rowNumber++) {
            const row = worksheet.getRow(rowNumber);
            if (row.hasValues) dataRows.push(row);
        }

        if (dataRows.length === 0) {
            return res.status(400).json({
                success: false,
                message: "No student or faculty records found in the Excel file."
            });
        }

        if (dataRows.length > 500) {
            return res.status(400).json({
                success: false,
                message: "Maximum 500 records are allowed per import."
            });
        }

        const created = [];
        const failed = [];
        const emailFailed = [];
        const seenEmails = new Set();
        const seenCollegeIds = new Set();

        for (const row of dataRows) {
            const rowNumber = row.number;
            let createdUser = null;

            const name = getValue(row, "name");
            const email = getValue(row, "email").toLowerCase();
            const collegeId = getValue(row, idColumn);
            const section = role === "STUDENT" ? getValue(row, "section") : null;

            // Faculty-specific fields.
            const mobile = role === "FACULTY" ? getValue(row, "mobile") : null;
            const department = role === "FACULTY" ? getValue(row, "department") : null;
            const designation = role === "FACULTY" ? getValue(row, "designation") : null;
            const roomNo = role === "FACULTY" ? getValue(row, "roomNo") : null;
            const extensionNo = role === "FACULTY" ? getValue(row, "extensionNo") : null;
            const maxSupervisionLimit = role === "FACULTY"
                ? getValue(row, "maxSupervisionLimit")
                : null;

            try {
                if (!name || !email || !collegeId) {
                    throw new Error(
                        role === "FACULTY"
                            ? "Name, email and faculty ID are required."
                            : "Name, email and college ID are required."
                    );
                }

                if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                    throw new Error("Invalid email address.");
                }

                if (role === "STUDENT" && !section) {
                    throw new Error("Student section is required.");
                }

                if (mobile && mobile.length > 20) {
                    throw new Error("Mobile number cannot exceed 20 characters.");
                }

                if (
                    role === "FACULTY" &&
                    maxSupervisionLimit !== "" &&
                    (!/^\d+$/.test(maxSupervisionLimit) ||
                        Number(maxSupervisionLimit) < 0)
                ) {
                    throw new Error(
                        "Maximum supervision limit must be a non-negative number."
                    );
                }

                if (seenEmails.has(email)) {
                    throw new Error("Duplicate email within this Excel file.");
                }

                if (seenCollegeIds.has(collegeId.toLowerCase())) {
                    throw new Error("Duplicate ID within this Excel file.");
                }

                const user = await createUser({
                    name,
                    email,
                    collegeId,
                    role,
                    section,
                    createdBy: req.user.id
                });

                createdUser = user;

                if (role === "STUDENT") {
                    await db.execute(
                        "INSERT IGNORE INTO student_profiles (user_id) VALUES (?)",
                        [user.id]
                    );
                } else {
                    await db.execute(
                        "UPDATE users SET mobile = ? WHERE id = ?",
                        [mobile || null, user.id]
                    );

                    await db.execute(
                        `INSERT INTO faculty_profiles
                            (user_id, department, designation, room_no, extension_no, max_supervision_limit)
                         VALUES (?, COALESCE(?, 'MCA Department'), ?, ?, ?, COALESCE(?, 10))
                         ON DUPLICATE KEY UPDATE
                            department = VALUES(department),
                            designation = VALUES(designation),
                            room_no = VALUES(room_no),
                            extension_no = VALUES(extension_no),
                            max_supervision_limit = VALUES(max_supervision_limit)`,
                        [
                            user.id,
                            department || null,
                            designation || null,
                            roomNo || null,
                            extensionNo || null,
                            maxSupervisionLimit !== "" ? Number(maxSupervisionLimit) : null
                        ]
                    );
                }

                seenEmails.add(email);
                seenCollegeIds.add(collegeId.toLowerCase());

                created.push({
                    row: rowNumber,
                    ...user
                });

                // Email failure does not delete the created account.
                try {
                    await requestPasswordSetupOrReset(user.email);
                } catch (emailError) {
                    console.error(
                        `Activation email failed for ${user.email}:`,
                        emailError.message
                    );

                    emailFailed.push({
                        row: rowNumber,
                        email: user.email,
                        message: "Account created, but activation email failed."
                    });
                }

            } catch (error) {
                if (createdUser) {
                    try {
                        await db.execute(
                            "DELETE FROM users WHERE id = ? AND password_hash IS NULL",
                            [createdUser.id]
                        );
                    } catch (cleanupError) {
                        console.error(
                            "Imported account cleanup failed:",
                            cleanupError.message
                        );
                    }
                }

                failed.push({
                    row: rowNumber,
                    name,
                    email,
                    collegeId,
                    message: error.message
                });
            }
        }

        return res.status(200).json({
            success: true,
            message: `${role} import completed.`,
            summary: {
                total: dataRows.length,
                created: created.length,
                failed: failed.length,
                emailFailed: emailFailed.length
            },
            created,
            failed,
            emailFailed
        });

    } catch (error) {
        console.error("Excel import error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to process Excel import."
        });
    }
};


// Student Excel import.
export const importStudents = async (req, res) => {
    return importUsersByRole(req, res, "STUDENT");
};


// Faculty Excel import.
export const importFaculty = async (req, res) => {
    return importUsersByRole(req, res, "FACULTY");
};


// Directory listing with profile and allocation summaries.
export const listDirectoryUsers = async (req, res) => {
    const role = String(req.params.role || "").toUpperCase();

    if (!["STUDENT", "FACULTY"].includes(role)) {
        return res.status(400).json({
            success: false,
            message: "Invalid directory type."
        });
    }

    try {
        const search = String(req.query.search || "").trim();
        const status = String(req.query.status || "").trim().toUpperCase();
        const batch = String(req.query.batch || "").trim();
        const department = String(req.query.department || "").trim();
        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
        const offset = (page - 1) * limit;

        const conditions = ["u.role = ?"];
        const params = [role];

        if (search) {
            conditions.push("(u.name LIKE ? OR u.email LIKE ? OR u.college_id LIKE ?)");
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }

        if (status && ["ACTIVE", "ON_LEAVE", "INACTIVE", "PENDING_ACTIVATION"].includes(status)) {
            conditions.push("u.account_status = ?");
            params.push(status);
        }

        if (role === "STUDENT" && batch) {
            conditions.push("sp.batch = ?");
            params.push(batch);
        }

        if (role === "FACULTY" && department) {
            conditions.push("fp.department = ?");
            params.push(department);
        }

        const where = conditions.join(" AND ");

        const [countRows] = await db.execute(
            `SELECT COUNT(*) AS total,
                    SUM(u.account_status = 'ACTIVE') AS active,
                    SUM(u.account_status = 'PENDING_ACTIVATION') AS pendingActivation
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
             WHERE ${where}`,
            params
        );

        const [rows] = await db.execute(
            `SELECT u.id, u.name, u.email, u.college_id AS collegeId, u.mobile,
                    u.alternate_email AS alternateEmail, u.avatar_url AS avatarUrl,
                    u.account_status AS status, u.section, u.created_at AS createdAt,
                    sp.batch, sp.department, sp.course, sp.semester,
                    sp.assigned_faculty_id AS assignedFacultyId,
                    COALESCE(sf.name, tf.name) AS assignedFacultyName,
                    fp.department AS facultyDepartment, fp.designation,
                    fp.room_no AS roomNo, fp.extension_no AS extensionNo,
                    (SELECT pi.title
                       FROM project_allocations pa
                       JOIN project_ideas pi ON pi.id = pa.project_id
                       LEFT JOIN team_members tm ON tm.team_id = pa.team_id
                      WHERE (pa.student_id = u.id OR tm.student_id = u.id)
                        AND pa.status IN ('ASSIGNED','PENDING_APPROVAL','IN_PROGRESS')
                      ORDER BY pa.created_at DESC LIMIT 1) AS selectedProject,
                    (SELECT pa.status
                       FROM project_allocations pa
                       LEFT JOIN team_members tm ON tm.team_id = pa.team_id
                      WHERE (pa.student_id = u.id OR tm.student_id = u.id)
                        AND pa.status IN ('ASSIGNED','PENDING_APPROVAL','IN_PROGRESS')
                      ORDER BY pa.created_at DESC LIMIT 1) AS allocationStatus,
                    (SELECT COUNT(*) FROM project_allocations pa
                      WHERE pa.faculty_id = u.id AND pa.status <> 'CHANGED') AS supervisedProjects,
                    (SELECT COUNT(DISTINCT guided.student_id)
                       FROM (
                           SELECT pa.faculty_id, pa.student_id
                           FROM project_allocations pa
                           WHERE pa.student_id IS NOT NULL AND pa.status <> 'CHANGED'
                           UNION
                           SELECT pa.faculty_id, tm.student_id
                           FROM project_allocations pa
                           JOIN team_members tm ON tm.team_id = pa.team_id
                           WHERE pa.status <> 'CHANGED'
                       ) guided
                      WHERE guided.faculty_id = u.id) AS guidedStudents
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
             LEFT JOIN users sf ON sf.id = sp.assigned_faculty_id
             LEFT JOIN (
                 SELECT student_id, MIN(team_id) AS team_id
                 FROM team_members
                 GROUP BY student_id
             ) student_team ON student_team.student_id = u.id
             LEFT JOIN teams t ON t.id = student_team.team_id
             LEFT JOIN users tf ON tf.id = t.assigned_faculty_id
             WHERE ${where}
             ORDER BY u.name ASC
             LIMIT ${limit} OFFSET ${offset}`,
            params
        );

        const total = Number(countRows[0]?.total || 0);
        let batches = [];
        if (role === "STUDENT") {
            const [batchRows] = await db.execute(
                `SELECT DISTINCT batch
                 FROM student_profiles
                 WHERE batch IS NOT NULL AND TRIM(batch) <> ''
                 ORDER BY batch DESC`
            );
            batches = batchRows.map((b) => b.batch).filter(Boolean);
        }

        return res.json({
            success: true,
            users: rows,
            batches,
            summary: {
                total: Number(countRows[0]?.total || 0),
                active: Number(countRows[0]?.active || 0),
                pendingActivation: Number(countRows[0]?.pendingActivation || 0)
            },
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.ceil(total / limit)
            }
        });

    } catch (error) {
        console.error("Directory listing error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to load directory."
        });
    }
};


export const updateDirectoryUser = async (req, res) => {
    const id = Number(req.params.id);
    const role = req.params.role.toUpperCase();

    const {
        name,
        email,
        collegeId,
        mobile,
        alternateEmail,
        status,
        password,
        batch,
        department,
        course,
        semester,
        assignedFacultyId,
        section,
        designation,
        roomNo,
        extensionNo,
        maxSupervisionLimit
    } = req.body;

    if (!Number.isInteger(id) || id <= 0 || !["STUDENT", "FACULTY"].includes(role)) {
        return res.status(400).json({
            success: false,
            message: "Invalid user."
        });
    }

    try {
        const [existing] = await db.execute(
            "SELECT id, password_hash AS passwordHash, account_status AS accountStatus FROM users WHERE id = ? AND role = ?",
            [id, role]
        );

        if (!existing.length) {
            return res.status(404).json({
                success: false,
                message: "User not found."
            });
        }

        if (status && !["ACTIVE", "ON_LEAVE", "INACTIVE", "PENDING_ACTIVATION"].includes(status)) {
            return res.status(400).json({
                success: false,
                message: "Invalid account status."
            });
        }

        const hasNewPassword = typeof password === "string" && password.length > 0;
        let nextPasswordHash = null;
        if (hasNewPassword) {
            try {
                nextPasswordHash = await hashUserPassword(password);
            } catch (pwError) {
                return res.status(400).json({
                    success: false,
                    message: pwError.message
                });
            }
        }

        const effectiveHasPassword = hasNewPassword || Boolean(existing[0].passwordHash);
        const targetStatus =
            hasNewPassword &&
            existing[0].accountStatus === "PENDING_ACTIVATION" &&
            (!status || status === "PENDING_ACTIVATION")
                ? "ACTIVE"
                : status || null;

        if (targetStatus === "ACTIVE" && !effectiveHasPassword) {
            return res.status(400).json({
                success: false,
                message: "Cannot mark account Active before a password is set. Enter an initial password or have the user set one via Forgot Password."
            });
        }

        if (assignedFacultyId !== undefined && assignedFacultyId !== null && assignedFacultyId !== "") {
            const [faculty] = await db.execute(
                "SELECT id FROM users WHERE id = ? AND role = 'FACULTY'",
                [Number(assignedFacultyId)]
            );

            if (!faculty.length) {
                return res.status(400).json({
                    success: false,
                    message: "Assigned faculty must be a valid faculty account."
                });
            }
        }

        await db.execute(
            `UPDATE users SET name = COALESCE(?, name), email = COALESCE(?, email),
             college_id = COALESCE(?, college_id), mobile = COALESCE(?, mobile),
             alternate_email = COALESCE(?, alternate_email),
             password_hash = COALESCE(?, password_hash),
             account_status = COALESCE(?, account_status),
             section = COALESCE(?, section) WHERE id = ?`,
            [
                name?.trim() || null,
                email?.trim().toLowerCase() || null,
                collegeId?.trim() || null,
                mobile ?? null,
                alternateEmail ?? null,
                nextPasswordHash,
                targetStatus,
                role === "STUDENT" ? (section ?? null) : null,
                id
            ]
        );

        if (role === "STUDENT") {
            await db.execute(
                `INSERT INTO student_profiles (user_id, batch, department, course, semester, assigned_faculty_id)
                 VALUES (?, ?, COALESCE(?, 'MCA Department'), COALESCE(?, 'MCA'), ?, ?)
                 ON DUPLICATE KEY UPDATE batch=VALUES(batch), department=VALUES(department),
                 course=VALUES(course), semester=VALUES(semester), assigned_faculty_id=VALUES(assigned_faculty_id)`,
                [id, batch ?? null, department ?? null, course ?? null, semester ?? null, assignedFacultyId || null]
            );
        } else {
            await db.execute(
                `INSERT INTO faculty_profiles (user_id, department, designation, room_no, extension_no, max_supervision_limit)
                 VALUES (?, COALESCE(?, 'MCA Department'), ?, ?, ?, COALESCE(?, 10))
                 ON DUPLICATE KEY UPDATE department=VALUES(department), designation=VALUES(designation),
                 room_no=VALUES(room_no), extension_no=VALUES(extension_no), max_supervision_limit=VALUES(max_supervision_limit)`,
                [id, department || null, designation || null, roomNo || null, extensionNo || null, maxSupervisionLimit || null]
            );
        }

        invalidateUserAuthCache(id);

        res.json({
            success: true,
            message: "Directory record updated."
        });

    } catch (error) {
        res.status(error.code === "ER_DUP_ENTRY" ? 409 : 500).json({
            success: false,
            message: error.code === "ER_DUP_ENTRY"
                ? "Email or College ID already exists."
                : "Unable to update record."
        });
    }
};


export const getMyProfile = async (req, res) => {
    try {
        if (req.user.role === "FACULTY") {
            const [[rows], [loadRows], [guidedRows]] = await Promise.all([
                db.execute(
                    `SELECT u.id, u.name, u.email, u.college_id AS collegeId, u.mobile,
                            u.alternate_email AS alternateEmail, u.avatar_url AS avatarUrl,
                            u.role, u.account_status AS accountStatus,
                            COALESCE(fp.department, 'MCA Department') AS department,
                            fp.designation,
                            fp.room_no AS roomNo,
                            fp.extension_no AS extensionNo,
                            COALESCE(fp.max_supervision_limit, 10) AS maxSupervisionLimit
                     FROM users u
                     LEFT JOIN faculty_profiles fp ON fp.user_id = u.id
                     WHERE u.id = ? LIMIT 1`,
                    [req.user.id]
                ),
                db.execute(
                    `SELECT
                        COUNT(CASE WHEN status IN ('PENDING_APPROVAL','ASSIGNED','IN_PROGRESS') THEN 1 END) AS activeSupervisions,
                        COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) AS completedSupervisions
                     FROM project_allocations
                     WHERE faculty_id = ?`,
                    [req.user.id]
                ),
                db.execute(
                    `SELECT COUNT(DISTINCT guided_student_id) AS guidedStudents
                     FROM (
                         SELECT pa.student_id AS guided_student_id
                         FROM project_allocations pa
                         WHERE pa.faculty_id = ?
                           AND pa.target_type = 'STUDENT'
                           AND pa.student_id IS NOT NULL
                           AND pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
                         UNION
                         SELECT tm.student_id AS guided_student_id
                         FROM project_allocations pa
                         INNER JOIN team_members tm ON tm.team_id = pa.team_id
                         WHERE pa.faculty_id = ?
                           AND pa.target_type = 'TEAM'
                           AND pa.status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED')
                     ) guided`,
                    [req.user.id, req.user.id]
                )
            ]);

            if (!rows.length) {
                return res.status(404).json({
                    success: false,
                    message: "Profile not found."
                });
            }

            const profile = {
                ...rows[0],
                maxSupervisionLimit: Number(rows[0].maxSupervisionLimit || 10),
                activeSupervisions: Number(loadRows[0]?.activeSupervisions || 0),
                completedSupervisions: Number(loadRows[0]?.completedSupervisions || 0),
                guidedStudents: Number(guidedRows[0]?.guidedStudents || 0)
            };

            return res.json({
                success: true,
                profile
            });
        }

        const [rows] = await db.execute(
            `SELECT u.id, u.name, u.email, u.college_id AS collegeId, u.mobile,
                    u.alternate_email AS alternateEmail, u.avatar_url AS avatarUrl,
                    u.role, u.account_status AS accountStatus,
                    sp.batch, sp.department, sp.course, sp.semester,
                    sp.excel_synced_at AS excelSyncedAt,
                    f.name AS assignedFacultyName,
                    fp.designation AS facultyDesignation, fp.room_no AS facultyRoom,
                    t.id AS teamId, t.team_code AS teamCode, t.team_name AS teamName,
                    t.leader_student_id AS leaderStudentId
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             LEFT JOIN team_members tm ON tm.student_id = u.id
             LEFT JOIN teams t ON t.id = tm.team_id
             LEFT JOIN users f ON f.id = COALESCE(sp.assigned_faculty_id, t.assigned_faculty_id)
             LEFT JOIN faculty_profiles fp ON fp.user_id = f.id
             WHERE u.id = ? LIMIT 1`,
            [req.user.id]
        );

        if (!rows.length) {
            return res.status(404).json({
                success: false,
                message: "Profile not found."
            });
        }

        const profile = rows[0];

        const membersPromise = profile.teamId
            ? db.execute(
                  `SELECT u.id, u.name, u.college_id AS collegeId,
                         (u.id = (SELECT leader_student_id FROM teams WHERE id = ?)) AS isLeader
                   FROM team_members tm JOIN users u ON u.id = tm.student_id
                   WHERE tm.team_id = ? ORDER BY u.name`,
                  [profile.teamId, profile.teamId]
              )
            : Promise.resolve([[]]);

        const allocationPromise = db.execute(
            `SELECT pa.allocation_code AS allocationCode, pa.status AS projectStatus,
                    pa.allocation_type AS allocationType, pi.title AS projectTitle,
                    pi.project_code AS projectId
             FROM project_allocations pa JOIN project_ideas pi ON pi.id = pa.project_id
             WHERE (pa.student_id = ? OR pa.team_id = ?)
               AND pa.status IN ('ASSIGNED','PENDING_APPROVAL','IN_PROGRESS','COMPLETED')
             ORDER BY pa.created_at DESC LIMIT 1`,
            [req.user.id, profile.teamId || -1]
        );

        const [[members], [allocation]] = await Promise.all([
            membersPromise,
            allocationPromise
        ]);

        profile.teamMembers = members;
        profile.isTeamLeader = profile.teamId
            ? Number(profile.leaderStudentId) === Number(req.user.id)
            : false;
        profile.project = allocation[0] || null;
        delete profile.leaderStudentId;

        res.json({
            success: true,
            profile
        });

    } catch (error) {
        console.error("Profile fetch error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to load profile."
        });
    }
};


/**
 * Best-effort cleanup of a previous avatar from Cloudinary or legacy local storage.
 */
const cleanupPreviousAvatar = async (previousUrl) => {
    if (!previousUrl) return;
    if (previousUrl.startsWith("/uploads/avatars/")) {
        const oldFilePath = path.join(AVATAR_UPLOAD_DIR, path.basename(previousUrl));
        if (fs.existsSync(oldFilePath)) {
            fs.unlink(oldFilePath, () => {});
        }
        return;
    }
    await deleteCloudinaryImageByUrl(previousUrl);
};

export const updateMyProfile = async (req, res) => {
    const { name, mobile, alternateEmail, avatarUrl } = req.body;

    if (!name || !String(name).trim()) {
        return res.status(400).json({
            success: false,
            message: "Name is required."
        });
    }

    const normalizedMobile = mobile == null ? null : String(mobile).trim();

    const normalizedAlternateEmail =
        alternateEmail == null || !String(alternateEmail).trim()
            ? null
            : String(alternateEmail).trim().toLowerCase();

    const normalizedAvatarUrl =
        avatarUrl === undefined
            ? undefined
            : avatarUrl == null || !String(avatarUrl).trim()
              ? null
              : String(avatarUrl).trim();

    if (String(name).trim().length > 150) {
        return res.status(400).json({
            success: false,
            message: "Name cannot exceed 150 characters."
        });
    }

    if (normalizedMobile && normalizedMobile.length > 20) {
        return res.status(400).json({
            success: false,
            message: "Mobile number cannot exceed 20 characters."
        });
    }

    if (
        normalizedAlternateEmail &&
        (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedAlternateEmail) ||
            normalizedAlternateEmail.length > 255)
    ) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid alternate email address."
        });
    }

    if (
        normalizedAvatarUrl &&
        (!/^https?:\/\/.+/i.test(normalizedAvatarUrl) || normalizedAvatarUrl.length > 500)
    ) {
        return res.status(400).json({
            success: false,
            message: "Please provide a valid http(s) image URL (max 500 characters)."
        });
    }

    try {
        let previousUrl = "";
        if (normalizedAvatarUrl !== undefined) {
            const [existing] = await db.execute(
                "SELECT avatar_url FROM users WHERE id = ? LIMIT 1",
                [req.user.id]
            );
            previousUrl = existing[0]?.avatar_url || "";

            await db.execute(
                "UPDATE users SET name = ?, mobile = ?, alternate_email = ?, avatar_url = ? WHERE id = ?",
                [
                    String(name).trim(),
                    normalizedMobile || null,
                    normalizedAlternateEmail,
                    normalizedAvatarUrl,
                    req.user.id
                ]
            );

            if (previousUrl && previousUrl !== normalizedAvatarUrl) {
                await cleanupPreviousAvatar(previousUrl);
            }
        } else {
            await db.execute(
                "UPDATE users SET name = ?, mobile = ?, alternate_email = ? WHERE id = ?",
                [String(name).trim(), normalizedMobile || null, normalizedAlternateEmail, req.user.id]
            );
        }

        invalidateUserAuthCache(req.user.id);

        res.json({
            success: true,
            message: "Profile updated successfully."
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to update profile."
        });
    }
};

export const uploadMyAvatar = async (req, res) => {
    if (!req.file?.buffer) {
        return res.status(400).json({
            success: false,
            message: "Please select an image file from your gallery or folder."
        });
    }

    try {
        const [existing] = await db.execute(
            "SELECT avatar_url FROM users WHERE id = ? LIMIT 1",
            [req.user.id]
        );
        const previousUrl = existing[0]?.avatar_url || "";

        const uploaded = await uploadAvatarBuffer({
            buffer: req.file.buffer,
            userId: req.user.id
        });
        const nextAvatarUrl = uploaded.url;

        await db.execute(
            "UPDATE users SET avatar_url = ? WHERE id = ?",
            [nextAvatarUrl, req.user.id]
        );

        await cleanupPreviousAvatar(previousUrl);
        invalidateUserAuthCache(req.user.id);

        return res.status(200).json({
            success: true,
            message: "Profile photo updated successfully.",
            avatarUrl: nextAvatarUrl
        });
    } catch (error) {
        console.error("Avatar upload error:", error.message);
        const status = Number(error.statusCode) || 500;
        return res.status(status).json({
            success: false,
            message:
                status < 500 || status === 503
                    ? error.message
                    : "Unable to save profile photo to Cloudinary."
        });
    }
};


export const listTeams = async (req, res) => {
    try {
        const [teams] = await db.execute(
            `SELECT t.id, t.team_code AS teamCode, t.team_name AS teamName, t.batch,
                    t.leader_student_id AS leaderStudentId, t.assigned_faculty_id AS assignedFacultyId,
                    l.name AS leaderName, f.name AS facultyName, COUNT(tm.student_id) AS memberCount
             FROM teams t JOIN users l ON l.id=t.leader_student_id
             LEFT JOIN users f ON f.id=t.assigned_faculty_id
             LEFT JOIN team_members tm ON tm.team_id=t.id
             GROUP BY t.id, t.team_code, t.team_name, t.batch,
                      t.leader_student_id, t.assigned_faculty_id,
                      l.name, f.name, t.created_at
             ORDER BY t.created_at DESC`
        );

        const membersByTeam = {};
        if (teams.length > 0) {
            const teamIds = teams.map((team) => Number(team.id));
            const placeholders = teamIds.map(() => "?").join(",");
            const [memberRows] = await db.execute(
                `SELECT tm.team_id AS teamId, u.id AS studentId, u.name, u.email,
                        u.college_id AS collegeId, sp.batch
                 FROM team_members tm
                 JOIN users u ON u.id = tm.student_id
                 LEFT JOIN student_profiles sp ON sp.user_id = u.id
                 WHERE tm.team_id IN (${placeholders})
                 ORDER BY u.name ASC`,
                teamIds
            );
            for (const member of memberRows) {
                if (!membersByTeam[member.teamId]) {
                    membersByTeam[member.teamId] = [];
                }
                membersByTeam[member.teamId].push({
                    studentId: member.studentId,
                    name: member.name,
                    email: member.email,
                    collegeId: member.collegeId,
                    batch: member.batch
                });
            }
        }

        const enrichedTeams = teams.map((team) => ({
            ...team,
            members: (membersByTeam[team.id] || []).sort((a, b) =>
                a.studentId === team.leaderStudentId ? -1 : b.studentId === team.leaderStudentId ? 1 : 0
            )
        }));

        res.json({
            success: true,
            teams: enrichedTeams
        });

    } catch (error) {
        console.error("List teams error:", error.message);
        res.status(500).json({
            success: false,
            message: "Unable to load teams."
        });
    }
};


export const createTeam = async (req, res) => {
    const {
        teamName,
        teamCode,
        batch,
        leaderStudentId,
        memberIds = [],
        assignedFacultyId = null
    } = req.body;

    if (!teamName?.trim() || !teamCode?.trim() || !batch?.trim() ||
        !leaderStudentId || !Array.isArray(memberIds)) {
        return res.status(400).json({
            success: false,
            message: "Team name, code, batch and leader are required."
        });
    }

    const ids = [...new Set([Number(leaderStudentId), ...memberIds.map(Number)])];

    if (ids.some((studentId) => !Number.isSafeInteger(studentId) || studentId <= 0)) {
        return res.status(400).json({
            success: false,
            message: "Team members must have valid student IDs."
        });
    }

    if (teamName.trim().length > 100 || teamCode.trim().length > 32 || batch.trim().length > 16) {
        return res.status(400).json({
            success: false,
            message: "Team name, code or batch exceeds the allowed length."
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [[settings]] = await connection.query(
            "SELECT max_team_size AS maxTeamSize FROM system_settings WHERE id=1"
        );

        if (settings && ids.length > Number(settings.maxTeamSize)) {
            throw new Error(`Teams may contain at most ${settings.maxTeamSize} students.`);
        }

        const [students] = await connection.query(
            `SELECT u.id, sp.batch FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id=u.id
             WHERE u.id IN (${ids.map(() => "?").join(",")})
             AND u.role='STUDENT' FOR UPDATE`,
            ids
        );

        if (students.length !== ids.length) {
            throw new Error("Every team member must be a valid student.");
        }

        if (students.some((student) => student.batch && student.batch !== batch.trim())) {
            throw new Error("All team members must belong to the selected batch.");
        }

        const [existingMemberships] = await connection.query(
            `SELECT student_id FROM team_members
             WHERE student_id IN (${ids.map(() => "?").join(",")})`,
            ids
        );

        if (existingMemberships.length) {
            throw new Error("A student is already assigned to another team.");
        }

        if (assignedFacultyId) {
            const [faculty] = await connection.execute(
                "SELECT id FROM users WHERE id=? AND role='FACULTY'",
                [Number(assignedFacultyId)]
            );

            if (!faculty.length) {
                throw new Error("Assigned supervisor must be a valid faculty account.");
            }
        }

        const [result] = await connection.execute(
            "INSERT INTO teams (team_code, team_name, batch, leader_student_id, assigned_faculty_id) VALUES (?, ?, ?, ?, ?)",
            [teamCode.trim(), teamName.trim(), batch.trim(), Number(leaderStudentId), assignedFacultyId || null]
        );

        for (const studentId of ids) {
            await connection.execute(
                "INSERT INTO team_members (team_id, student_id) VALUES (?, ?)",
                [result.insertId, studentId]
            );
        }

        await createBulkNotifications(
            ids,
            "Added to Project Team",
            `You were added to team "${teamName.trim()}" (${teamCode.trim()}).`,
            connection
        );

        await connection.commit();

        res.status(201).json({
            success: true,
            teamId: result.insertId,
            message: "Team created."
        });

    } catch (error) {
        if (connection) await connection.rollback();

        res.status(error.code === "ER_DUP_ENTRY" ? 409 : 400).json({
            success: false,
            message: error.message || "Unable to create team."
        });

    } finally {
        connection?.release();
    }
};


export const addTeamMembers = async (req, res) => {
    const teamId = Number(req.params.id);
    const rawIds = req.body.memberIds;

    if (!Number.isSafeInteger(teamId) || teamId <= 0 || !Array.isArray(rawIds)) {
        return res.status(400).json({
            success: false,
            message: "Invalid team or member list."
        });
    }

    const memberIds = [...new Set(rawIds.map(Number))];

    if (memberIds.some((studentId) => !Number.isSafeInteger(studentId) || studentId <= 0)) {
        return res.status(400).json({
            success: false,
            message: "Team members must have valid student IDs."
        });
    }

    if (!memberIds.length) {
        return res.status(400).json({
            success: false,
            message: "Select at least one student."
        });
    }

    let connection;

    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [team] = await connection.execute(
            "SELECT id, team_name, team_code, batch FROM teams WHERE id = ? FOR UPDATE",
            [teamId]
        );

        if (!team.length) throw new Error("Team not found.");

        const [[settings]] = await connection.query(
            "SELECT max_team_size AS maxTeamSize FROM system_settings WHERE id=1"
        );

        const [[current]] = await connection.query(
            "SELECT COUNT(*) AS memberCount FROM team_members WHERE team_id=?",
            [teamId]
        );

        if (settings && Number(current.memberCount) + memberIds.length > Number(settings.maxTeamSize)) {
            throw new Error(`Teams may contain at most ${settings.maxTeamSize} students.`);
        }

        const [students] = await connection.query(
            `SELECT u.id, sp.batch FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id=u.id
             WHERE u.id IN (${memberIds.map(() => "?").join(",")})
             AND u.role='STUDENT' FOR UPDATE`,
            memberIds
        );

        if (students.length !== memberIds.length) {
            throw new Error("All selected members must be students.");
        }

        if (students.some((student) => student.batch && student.batch !== team[0].batch)) {
            throw new Error("All team members must belong to the team's batch.");
        }

        const [alreadyAssigned] = await connection.query(
            `SELECT student_id FROM team_members
             WHERE student_id IN (${memberIds.map(() => "?").join(",")})`,
            memberIds
        );

        if (alreadyAssigned.length) {
            throw new Error("A student is already assigned to a team.");
        }

        for (const studentId of memberIds) {
            await connection.execute(
                "INSERT INTO team_members (team_id, student_id) VALUES (?, ?)",
                [teamId, studentId]
            );
        }

        await createBulkNotifications(
            memberIds,
            "Added to Project Team",
            `You were added to team "${team[0].team_name}" (${team[0].team_code}).`,
            connection
        );

        await connection.commit();

        res.json({
            success: true,
            message: "Team members added."
        });

    } catch (error) {
        if (connection) await connection.rollback();

        res.status(400).json({
            success: false,
            message: error.message || "Unable to add team members."
        });

    } finally {
        connection?.release();
    }
};


export const removeTeamMember = async (req, res) => {
    try {
        const teamId = Number(req.params.id);
        const studentId = Number(req.params.studentId);

        if (!Number.isSafeInteger(teamId) || teamId <= 0 ||
            !Number.isSafeInteger(studentId) || studentId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid team member."
            });
        }

        const [teams] = await db.execute(
            "SELECT leader_student_id, team_name, team_code FROM teams WHERE id = ?",
            [teamId]
        );

        if (!teams.length) {
            return res.status(404).json({
                success: false,
                message: "Team not found."
            });
        }

        if (Number(teams[0].leader_student_id) === studentId) {
            return res.status(400).json({
                success: false,
                message: "Transfer team leadership before removing the leader."
            });
        }

        const [result] = await db.execute(
            "DELETE FROM team_members WHERE team_id = ? AND student_id = ?",
            [teamId, studentId]
        );

        if (!result.affectedRows) {
            return res.status(404).json({
                success: false,
                message: "Team membership not found."
            });
        }

        try {
            await createNotification(
                studentId,
                "Team Membership Changed",
                `You were removed from team "${teams[0].team_name}" (${teams[0].team_code}).`
            );
        } catch (notifErr) {
            console.error("Team removal notification failed:", notifErr.message);
        }

        res.json({
            success: true,
            message: "Team member removed."
        });

    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Unable to remove team member."
        });
    }
};


export const updateTeamFaculty = async (req, res) => {
    const teamId = Number(req.params.id);
    const rawFacultyId = req.body?.assignedFacultyId;
    const assignedFacultyId =
        rawFacultyId === "" || rawFacultyId === null || rawFacultyId === undefined
            ? null
            : Number(rawFacultyId);

    if (!Number.isSafeInteger(teamId) || teamId <= 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid team."
        });
    }

    if (
        assignedFacultyId !== null &&
        (!Number.isSafeInteger(assignedFacultyId) || assignedFacultyId <= 0)
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid faculty mentor selection."
        });
    }

    let connection;
    try {
        connection = await db.getConnection();
        await connection.beginTransaction();

        const [teams] = await connection.execute(
            "SELECT id FROM teams WHERE id = ? FOR UPDATE",
            [teamId]
        );
        if (!teams.length) {
            await connection.rollback();
            return res.status(404).json({
                success: false,
                message: "Team not found."
            });
        }

        if (assignedFacultyId !== null) {
            const [facultyRows] = await connection.execute(
                "SELECT id FROM users WHERE id = ? AND role = 'FACULTY' AND account_status = 'ACTIVE'",
                [assignedFacultyId]
            );
            if (!facultyRows.length) {
                await connection.rollback();
                return res.status(400).json({
                    success: false,
                    message: "Assigned mentor must be an active faculty account."
                });
            }
        }

        await connection.execute(
            "UPDATE teams SET assigned_faculty_id = ? WHERE id = ?",
            [assignedFacultyId, teamId]
        );

        const [members] = await connection.execute(
            "SELECT student_id FROM team_members WHERE team_id = ?",
            [teamId]
        );
        if (members.length > 0) {
            const studentIds = members.map((m) => m.student_id);
            const placeholders = studentIds.map(() => "?").join(",");
            await connection.execute(
                `UPDATE student_profiles SET assigned_faculty_id = ? WHERE user_id IN (${placeholders})`,
                [assignedFacultyId, ...studentIds]
            );
        }

        await connection.execute(
            `UPDATE project_allocations
             SET faculty_id = ?
             WHERE target_type = 'TEAM'
               AND team_id = ?
               AND status IN ('PENDING_APPROVAL', 'ASSIGNED', 'IN_PROGRESS')`,
            [assignedFacultyId, teamId]
        );

        await connection.commit();
        return res.json({
            success: true,
            message: assignedFacultyId
                ? "Team faculty mentor updated."
                : "Team faculty mentor unassigned."
        });
    } catch (error) {
        if (connection) await connection.rollback();
        return res.status(500).json({
            success: false,
            message: "Unable to update team faculty mentor."
        });
    } finally {
        connection?.release();
    }
};


export const exportDirectory = async (req, res) => {
    const role = String(req.params.role || "").toUpperCase();

    if (!["STUDENT", "FACULTY"].includes(role)) {
        return res.status(400).json({
            success: false,
            message: "Invalid directory type."
        });
    }

    try {
        const [rows] = await db.execute(
            role === "STUDENT"
                ? `SELECT u.name, u.college_id AS collegeId, u.email, u.mobile,
                          sp.batch, sp.department, sp.course, sp.semester,
                          u.section, u.account_status AS status, f.name AS assignedFaculty
                   FROM users u
                   LEFT JOIN student_profiles sp ON sp.user_id=u.id
                   LEFT JOIN users f ON f.id=sp.assigned_faculty_id
                   WHERE u.role='STUDENT'
                   ORDER BY u.name`
                : `SELECT u.name, u.college_id AS facultyId, u.email, u.mobile,
                          fp.department, fp.designation,
                          fp.room_no AS roomNo,
                          fp.extension_no AS extensionNo,
                          fp.max_supervision_limit AS maxSupervisionLimit,
                          u.account_status AS status
                   FROM users u
                   LEFT JOIN faculty_profiles fp ON fp.user_id=u.id
                   WHERE u.role='FACULTY'
                   ORDER BY u.name`
        );

        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet(
            role === "STUDENT" ? "Students" : "Faculty"
        );

        sheet.columns = rows.length
            ? Object.keys(rows[0]).map(key => ({
                header: key,
                key,
                width: Math.min(30, Math.max(14, key.length + 4))
            }))
            : [{ header: "No records", key: "empty", width: 20 }];

        sheet.addRows(rows);
        sheet.getRow(1).font = { bold: true };

        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );

        res.setHeader(
            "Content-Disposition",
            `attachment; filename=${role.toLowerCase()}-directory.xlsx`
        );

        await workbook.xlsx.write(res);
        res.end();

    } catch (error) {
        console.error("Directory export error:", error.message);

        res.status(500).json({
            success: false,
            message: "Unable to export directory."
        });
    }
};