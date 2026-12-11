
import bcrypt from "bcryptjs";
import { db } from "../config/db.js";


// Admin can create Admin, Faculty and Student accounts.
const ALLOWED_ROLES = ["ADMIN", "FACULTY", "STUDENT"];

/**
 * Validates and hashes a plain-text user password using bcrypt.
 */
export const hashUserPassword = async (password) => {
    if (
        typeof password !== "string" ||
        password.length < 8 ||
        Buffer.byteLength(password, "utf8") > 72
    ) {
        throw new Error("Password must be at least 8 characters and no more than 72 bytes.");
    }

    return bcrypt.hash(password, 12);
};

export const createUser = async ({
    name,
    email,
    collegeId,
    role,
    section = null,
    password = "",
    createdBy = null
}) => {
    if (!name || !email || !collegeId || !role) {
        throw new Error("Name, email, college ID and role are required.");
    }

    const normalizedName = String(name).trim();
    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedCollegeId = String(collegeId).trim();
    const normalizedRole = String(role).trim().toUpperCase();
    const normalizedSection = section ? String(section).trim() : null;

    if (!normalizedName || !normalizedEmail || !normalizedCollegeId) {
        throw new Error("Name, email and college ID cannot be empty.");
    }

    if (!ALLOWED_ROLES.includes(normalizedRole)) {
        throw new Error("Invalid role. Only ADMIN, FACULTY and STUDENT are allowed.");
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRegex.test(normalizedEmail)) {
        throw new Error("Please provide a valid email address.");
    }

    if (normalizedSection && normalizedSection.length > 50) {
        throw new Error("Section cannot exceed 50 characters.");
    }

    const hasInitialPassword = typeof password === "string" && password.length > 0;
    const passwordHash = hasInitialPassword ? await hashUserPassword(password) : null;
    const accountStatus = hasInitialPassword ? "ACTIVE" : "PENDING_ACTIVATION";

    try {
        const [result] = await db.execute(
            `INSERT INTO users
                (name, email, college_id, password_hash, role,
                 account_status, section, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                normalizedName,
                normalizedEmail,
                normalizedCollegeId,
                passwordHash,
                normalizedRole,
                accountStatus,
                normalizedRole === "STUDENT" ? normalizedSection : null,
                createdBy
            ]
        );

        return {
            id: result.insertId,
            name: normalizedName,
            email: normalizedEmail,
            collegeId: normalizedCollegeId,
            role: normalizedRole,
            section: normalizedRole === "STUDENT" ? normalizedSection : null,
            accountStatus,
            hasPassword: hasInitialPassword
        };

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            throw new Error("An account with this email or college ID already exists.");
        }

        throw error;
    }
};

