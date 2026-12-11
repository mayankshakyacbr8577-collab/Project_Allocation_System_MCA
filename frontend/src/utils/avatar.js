import api from "../services/authService";

const BACKEND_ORIGIN = (api.defaults.baseURL || "http://localhost:5000/api").replace(
    /\/api\/?$/,
    ""
);

export const resolveAvatarSrc = (avatarUrl) => {
    if (!avatarUrl) return "";
    if (/^(https?:|blob:|data:)/i.test(avatarUrl)) return avatarUrl;
    return `${BACKEND_ORIGIN}${avatarUrl.startsWith("/") ? "" : "/"}${avatarUrl}`;
};

export const getInitials = (name, fallback = "U") => {
    const initials = (name || "")
        .split(" ")
        .filter(Boolean)
        .map((word) => word[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();
    return initials || fallback;
};
