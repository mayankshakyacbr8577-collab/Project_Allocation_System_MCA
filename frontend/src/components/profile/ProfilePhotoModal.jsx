import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2, Upload, X } from "lucide-react";
import { updateMyProfile, uploadMyAvatar } from "../../services/directoryService";
import { getInitials, resolveAvatarSrc } from "../../utils/avatar";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = new Set([
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/webp",
]);
const ALLOWED_AVATAR_EXTS = [".png", ".jpg", ".jpeg", ".webp"];

export function ProfileInfoRow({ label, children }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 py-3.5 text-[13px]">
            <span className="text-slate-500">{label}</span>
            <div className="text-right font-semibold text-slate-900">{children}</div>
        </div>
    );
}

export function ProfileAvatarPicker({
    profile,
    onOpenModal,
    variant = "subtle",
}) {
    const initials = getInitials(profile?.name, "U");
    const circleColor =
        variant === "primary"
            ? "bg-[#1E3A8A] text-white ring-2 ring-slate-100"
            : "bg-[#E8EEFC] text-[#1E3A8A]";

    return (
        <div className="relative flex flex-col items-center">
            <div
                className={`flex h-28 w-28 items-center justify-center overflow-hidden rounded-full text-2xl font-bold ${circleColor}`}
            >
                {profile?.avatarUrl ? (
                    <img
                        src={resolveAvatarSrc(profile.avatarUrl)}
                        alt={profile.name}
                        className="h-full w-full object-cover"
                    />
                ) : (
                    initials
                )}
            </div>
            <button
                type="button"
                onClick={onOpenModal}
                className="-mt-3 rounded-full bg-[#1E3A8A] px-3 py-0.5 text-[11px] font-semibold text-white ring-2 ring-white shadow-xs transition hover:bg-[#172f73]"
            >
                Change photo
            </button>
        </div>
    );
}

