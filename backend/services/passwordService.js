
import crypto from "crypto";
import bcrypt from "bcryptjs";

import { db } from "../config/db.js";
import { invalidateUserAuthCache } from "../middleware/authMiddleware.js";
import { sendEmail } from "./emailService.js";

// Generate a secure random token
const generateToken=()=>{
    return crypto.randomBytes(32).toString("hex");
};

// Store only the SHA-256 hash in MySQL
const hashToken=(token)=>{
    return crypto.createHash("sha256").update(token).digest("hex");
};

// Request first-time activation or password reset
export const requestPasswordSetupOrReset=async(identifier) => {
    const normalizedIdentifier =identifier.trim();

    if(!normalizedIdentifier){
        throw new Error("Email or College ID is required.");
    }

    // Find user using email or College ID
    const column=normalizedIdentifier.includes("@")
        ? "email"
        : "college_id";

    const [users]=await db.execute(
        `SELECT id, name, email, password_hash, account_status
         FROM users
         WHERE ${column} = ?
         LIMIT 1`,
        [
            column === "email"
                ? normalizedIdentifier.toLowerCase()
                : normalizedIdentifier
        ]
    );

    // Do not reveal whether an account exists
    if (users.length === 0) {
        return;
    }

    const user = users[0];

    // Do not allow inactive accounts to activate or reset passwords
    if (user.account_status === "INACTIVE") {
        return;
    }

    const rawToken = generateToken();
    const tokenHash = hashToken(rawToken);

    const expiryMinutes = Number(
        process.env.PASSWORD_RESET_EXPIRES_MINUTES || 15
    );

    if (!Number.isInteger(expiryMinutes) || expiryMinutes <= 0) {
        throw new Error("Invalid token expiry configuration.");
    }

    const expiresAt = new Date(
        Date.now() + expiryMinutes * 60 * 1000
    );

    // Remove previous unused tokens for this user
    await db.execute(
        `DELETE FROM password_reset_tokens
         WHERE user_id = ? AND used_at IS NULL`,
        [user.id]
    );

    // Store the hashed token
    await db.execute(
        `INSERT INTO password_reset_tokens
         (user_id, token_hash, expires_at)
         VALUES (?, ?, ?)`,
        [user.id, tokenHash, expiresAt]
    );

    const clientUrl = process.env.CLIENT_URL.replace(/\/$/, "");

    const resetUrl =
        `${clientUrl}/reset-password?token=${rawToken}`;

    const isFirstActivation = !user.password_hash;

    try {
        await sendEmail({
            to: user.email,
            subject: isFirstActivation
                ? "Project Allocation System - Activate Your Account"
                : "Project Allocation System - Reset Your Password",

            html: `
                <h2>${isFirstActivation
                    ? "Activate Your Project Allocation System Account"
                    : "Reset Your Project Allocation System Password"}</h2>

                <p>Hello ${user.name},</p>

                <p>
                    ${isFirstActivation
                        ? "Your Project Allocation System account has been created. Set your password to activate it."
                        : "We received a request to reset your password."}
                </p>

                <p>
                    <a href="${resetUrl}">
                        ${isFirstActivation
                            ? "Activate Account"
                            : "Reset Password"}
                    </a>
                </p>

                <p>This link expires in ${expiryMinutes} minutes.</p>

                <p>If you did not request this, please ignore this email.</p>
            `
        });
    } catch (error) {
        // Remove the token if email delivery fails
        await db.execute(
            `DELETE FROM password_reset_tokens
             WHERE token_hash = ?`,
            [tokenHash]
        );

        throw error;
    }
};


// Set a new password using the email token
export const resetPassword = async (token, newPassword) => {

    if (!/^[a-f0-9]{64}$/i.test(token || "")) {
        throw new Error("Invalid or expired password link.");
    }

    if (
        typeof newPassword !== "string" ||
        newPassword.length < 8 ||
        Buffer.byteLength(newPassword, "utf8") > 72
    ) {
        throw new Error("Password must be at least 8 characters and no more than 72 bytes.");
    }

    const tokenHash = hashToken(token);

    const connection = await db.getConnection();

    try {
        await connection.beginTransaction();

        // Find a valid, unused, non-expired token
        const [tokens] = await connection.execute(
            `SELECT
                prt.id AS token_id,
                u.id AS user_id,
                u.account_status
             FROM password_reset_tokens prt
             INNER JOIN users u ON prt.user_id = u.id
             WHERE prt.token_hash = ?
               AND prt.used_at IS NULL
               AND prt.expires_at > NOW()
             FOR UPDATE`,
            [tokenHash]
        );

        if (tokens.length === 0) {
            throw new Error("Invalid or expired password link.");
        }

        const user = tokens[0];

        if (user.account_status === "INACTIVE") {
            throw new Error("This account is inactive.");
        }

        // Hash the new password using bcrypt
        const passwordHash = await bcrypt.hash(newPassword, 12);

        // Activate pending accounts or update existing passwords
        await connection.execute(
            `UPDATE users
             SET password_hash = ?,
                 account_status = 'ACTIVE'
             WHERE id = ?`,
            [passwordHash, user.user_id]
        );

        // Mark all outstanding tokens for this user as used
        await connection.execute(
            `UPDATE password_reset_tokens
             SET used_at = NOW()
             WHERE user_id = ?
               AND used_at IS NULL`,
            [user.user_id]
        );

        await connection.commit();
        invalidateUserAuthCache(user.user_id);

        return {
            message: "Password set successfully. Your account is active."
        };

    } catch (error) {
        await connection.rollback();
        throw error;

    } finally {
        connection.release();
    }
};
