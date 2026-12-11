import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Save, X } from "lucide-react";
import {
    ProfileAvatarPicker,
    ProfileInfoRow,
    ProfilePhotoModal,
} from "../../components/profile/ProfilePhotoModal";
import { useAuth } from "../../context/AuthContext";
import { getMyProfile, updateMyProfile } from "../../services/directoryService";
import formatStatusLabel from "../../utils/formatLabel";

function ReadOnlyTag() {
    return (
        <span className="ml-2 rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            READ ONLY
        </span>
    );
}

export default function FacultyProfile() {
    const { updateUser } = useAuth();
    const [profile, setProfile] = useState(null);
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ name: "", mobile: "" });
    const [showPhotoModal, setShowPhotoModal] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const loadProfile = useCallback(async () => {
        try {
            const data = await getMyProfile();
            const p = data.profile;
            setProfile(p);
            setForm({ name: p.name || "", mobile: p.mobile || "" });
            updateUser({ name: p.name, avatarUrl: p.avatarUrl || null });
            setError("");
        } catch (err) {
            setError(err.response?.data?.message || "Unable to load your profile.");
        } finally {
            setLoading(false);
        }
    }, [updateUser]);

    useEffect(() => {
        let cancelled = false;

        const init = async () => {
            try {
                const data = await getMyProfile();
                if (cancelled) return;
                const p = data.profile;
                setProfile(p);
                setForm({ name: p.name || "", mobile: p.mobile || "" });
                updateUser({ name: p.name, avatarUrl: p.avatarUrl || null });
                setError("");
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message || "Unable to load your profile."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        init();
        return () => {
            cancelled = true;
        };
    }, [updateUser]);

    const handleProfileActionComplete = async (message) => {
        setNotice(message);
        await loadProfile();
    };

    const handleSaveContact = async (e) => {
        e.preventDefault();
        setSaving(true);
        setError("");
        setNotice("");
        try {
            await updateMyProfile({
                name: form.name,
                mobile: form.mobile,
                alternateEmail: profile?.alternateEmail || "",
            });
            setEditing(false);
            await handleProfileActionComplete(
                "Contact details updated successfully."
            );
        } catch (err) {
            setError(
                err.response?.data?.message || "Unable to update contact details."
            );
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Loading your profile...
            </div>
        );
    }

    if (!profile) {
        return (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
                {error || "Profile unavailable."}
            </div>
        );
    }

    const isActive = (profile.accountStatus || "ACTIVE") === "ACTIVE";

    return (
        <div className="space-y-5">
            {notice && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                    <div className="flex items-center gap-2">
                        <CheckCircle2 size={16} className="shrink-0" />
                        <span>{notice}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setNotice("")}
                        className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {error && (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                    <div className="flex items-center gap-2">
                        <AlertTriangle size={16} className="shrink-0" />
                        <span>{error}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setError("")}
                        className="rounded p-0.5 text-red-500 hover:bg-red-100"
                    >
                        <X size={15} />
                    </button>
                </div>
            )}

            {/* Hero Profile Card */}
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center gap-5">
                    <ProfileAvatarPicker
                        profile={profile}
                        variant="primary"
                        onOpenModal={() => setShowPhotoModal(true)}
                    />

                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                            MCA FACULTY PROFILE
                        </p>
                        <h1 className="mt-0.5 text-2xl font-bold text-slate-900">
                            {profile.name}
                        </h1>
                        <p className="mt-0.5 text-xs text-slate-500">
                            {[
                                profile.collegeId,
                                profile.designation,
                                profile.department || "MCA Department",
                            ]
                                .filter(Boolean)
                                .join(" · ")}
                        </p>

                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                            <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                    isActive
                                        ? "bg-emerald-50 text-emerald-700"
                                        : "bg-amber-50 text-amber-700"
                                }`}
                            >
                                <span
                                    className={`h-1.5 w-1.5 rounded-full ${
                                        isActive ? "bg-emerald-600" : "bg-amber-500"
                                    }`}
                                />
                                {isActive
                                    ? "Active"
                                    : formatStatusLabel(profile.accountStatus)}
                            </span>
                        </div>
                    </div>
                </div>
            </section>

            {/* Contact & Office Details Card */}
            <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                    <div>
                        <h2 className="text-base font-semibold text-slate-900">
                            Contact &amp; Office Details
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                            Essential contact info and office assignment.
                        </p>
                    </div>

                    <button
                        type="button"
                        onClick={() => {
                            setEditing((prev) => {
                                if (!prev) {
                                    setForm({
                                        name: profile.name || "",
                                        mobile: profile.mobile || "",
                                    });
                                }
                                return !prev;
                            });
                            setError("");
                            setNotice("");
                        }}
                        className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                    >
                        {editing ? "Cancel" : "Edit details"}
                    </button>
                </div>

                <div className="px-6 py-2">
                    {editing ? (
                        <form onSubmit={handleSaveContact} className="space-y-4 py-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="fp-name"
                                        className="mb-1 block text-xs font-semibold text-slate-700"
                                    >
                                        Faculty Name *
                                    </label>
                                    <input
                                        id="fp-name"
                                        type="text"
                                        required
                                        value={form.name}
                                        onChange={(e) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                name: e.target.value,
                                            }))
                                        }
                                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                                    />
                                </div>

                                <div>
                                    <label
                                        htmlFor="fp-mobile"
                                        className="mb-1 block text-xs font-semibold text-slate-700"
                                    >
                                        Mobile Number
                                    </label>
                                    <input
                                        id="fp-mobile"
                                        type="text"
                                        value={form.mobile}
                                        onChange={(e) =>
                                            setForm((prev) => ({
                                                ...prev,
                                                mobile: e.target.value,
                                            }))
                                        }
                                        placeholder="+91 98765 43210"
                                        className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                                    />
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setEditing(false)}
                                    className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={saving}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-xs font-semibold text-white hover:bg-[#172f73] disabled:opacity-60"
                                >
                                    <Save size={14} />
                                    {saving ? "Saving..." : "Save changes"}
                                </button>
                            </div>
                        </form>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            <ProfileInfoRow
                                label={
                                    <span className="inline-flex items-center">
                                        College Email
                                        <ReadOnlyTag />
                                    </span>
                                }
                            >
                                {profile.email}
                            </ProfileInfoRow>

                            <ProfileInfoRow label="Mobile Number">
                                <span
                                    className={
                                        profile.mobile
                                            ? "font-semibold text-slate-900"
                                            : "font-medium text-slate-400"
                                    }
                                >
                                    {profile.mobile || "Not provided"}
                                </span>
                            </ProfileInfoRow>

                            <ProfileInfoRow
                                label={
                                    <span className="inline-flex items-center">
                                        Office
                                        <ReadOnlyTag />
                                    </span>
                                }
                            >
                                {profile.roomNo || "Not updated"}
                            </ProfileInfoRow>
                        </div>
                    )}
                </div>
            </section>

            <ProfilePhotoModal
                open={showPhotoModal}
                profile={profile}
                onClose={() => setShowPhotoModal(false)}
                onCompleted={handleProfileActionComplete}
            />
        </div>
    );
}