export function ProfilePhotoModal({
    open,
    profile,
    onClose,
    onCompleted,
}) {
    const [selectedPhotoFile, setSelectedPhotoFile] = useState(null);
    const [photoPreviewUrl, setPhotoPreviewUrl] = useState("");
    const [photoError, setPhotoError] = useState("");
    const [saving, setSaving] = useState(false);
    const photoInputRef = useRef(null);

    useEffect(() => {
        return () => {
            if (photoPreviewUrl && photoPreviewUrl.startsWith("blob:")) {
                URL.revokeObjectURL(photoPreviewUrl);
            }
        };
    }, [photoPreviewUrl]);

    if (!open || !profile) return null;

    const initials = getInitials(profile.name, "U");

    const resetAndClose = () => {
        if (photoPreviewUrl && photoPreviewUrl.startsWith("blob:")) {
            URL.revokeObjectURL(photoPreviewUrl);
        }
        setSelectedPhotoFile(null);
        setPhotoPreviewUrl("");
        setPhotoError("");
        if (photoInputRef.current) photoInputRef.current.value = "";
        onClose();
    };

    const handlePhotoFileChange = (file) => {
        setPhotoError("");
        if (!file) {
            setSelectedPhotoFile(null);
            setPhotoPreviewUrl("");
            return;
        }

        const lower = file.name.toLowerCase();
        const extValid = ALLOWED_AVATAR_EXTS.some((ext) => lower.endsWith(ext));
        const mimeValid =
            !file.type || ALLOWED_AVATAR_TYPES.has(file.type.toLowerCase());

        if (!extValid || !mimeValid) {
            setSelectedPhotoFile(null);
            setPhotoPreviewUrl("");
            setPhotoError("Only PNG, JPG, JPEG, or WEBP image files are allowed.");
            return;
        }

        if (file.size > MAX_AVATAR_BYTES) {
            setSelectedPhotoFile(null);
            setPhotoPreviewUrl("");
            setPhotoError("Image exceeds the maximum allowed size of 5 MB.");
            return;
        }

        if (photoPreviewUrl && photoPreviewUrl.startsWith("blob:")) {
            URL.revokeObjectURL(photoPreviewUrl);
        }
        setSelectedPhotoFile(file);
        setPhotoPreviewUrl(URL.createObjectURL(file));
    };

    const handleSavePhoto = async (e) => {
        e.preventDefault();
        if (!selectedPhotoFile) {
            setPhotoError("Please choose a photo from your gallery or folder.");
            return;
        }
        setSaving(true);
        setPhotoError("");
        try {
            await uploadMyAvatar(selectedPhotoFile);
            resetAndClose();
            await onCompleted?.("Profile photo updated successfully.");
        } catch (err) {
            setPhotoError(
                err.response?.data?.message || "Unable to upload profile photo."
            );
        } finally {
            setSaving(false);
        }
    };

    const handleRemovePhoto = async () => {
        setSaving(true);
        setPhotoError("");
        try {
            await updateMyProfile({
                name: profile.name,
                mobile: profile.mobile || "",
                alternateEmail: profile.alternateEmail || "",
                avatarUrl: null,
            });
            resetAndClose();
            await onCompleted?.("Profile photo removed.");
        } catch (err) {
            setPhotoError(
                err.response?.data?.message || "Unable to remove profile photo."
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
            <form
                onSubmit={handleSavePhoto}
                className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
            >
                <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                        <h3 className="text-base font-bold text-slate-900">
                            Change Profile Photo
                        </h3>
                        <p className="text-xs text-slate-500">
                            Choose an image from your gallery or computer folder.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={resetAndClose}
                        className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="mt-5 flex flex-col items-center gap-4">
                    {/* Live Circular Preview */}
                    <div className="flex h-32 w-32 items-center justify-center overflow-hidden rounded-full border-2 border-blue-100 bg-[#E8EEFC] text-3xl font-bold text-[#1E3A8A]">
                        {photoPreviewUrl ? (
                            <img
                                src={photoPreviewUrl}
                                alt="Selected preview"
                                className="h-full w-full object-cover"
                            />
                        ) : profile.avatarUrl ? (
                            <img
                                src={resolveAvatarSrc(profile.avatarUrl)}
                                alt={profile.name}
                                className="h-full w-full object-cover"
                            />
                        ) : (
                            initials
                        )}
                    </div>

                    {/* Gallery / Folder File Picker */}
                    <label className="flex w-full cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-5 text-center transition hover:border-[#1E3A8A] hover:bg-[#EDF3FF]/40">
                        <Upload size={20} className="text-[#1E3A8A]" />
                        <span className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                            <ImagePlus size={14} className="text-[#1E3A8A]" />
                            {selectedPhotoFile
                                ? selectedPhotoFile.name
                                : "Choose photo from gallery or folder"}
                        </span>
                        <span className="mt-1 text-[11px] text-slate-400">
                            {selectedPhotoFile
                                ? `${(selectedPhotoFile.size / 1024).toFixed(1)} KB selected`
                                : "PNG, JPG, JPEG, or WEBP · Max 5 MB"}
                        </span>
                        <input
                            ref={photoInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/*"
                            className="hidden"
                            onChange={(e) =>
                                handlePhotoFileChange(e.target.files?.[0] || null)
                            }
                        />
                    </label>

                    {photoError && (
                        <p className="w-full rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                            {photoError}
                        </p>
                    )}
                </div>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                    {profile.avatarUrl ? (
                        <button
                            type="button"
                            onClick={handleRemovePhoto}
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-60"
                        >
                            <Trash2 size={13} />
                            Remove Photo
                        </button>
                    ) : (
                        <span />
                    )}

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={resetAndClose}
                            disabled={saving}
                            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving || !selectedPhotoFile}
                            className="rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172f73] disabled:opacity-50"
                        >
                            {saving ? "Uploading..." : "Save Photo"}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
}
