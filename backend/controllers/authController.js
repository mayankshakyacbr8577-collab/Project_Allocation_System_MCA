import {
  requestPasswordSetupOrReset,
  resetPassword,
} from "../services/passwordService.js";
import bcrypt from "bcryptjs";
import {db} from "../config/db.js";
import { generateToken } from "../utils/generateToken.js";
import { primeUserAuthCache } from "../middleware/authMiddleware.js";

// Request account activation or password reset
export const forgotPassword=async (req, res) => {
  try {
    const {identifier}=req.body;

    if (typeof identifier!=="string"||!identifier.trim()) {
      return res.status(400).json({
        success:false,
        message:"Email or College ID is required.",
      });
    }

    await requestPasswordSetupOrReset(identifier);

    // Generic response prevents account enumeration
    return res.status(200).json({
      success: true,
      message:
        "If an eligible account exists, a password setup link will be sent to its registered email.",
    });
  } catch (error) {
    console.error("Forgot password error:",error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to process your request. Please try again later.",
    });
  }
};

// Set a new password using the emailed token
export const setPassword = async (req,res) => {
  try {
    const {token,newPassword }=req.body;

    if (typeof token !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        success: false,
        message: "Token and new password are required.",
      });
    }

    const result = await resetPassword(token, newPassword);

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    console.error("Set password error:", error.message);

    const isValidationError = [
      "Invalid or expired password link.",
      "This account is inactive.",
      "Password must be at least 8 characters and no more than 72 bytes.",
    ].includes(error.message);

    return res.status(isValidationError ? 400 : 500).json({
      success: false,
      message: isValidationError
        ? error.message
        : "Unable to set password. Please try again later.",
    });
  }
};


export const loginUser = async (req, res) => {
    try {
        const { identifier, password } = req.body;

        if (
            typeof identifier !== "string" ||
            !identifier.trim() ||
            typeof password !== "string" ||
            !password
        ) {
            return res.status(400).json({
                success: false,
                message: "Email/College ID and password are required."
            });
        }

        const normalizedIdentifier = identifier.trim();

        const column = normalizedIdentifier.includes("@")
            ? "email"
            : "college_id";

        const [users] = await db.execute(
            `SELECT id, name, email, college_id, avatar_url,
                    password_hash, role, account_status
             FROM users
             WHERE ${column} = ?
             LIMIT 1`,
            [
                column === "email"
                    ? normalizedIdentifier.toLowerCase()
                    : normalizedIdentifier
            ]
        );

        if (users.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials."
            });
        }

        const user = users[0];

        if (
            user.account_status === "PENDING_ACTIVATION" ||
            (user.account_status === "ACTIVE" && !user.password_hash)
        ) {
            return res.status(403).json({
                success: false,
                message: "Account password has not been set yet. Use your activation link, Forgot Password, or ask Admin to set a password."
            });
        }

        if (user.account_status !== "ACTIVE") {
            return res.status(403).json({
                success: false,
                message: user.account_status === "ON_LEAVE"
                    ? "Your account is currently marked as on leave."
                    : "Your account is not active."
            });
        }

        if (!user.password_hash) {
            return res.status(401).json({
                success: false,
                message: "Invalid credentials."
            });
        }

        const isPasswordValid = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!isPasswordValid) {
            return res.status(401).json({
                success:false,
                message:"Invalid credentials."
            });
        }

        const token = generateToken(user);
        primeUserAuthCache(user);

        // Store JWT in an HttpOnly cookie
        res.cookie("token", token, {
            httpOnly:true,
            secure:process.env.NODE_ENV === "production",
            sameSite:"lax",
            maxAge:24*60*60*1000,
            path:"/"
        });

        return res.status(200).json({
            success:true,
            message:"Login successful!",
            user:{
                id:user.id,
                name:user.name,
                email:user.email,
                collegeId:user.college_id,
                role:user.role,
                avatarUrl:user.avatar_url || null
            }
        });

    } catch (error) {
        console.error("Login error:",error.message);

        return res.status(500).json({
            success:false,
            message:"Something went wrong during login."
        });
    }
};

export const logoutUser=(req,res) => {
    res.clearCookie("token", {
        httpOnly:true,
        secure:process.env.NODE_ENV==="production",
        sameSite:"lax",
        path:"/"
    });

    return res.status(200).json({
        success:true,
        message:"Logout successful."
    });
};
