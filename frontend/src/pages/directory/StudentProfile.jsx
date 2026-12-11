import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertTriangle,
    ArrowRight,
    CheckCircle2,
    CheckSquare,
    X,
} from "lucide-react";
import PersonalInfoCard from "../../components/profile/PersonalInfoSection";
import {
    ProfileAvatarPicker,
    ProfileInfoRow,
    ProfilePhotoModal,
} from "../../components/profile/ProfilePhotoModal";
import { useAuth } from "../../context/AuthContext";
import { getMyProfile } from "../../services/directoryService";
import formatStatusLabel from "../../utils/formatLabel";

const PROJECT_STATUS_META = {
    IN_PROGRESS: {
        label: "In Progress",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
    ASSIGNED: {
        label: "Assigned",
        dot: "bg-blue-600",
        pill: "bg-blue-50 text-blue-700",
    },
    PENDING_APPROVAL: {
        label: "Pending Approval",
        dot: "bg-amber-500",
        pill: "bg-amber-50 text-amber-700",
    },
    COMPLETED: {
        label: "Completed",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
};

const formatSyncDate = (value) => {
    if (!value) return "Not synchronized yet";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "Not synchronized yet";
    return `Last synchronized ${parsed.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "long",
        year: "numeric",
    })}`;
};

const formatCourseName = (course) => {
    if (!course || course.toUpperCase() === "MCA") {
        return "Master of Computer Applications";
    }
    return course;
};

const formatAllocationType = (value) => {
    if (!value) return "—";
    return formatStatusLabel(value, "—");
};

export default function StudentProfile() {
    const { updateUser } = useAuth();
    const [profile, setProfile] = useState(null);
    const [showPhotoModal, setShowPhotoModal] = useState(false);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const loadProfile = useCallback(async () => {
        try {
            const data = await getMyProfile();
            const p = data.profile;
            setProfile(p);
            updateUser({ name: p.name, avatarUrl: p.avatarUrl || null });
            setError("");
        } catch (e) {
            setError(e.response?.data?.message || "Unable to load your profile.");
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
                updateUser({ name: p.name, avatarUrl: p.avatarUrl || null });
                setError("");
            } catch (e) {
                if (!cancelled) {
                    setError(e.response?.data?.message || "Unable to load your profile.");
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
    const projectStatusInfo =
        PROJECT_STATUS_META[profile.project?.projectStatus] || null;

    const teamMemberNames =
        profile.teamMembers?.length > 0
            ? profile.teamMembers
                  .map((m) => (m.isLeader ? `${m.name} (Leader)` : m.name))
                  .join(", ")
            : "—";

    const assignedFacultyLabel =
        profile.assignedFacultyName ||
        (profile.teamId ? "No faculty assigned" : "Not assigned");

    return (
        <div className="space-y-5">
            {/* Top Context Subtitle */}
            <p className="text-sm text-slate-500">
                Information synchronized from your {profile.department || "MCA Department"} student record.
            </p>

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
            <section className="flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                <div className="flex flex-wrap items-center gap-5">
                    <ProfileAvatarPicker
                        profile={profile}
                        onOpenModal={() => setShowPhotoModal(true)}
                    />

                    <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                            MCA STUDENT PROFILE
                        </p>
                        <h1 className="mt-0.5 text-2xl font-bold text-slate-900">
                            {profile.name}
                        </h1>
                        <p className="mt-0.5 text-xs text-slate-500">
                            {profile.collegeId} · {formatCourseName(profile.course)}
                        </p>

                        <div className="mt-3 flex flex-wrap items-center gap-2">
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
                                {isActive ? "Active" : profile.accountStatus}
                            </span>

                            {profile.semester && (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                    {profile.semester}
                                </span>
                            )}

                            {profile.batch && (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600">
                                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                                    Batch {profile.batch}
                                </span>
                            )}
                        </div>
                    </div>
                </div>

                <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-[#F8FAFC] px-4 py-2.5">
                    <CheckSquare size={18} className="shrink-0 text-[#1E3A8A]" />
                    <div>
                        <p className="text-xs font-semibold text-slate-800">
                            Excel student record
                        </p>
                        <p className="text-[11px] text-slate-500">
                            {formatSyncDate(profile.excelSyncedAt)}
                        </p>
                    </div>
                </div>
            </section>

            {/* 2x2 Grid: Personal, Academic, Team, Project */}
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <PersonalInfoCard
                    profile={profile}
                    nameLabel="Student Name"
                    onSaved={handleProfileActionComplete}
                    onError={setError}
                />

                {/* Academic Information */}
                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Academic Information
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500">
                                Read-only details from the department record.
                            </p>
                        </div>

                        <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            READ ONLY
                        </span>
                    </div>

                    <div className="divide-y divide-slate-100 px-6 py-2">
                        <ProfileInfoRow label="College ID / Enrollment Number">
                            {profile.collegeId}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Department">
                            {profile.department || "MCA Department"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Course">
                            {formatCourseName(profile.course)}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Academic Batch">
                            {profile.batch || "—"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Current Semester">
                            {profile.semester || "—"}
                        </ProfileInfoRow>
                    </div>
                </section>

                {/* Team Information */}
                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                    <div className="border-b border-slate-100 px-6 py-4">
                        <h2 className="text-base font-semibold text-slate-900">
                            Team Information
                        </h2>
                        <p className="mt-0.5 text-xs text-slate-500">
                            Team status and assigned mentor.
                        </p>
                    </div>

                    <div className="divide-y divide-slate-100 px-6 py-2">
                        <ProfileInfoRow label="Team Name">
                            {profile.teamName || "Not assigned"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Team Leader Status">
                            {profile.teamId ? (
                                <span
                                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                        profile.isTeamLeader
                                            ? "bg-slate-100 text-slate-700"
                                            : "bg-slate-100 text-slate-600"
                                    }`}
                                >
                                    <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                                    {profile.isTeamLeader ? "Team Leader" : "Team Member"}
                                </span>
                            ) : (
                                "Not assigned"
                            )}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Team Members">
                            <span className="inline-block max-w-[300px] text-right">
                                {teamMemberNames}
                            </span>
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Assigned Faculty">
                            {assignedFacultyLabel}
                        </ProfileInfoRow>
                    </div>
                </section>

                {/* Project Information */}
                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
                        <div>
                            <h2 className="text-base font-semibold text-slate-900">
                                Project Information
                            </h2>
                            <p className="mt-0.5 text-xs text-slate-500">
                                Your active project allocation.
                            </p>
                        </div>

                        {!profile.project && (
                            <Link
                                to="/student/projects"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
                            >
                                Browse &amp; Select Project
                                <ArrowRight size={13} />
                            </Link>
                        )}
                    </div>

                    <div className="divide-y divide-slate-100 px-6 py-2">
                        <ProfileInfoRow label="Current Project Title">
                            {profile.project?.projectTitle || "No active project"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Project ID">
                            {profile.project?.projectId || "—"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Assigned Faculty">
                            {profile.project
                                ? profile.assignedFacultyName || "No faculty assigned"
                                : "—"}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Project Status">
                            {projectStatusInfo ? (
                                <span
                                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${projectStatusInfo.pill}`}
                                >
                                    <span
                                        className={`h-1.5 w-1.5 rounded-full ${projectStatusInfo.dot}`}
                                    />
                                    {projectStatusInfo.label}
                                </span>
                            ) : (
                                formatStatusLabel(profile.project?.projectStatus, "—")
                            )}
                        </ProfileInfoRow>
                        <ProfileInfoRow label="Project Allocation Type">
                            {formatAllocationType(profile.project?.allocationType)}
                        </ProfileInfoRow>
                    </div>
                </section>
            </div>

            <ProfilePhotoModal
                open={showPhotoModal}
                profile={profile}
                onClose={() => setShowPhotoModal(false)}
                onCompleted={handleProfileActionComplete}
            />
        </div>
    );
}
