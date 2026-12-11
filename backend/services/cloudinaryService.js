import { v2 as cloudinary } from "cloudinary";

const configureCloudinary = () => {
    const cloudName = String(process.env.CLOUDINARY_CLOUD_NAME || "").trim();
    const apiKey = String(process.env.CLOUDINARY_API_KEY || "").trim();
    const apiSecret = String(process.env.CLOUDINARY_API_SECRET || "").trim();
    const cloudinaryUrl = String(process.env.CLOUDINARY_URL || "").trim();

    if (cloudinaryUrl) {
        cloudinary.config({ secure: true });
        return true;
    }

    if (cloudName && apiKey && apiSecret) {
        cloudinary.config({
            cloud_name: cloudName,
            api_key: apiKey,
            api_secret: apiSecret,
            secure: true
        });
        return true;
    }

    return false;
};

/**
 * Returns true when Cloudinary credentials are configured in the environment.
 */
export const isCloudinaryConfigured = () => configureCloudinary();

/**
 * Extracts the Cloudinary public_id from a hosted secure_url, or null if not a Cloudinary URL.
 */
export const extractCloudinaryPublicId = (assetUrl) => {
    if (!assetUrl || !/^https?:\/\/res\.cloudinary\.com\//i.test(assetUrl)) {
        return null;
    }

    try {
        const parsed = new URL(assetUrl);
        const match = parsed.pathname.match(/\/(?:image|video|raw)\/upload\/(.+)$/);
        if (!match) return null;

        const segments = match[1].split("/").filter(Boolean);
        const versionIdx = segments.findIndex((seg) => /^v\d+$/.test(seg));
        const idSegments = versionIdx >= 0 ? segments.slice(versionIdx + 1) : segments;
        if (idSegments.length === 0) return null;

        const lastIdx = idSegments.length - 1;
        idSegments[lastIdx] = idSegments[lastIdx].replace(/\.[^.]+$/, "");
        return idSegments.join("/") || null;
    } catch {
        return null;
    }
};

/**
 * Uploads an avatar image buffer directly to Cloudinary and returns its secure URL.
 */
export const uploadAvatarBuffer = ({ buffer, userId }) => {
    if (!configureCloudinary()) {
        const err = new Error(
            "Cloudinary is not configured yet. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET (or CLOUDINARY_URL) to backend/.env."
        );
        err.statusCode = 503;
        throw err;
    }

    const folder = String(process.env.CLOUDINARY_AVATAR_FOLDER || "projecthub/avatars").trim();
    const publicId = `avatar-${userId || "user"}-${Date.now()}`;

    return new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
            {
                folder,
                public_id: publicId,
                resource_type: "image",
                overwrite: false,
                transformation: [
                    { width: 512, height: 512, crop: "fill", gravity: "face" },
                    { quality: "auto", fetch_format: "auto" }
                ]
            },
            (error, result) => {
                if (error || !result?.secure_url) {
                    return reject(error || new Error("Cloudinary did not return an image URL."));
                }
                return resolve({
                    url: result.secure_url,
                    publicId: result.public_id
                });
            }
        );

        stream.end(buffer);
    });
};

/**
 * Deletes an old Cloudinary image asset when replaced or removed. Failure is non-fatal.
 */
export const deleteCloudinaryImageByUrl = async (assetUrl) => {
    const publicId = extractCloudinaryPublicId(assetUrl);
    if (!publicId || !configureCloudinary()) return;

    try {
        await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    } catch (error) {
        console.warn("Failed to remove old Cloudinary avatar:", error.message);
    }
};
