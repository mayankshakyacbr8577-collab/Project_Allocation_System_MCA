import crypto from "crypto";
import fs from "fs";
import multer from "multer";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const AVATAR_UPLOAD_DIR = path.resolve(__dirname, "..", "uploads", "avatars");
export const CONCERN_UPLOAD_DIR = path.resolve(__dirname, "..", "uploads", "concerns");

const storage = multer.memoryStorage();

const allowedTypes = {
    ".xlsx": [
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ],
    ".csv": [
        "text/csv",
        "application/vnd.ms-excel",
        "application/csv",
        "text/plain"
    ]
};

const fileFilter = (_req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const allowedMimeTypes = allowedTypes[extension];

    if (!allowedMimeTypes || !allowedMimeTypes.includes(file.mimetype)) {
        return callback(
            new Error("Only valid .xlsx or .csv files are allowed.")
        );
    }

    return callback(null, true);
};

export const uploadExcel = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    }
});

const avatarAllowedTypes = {
    ".png": ["image/png"],
    ".jpg": ["image/jpeg", "image/jpg", "image/pjpeg"],
    ".jpeg": ["image/jpeg", "image/jpg", "image/pjpeg"],
    ".webp": ["image/webp"]
};

const avatarStorage = multer.memoryStorage();

const avatarFileFilter = (_req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const allowedMimes = avatarAllowedTypes[extension];
    const mimeOk =
        (allowedMimes && allowedMimes.includes(file.mimetype)) ||
        (!extension && ["image/png", "image/jpeg", "image/webp"].includes(file.mimetype));

    if (!mimeOk) {
        return callback(
            new Error("Only PNG, JPG, JPEG, or WEBP image files are allowed.")
        );
    }

    return callback(null, true);
};

const avatarMulter = multer({
    storage: avatarStorage,
    fileFilter: avatarFileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    }
});

export const uploadAvatarSingle = (req, res, next) => {
    avatarMulter.single("avatar")(req, res, (err) => {
        if (err) {
            const message =
                err.code === "LIMIT_FILE_SIZE"
                    ? "Image exceeds the maximum allowed size of 5 MB."
                    : err.message || "Invalid image upload.";
            return res.status(400).json({
                success: false,
                message
            });
        }
        return next();
    });
};

const allowedConcernTypes = {
    ".pdf": ["application/pdf"],
    ".docx": [
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ],
    ".png": ["image/png"],
    ".jpg": ["image/jpeg", "image/pjpeg"],
    ".jpeg": ["image/jpeg", "image/pjpeg"],
    ".webp": ["image/webp"]
};

const concernStorage = multer.diskStorage({
    destination: (_req, _file, callback) => {
        fs.mkdirSync(CONCERN_UPLOAD_DIR, { recursive: true });
        callback(null, CONCERN_UPLOAD_DIR);
    },
    filename: (_req, file, callback) => {
        const ext = path.extname(file.originalname || "").toLowerCase();
        callback(null, `concern-${Date.now()}-${crypto.randomUUID()}${ext}`);
    }
});

const concernFileFilter = (_req, file, callback) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const allowedMimeTypes = allowedConcernTypes[extension];

    if (!allowedMimeTypes || !allowedMimeTypes.includes(file.mimetype)) {
        return callback(
            new Error("Only PDF, DOCX, PNG, JPG, JPEG, or WEBP attachments are allowed.")
        );
    }

    return callback(null, true);
};

export const uploadConcernAttachment = multer({
    storage: concernStorage,
    fileFilter: concernFileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024,
        files: 1
    }
});
