import { useState } from "react";
import { Save } from "lucide-react";
import { updateMyProfile } from "../../services/directoryService";
import { ProfileInfoRow } from "./ProfilePhotoModal";

export default function PersonalInfoCard({
    profile,
    nameLabel = "Name",
    onSaved,
    onError,
}) {
    const [editing, setEditing] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({
        name: profile.name || "",
        mobile: profile.mobile || "",
        alternateEmail: profile.alternateEmail || "",
    });

    const toggleEdit = () => {
        setEditing((prev) => {
            if (!prev) {
                setForm({
                    name: profile.name || "",
                    mobile: profile.mobile || "",
                    alternateEmail: profile.alternateEmail || "",
                });
            }
            return !prev;
        });
    };

    const handleSave = async (e) => {
        e.preventDefault();
        setSaving(true);
        onError?.("");
        try {
            await updateMyProfile(form);
            setEditing(false);
            await onSaved?.("Your personal information has been updated.");
        } catch (err) {
            onError?.(err.response?.data?.message || "Unable to update profile.");
        } finally {
            setSaving(false);
        }
    };

    return (
        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                <div>
                    <h2 className="text-base font-semibold text-slate-900">
                        Personal Information
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                        Contact details you can keep up to date.
                    </p>
                </div>

                <button
                    type="button"
                    onClick={toggleEdit}
                    className="text-xs font-semibold text-[#1E3A8A] hover:underline"
                >
                    {editing ? "Cancel" : "Edit details"}
                </button>
            </div>

            <div className="px-6 py-2">
                {editing ? (
                    <form onSubmit={handleSave} className="space-y-4 py-4">
                        <div>
                            <label
                                htmlFor="profile-name"
                                className="mb-1 block text-xs font-semibold text-slate-700"
                            >
                                {nameLabel} *
                            </label>
                            <input
                                id="profile-name"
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
                                htmlFor="profile-mobile"
                                className="mb-1 block text-xs font-semibold text-slate-700"
                            >
                                Mobile Number
                            </label>
                            <input
                                id="profile-mobile"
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

                        <div>
                            <label
                                htmlFor="profile-alt-email"
                                className="mb-1 block text-xs font-semibold text-slate-700"
                            >
                                Alternate Email
                            </label>
                            <input
                                id="profile-alt-email"
                                type="email"
                                value={form.alternateEmail}
                                onChange={(e) =>
                                    setForm((prev) => ({
                                        ...prev,
                                        alternateEmail: e.target.value,
                                    }))
                                }
                                placeholder="personal@gmail.com"
                                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                            />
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
                        <ProfileInfoRow label={nameLabel}>
                            {profile.name}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="College Email ID">
                            {profile.email}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Mobile Number">
                            {profile.mobile || "Not provided"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Alternate Email">
                            {profile.alternateEmail || "Not provided"}
                        </ProfileInfoRow>
                    </div>
                )}
            </div>
        </section>
    );
}
