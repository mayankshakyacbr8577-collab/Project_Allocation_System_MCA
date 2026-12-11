import { useEffect, useState } from "react";
import {
    CheckCircle2,
    Megaphone,
    Plus,
    Save,
    Settings,
    Tags,
} from "lucide-react";
import {
    createAdminLookupTag,
    getAdminLookupTags,
    getSystemSettings,
    toggleAdminLookupTag,
    updateSystemSettings,
} from "../../services/adminAnalyticsService";
import { broadcastAnnouncement } from "../../services/notificationService";
import formatStatusLabel from "../../utils/formatLabel";

function SystemSettings() {
    const [loading, setLoading] = useState(true);
    const [savingSettings, setSavingSettings] = useState(false);
    const [sendingBroadcast, setSendingBroadcast] = useState(false);
    const [addingTag, setAddingTag] = useState(false);
    const [feedback, setFeedback] = useState({ type: "", text: "" });

    const [settingsForm, setSettingsForm] = useState({
        department_name: "MCA Department",
        academic_year: "2025-26",
        project_coordinator: "",
        selection_deadline: "",
        max_team_size: 4,
        team_invitation_expiry_hours: 72,
        allow_student_self_selection: true,
        require_faculty_approval: false,
    });

    const [broadcastForm, setBroadcastForm] = useState({
        targetRole: "ALL",
        batch: "",
        title: "",
        message: "",
    });

    const [tags, setTags] = useState([]);
    const [tagForm, setTagForm] = useState({
        tag_type: "DOMAIN",
        code: "",
        label: "",
    });

    useEffect(() => {
        const loadAll = async () => {
            try {
                setLoading(true);
                const [settingsRes, tagsRes] = await Promise.all([
                    getSystemSettings(),
                    getAdminLookupTags(),
                ]);

                if (settingsRes.settings) {
                    setSettingsForm({
                        department_name: settingsRes.settings.department_name || "",
                        academic_year: settingsRes.settings.academic_year || "",
                        project_coordinator:
                            settingsRes.settings.project_coordinator || "",
                        selection_deadline:
                            settingsRes.settings.selection_deadline || "",
                        max_team_size: settingsRes.settings.max_team_size || 4,
                        team_invitation_expiry_hours:
                            settingsRes.settings.team_invitation_expiry_hours || 72,
                        allow_student_self_selection: Boolean(
                            settingsRes.settings.allow_student_self_selection
                        ),
                        require_faculty_approval: Boolean(
                            settingsRes.settings.require_faculty_approval
                        ),
                    });
                }

                setTags(tagsRes.tags || []);
            } catch (err) {
                setFeedback({
                    type: "error",
                    text:
                        err.response?.data?.message ||
                        "Failed to load administration settings.",
                });
            } finally {
                setLoading(false);
            }
        };

        loadAll();
    }, []);

    const handleSaveSettings = async (e) => {
        e.preventDefault();
        try {
            setSavingSettings(true);
            setFeedback({ type: "", text: "" });
            const res = await updateSystemSettings({
                ...settingsForm,
                max_team_size: Number(settingsForm.max_team_size),
                team_invitation_expiry_hours: Number(
                    settingsForm.team_invitation_expiry_hours || 72
                ),
            });
            setFeedback({
                type: "success",
                text: res.message || "System settings saved successfully.",
            });
        } catch (err) {
            setFeedback({
                type: "error",
                text:
                    err.response?.data?.message ||
                    "Failed to save system settings.",
            });
        } finally {
            setSavingSettings(false);
        }
    };

    const handleSendBroadcast = async (e) => {
        e.preventDefault();
        if (!broadcastForm.title.trim() || !broadcastForm.message.trim()) {
            setFeedback({
                type: "error",
                text: "Broadcast title and message are required.",
            });
            return;
        }

        try {
            setSendingBroadcast(true);
            setFeedback({ type: "", text: "" });
            const res = await broadcastAnnouncement(broadcastForm);
            setFeedback({
                type: "success",
                text: res.message || "Announcement broadcasted.",
            });
            setBroadcastForm({
                targetRole: "ALL",
                batch: "",
                title: "",
                message: "",
            });
        } catch (err) {
            setFeedback({
                type: "error",
                text:
                    err.response?.data?.message ||
                    "Failed to send broadcast notification.",
            });
        } finally {
            setSendingBroadcast(false);
        }
    };

    const handleAddTag = async (e) => {
        e.preventDefault();
        if (!tagForm.code.trim() || !tagForm.label.trim()) {
            setFeedback({
                type: "error",
                text: "Tag code and label are required.",
            });
            return;
        }

        try {
            setAddingTag(true);
            setFeedback({ type: "", text: "" });
            const res = await createAdminLookupTag(tagForm);
            if (res.tag) {
                setTags((prev) => [...prev, res.tag]);
            }
            setTagForm({ tag_type: tagForm.tag_type, code: "", label: "" });
            setFeedback({
                type: "success",
                text: "Lookup tag added.",
            });
        } catch (err) {
            setFeedback({
                type: "error",
                text: err.response?.data?.message || "Failed to add lookup tag.",
            });
        } finally {
            setAddingTag(false);
        }
    };

    const handleToggleTag = async (tag) => {
        try {
            const res = await toggleAdminLookupTag(tag.id, !tag.is_active);
            if (res.tag) {
                setTags((prev) =>
                    prev.map((item) => (item.id === tag.id ? res.tag : item))
                );
            }
        } catch (err) {
            setFeedback({
                type: "error",
                text:
                    err.response?.data?.message || "Failed to update lookup tag.",
            });
        }
    };

    if (loading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Loading system configuration...
            </div>
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <h1 className="text-2xl font-bold text-slate-900">
                    System Administration & Settings
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                    Configure academic cycle rules, broadcast portal notifications, and manage project taxonomy tags
                </p>
            </div>

            {feedback.text && (
                <div
                    className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
                        feedback.type === "success"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-red-200 bg-red-50 text-red-700"
                    }`}
                >
                    <CheckCircle2 size={16} />
                    <span>{feedback.text}</span>
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                {/* Academic & Allocation Settings */}
                <form
                    onSubmit={handleSaveSettings}
                    className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
                >
                    <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <Settings size={18} className="text-[#23418F]" />
                        <h2 className="text-base font-semibold text-slate-900">
                            Department & Allocation Rules
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Department Name
                            </label>
                            <input
                                type="text"
                                value={settingsForm.department_name}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        department_name: e.target.value,
                                    })
                                }
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Academic Year
                            </label>
                            <input
                                type="text"
                                value={settingsForm.academic_year}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        academic_year: e.target.value,
                                    })
                                }
                                placeholder="2025-26"
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Project Coordinator
                            </label>
                            <input
                                type="text"
                                value={settingsForm.project_coordinator}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        project_coordinator: e.target.value,
                                    })
                                }
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Selection Deadline
                            </label>
                            <input
                                type="date"
                                value={settingsForm.selection_deadline}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        selection_deadline: e.target.value,
                                    })
                                }
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Max Team Size
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={10}
                                value={settingsForm.max_team_size}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        max_team_size: e.target.value,
                                    })
                                }
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                                required
                            />
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Team Invitation Expiry (Hours)
                            </label>
                            <input
                                type="number"
                                min={1}
                                max={720}
                                value={settingsForm.team_invitation_expiry_hours}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        team_invitation_expiry_hours: e.target.value,
                                    })
                                }
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                                required
                            />
                        </div>
                    </div>

                    <div className="space-y-2.5 pt-2">
                        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                            <div>
                                <p className="text-sm font-medium text-slate-900">
                                    Allow Student Self-Selection
                                </p>
                                <p className="text-xs text-slate-500">
                                    Students can select approved ideas directly from the marketplace
                                </p>
                            </div>
                            <input
                                type="checkbox"
                                checked={settingsForm.allow_student_self_selection}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        allow_student_self_selection:
                                            e.target.checked,
                                    })
                                }
                                className="h-4 w-4 accent-[#23418F]"
                            />
                        </label>

                        <label className="flex cursor-pointer items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
                            <div>
                                <p className="text-sm font-medium text-slate-900">
                                    Require Faculty Approval
                                </p>
                                <p className="text-xs text-slate-500">
                                    Student selections remain pending approval until faculty confirms
                                </p>
                            </div>
                            <input
                                type="checkbox"
                                checked={settingsForm.require_faculty_approval}
                                onChange={(e) =>
                                    setSettingsForm({
                                        ...settingsForm,
                                        require_faculty_approval:
                                            e.target.checked,
                                    })
                                }
                                className="h-4 w-4 accent-[#23418F]"
                            />
                        </label>
                    </div>

                    <button
                        type="submit"
                        disabled={savingSettings}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#23418F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1b3473] disabled:opacity-60"
                    >
                        <Save size={16} />
                        {savingSettings ? "Saving..." : "Save Configuration"}
                    </button>
                </form>

                {/* Broadcast Notification */}
                <form
                    onSubmit={handleSendBroadcast}
                    className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6"
                >
                    <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
                        <Megaphone size={18} className="text-[#23418F]" />
                        <h2 className="text-base font-semibold text-slate-900">
                            Broadcast Portal Notification
                        </h2>
                    </div>

                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Target Audience
                            </label>
                            <select
                                value={broadcastForm.targetRole}
                                onChange={(e) =>
                                    setBroadcastForm({
                                        ...broadcastForm,
                                        targetRole: e.target.value,
                                    })
                                }
                                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                            >
                                <option value="ALL">All Active Users</option>
                                <option value="STUDENT">Students Only</option>
                                <option value="FACULTY">Faculty Only</option>
                                <option value="ADMIN">Admins Only</option>
                            </select>
                        </div>

                        <div>
                            <label className="mb-1 block text-xs font-semibold text-slate-700">
                                Batch Filter (Optional)
                            </label>
                            <input
                                type="text"
                                value={broadcastForm.batch}
                                onChange={(e) =>
                                    setBroadcastForm({
                                        ...broadcastForm,
                                        batch: e.target.value,
                                    })
                                }
                                placeholder="e.g. 2024-26"
                                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                            Notification Title
                        </label>
                        <input
                            type="text"
                            value={broadcastForm.title}
                            onChange={(e) =>
                                setBroadcastForm({
                                    ...broadcastForm,
                                    title: e.target.value,
                                })
                            }
                            placeholder="e.g. Mid-Term Review Schedule"
                            maxLength={160}
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                            required
                        />
                    </div>

                    <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                            Message
                        </label>
                        <textarea
                            rows={4}
                            value={broadcastForm.message}
                            onChange={(e) =>
                                setBroadcastForm({
                                    ...broadcastForm,
                                    message: e.target.value,
                                })
                            }
                            placeholder="Enter the announcement details..."
                            maxLength={500}
                            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-[#23418F]"
                            required
                        />
                    </div>

                    <button
                        type="submit"
                        disabled={sendingBroadcast}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#23418F] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#1b3473] disabled:opacity-60"
                    >
                        <Megaphone size={16} />
                        {sendingBroadcast ? "Sending..." : "Send Broadcast"}
                    </button>
                </form>
            </div>

            {/* Lookup Tags Management */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-2">
                        <Tags size={18} className="text-[#23418F]" />
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Project Taxonomy Tags
                            </h2>
                            <p className="text-xs text-slate-500">
                                Manage Domains, Categories, and UN SDG tags used in Project Ideas
                            </p>
                        </div>
                    </div>

                    <form
                        onSubmit={handleAddTag}
                        className="flex flex-wrap items-center gap-2"
                    >
                        <select
                            value={tagForm.tag_type}
                            onChange={(e) =>
                                setTagForm({ ...tagForm, tag_type: e.target.value })
                            }
                            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none"
                        >
                            <option value="DOMAIN">Domain</option>
                            <option value="CATEGORY">Category</option>
                            <option value="SDG">SDG</option>
                        </select>
                        <input
                            type="text"
                            placeholder="Code (e.g. GenAI)"
                            value={tagForm.code}
                            onChange={(e) =>
                                setTagForm({ ...tagForm, code: e.target.value })
                            }
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#23418F]"
                        />
                        <input
                            type="text"
                            placeholder="Label (e.g. Generative AI)"
                            value={tagForm.label}
                            onChange={(e) =>
                                setTagForm({ ...tagForm, label: e.target.value })
                            }
                            className="rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-[#23418F]"
                        />
                        <button
                            type="submit"
                            disabled={addingTag}
                            className="inline-flex items-center gap-1 rounded-xl bg-[#23418F] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1b3473] disabled:opacity-60"
                        >
                            <Plus size={14} />
                            Add Tag
                        </button>
                    </form>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {tags.map((tag) => (
                        <div
                            key={tag.id}
                            className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3"
                        >
                            <div className="min-w-0">
                                <span className="inline-block rounded bg-[#EDF3FF] px-2 py-0.5 text-[10px] font-bold text-[#23418F]">
                                    {formatStatusLabel(tag.tag_type, tag.tag_type)}
                                </span>
                                <p className="mt-1 truncate text-sm font-semibold text-slate-900">
                                    {tag.label}
                                </p>
                                <p className="font-mono text-[11px] text-slate-400">
                                    {tag.code}
                                </p>
                            </div>

                            <button
                                type="button"
                                onClick={() => handleToggleTag(tag)}
                                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                                    tag.is_active
                                        ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                        : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                }`}
                            >
                                {tag.is_active ? "Active" : "Disabled"}
                            </button>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}

export default SystemSettings;

