import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
    AlertTriangle,
    ArrowRight,
    Building2,
    Calendar,
    Check,
    CheckCircle2,
    CircleDot,
    Clock,
    Compass,
    Mail,
    MapPin,
    Phone,
    UserRound,
    Users,
    X,
} from "lucide-react";
import AllocationStatusBadge from "../../components/allocations/AllocationStatusBadge";
import CircularProgress from "../../components/allocations/CircularProgress";
import { getMyProject } from "../../services/allocationService";
import { getMyTeamState } from "../../services/studentTeamService";
import { isSmallMilestone } from "../../utils/formatLabel";

function StudentDashboard() {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [allocation, setAllocation] = useState(null);
    const [teamState, setTeamState] = useState(null);

    const [showFacultyModal, setShowFacultyModal] = useState(false);

    useEffect(() => {
        let cancelled = false;

        const initDashboard = async () => {
            try {
                const [projectRes, teamRes] = await Promise.all([
                    getMyProject(),
                    getMyTeamState(),
                ]);
                if (cancelled) return;
                setAllocation(projectRes.allocation || null);
                setTeamState(teamRes || null);
                setError("");
            } catch (err) {
                if (!cancelled) {
                    setError(
                        err.response?.data?.message ||
                            "Unable to load your student dashboard."
                    );
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        initDashboard();
        return () => {
            cancelled = true;
        };
    }, []);

    if (loading) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-500">
                Loading your active project and milestone timeline...
            </div>
        );
    }

    if (error) {
        return (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
                {error}
            </div>
        );
    }

    const team = teamState?.team || null;
    const teamRole = teamState?.role || null;
    const maxTeamSize = Number(teamState?.settings?.maxTeamSize || 4);
    const pendingReceivedInvites = (teamState?.receivedInvitations || []).filter(
        (inv) => inv.status === "PENDING"
    );
    const isTeamMemberNonLeader = Boolean(team && teamRole !== "LEADER");

    const milestones = allocation?.milestones || [];
    const nextMilestone =
        milestones.find((m) => m.status === "CURRENT") ||
        milestones.find((m) => m.status === "UPCOMING") ||
        milestones[milestones.length - 1];

    const facultyInitials = (allocation?.facultyName || "F")
        .split(" ")
        .filter((part) => !part.endsWith("."))
        .map((word) => word[0])
        .join("")
        .slice(0, 2)
        .toUpperCase();

    return (
        <div className="space-y-6">
            {/* Page Heading */}
            <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#0B1B5A]">
                    Student Dashboard
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                    Track your allocated project, upcoming milestone deliverables, and mentor contact details.
                </p>
            </div>

            {/* Compact Pending Invitation Alert */}
            {pendingReceivedInvites.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-[#EDF3FF]/80 px-5 py-3.5">
                    <div className="flex items-center gap-3">
                        <Users size={18} className="shrink-0 text-[#1E3A8A]" />
                        <p className="text-xs font-medium text-[#0B1B5A]">
                            You have{" "}
                            <strong>
                                {pendingReceivedInvites.length} pending team{" "}
                                {pendingReceivedInvites.length === 1
                                    ? "invitation"
                                    : "invitations"}
                            </strong>{" "}
                            waiting for your response.
                        </p>
                    </div>
                    <Link
                        to="/student/team"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#172f73]"
                    >
                        Review Invitations
                        <ArrowRight size={13} />
                    </Link>
                </div>
            )}

            {/* Active Project & 7-Stage Milestone Tracker (or Clean Guidance Card) */}
            {!allocation ? (
                <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                    <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-4">
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EDF3FF] text-[#23418F]">
                                <Compass size={24} />
                            </div>
                            <div>
                                <h2 className="text-lg font-bold text-[#0B1B5A]">
                                    No Active Project Allocated Yet
                                </h2>
                                <p className="mt-1 max-w-2xl text-sm text-slate-500">
                                    {isTeamMemberNonLeader
                                        ? `You are a member of "${team.teamName}". Only your Team Leader (${team.leaderName}) can browse and select a project. Once selected, it will automatically appear here for all team members.`
                                        : team
                                            ? `As Team Leader of "${team.teamName}" (${team.memberCount}/${maxTeamSize} members), selecting an approved project automatically assigns it to every accepted team member.`
                                            : "Form a team in Team Formation or browse the approved project marketplace to select your project and unlock your 7-stage milestone tracker."}
                                </p>
                            </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap gap-2.5">
                            {isTeamMemberNonLeader ? (
                                <Link
                                    to="/student/team"
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
                                >
                                    View Team Details
                                    <ArrowRight size={14} />
                                </Link>
                            ) : (
                                <Link
                                    to="/student/projects"
                                    className="inline-flex items-center gap-2 rounded-xl bg-[#0A4FD8] px-5 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:brightness-110"
                                >
                                    Browse Approved Projects
                                    <ArrowRight size={15} />
                                </Link>
                            )}
                        </div>
                    </div>
                </section>
            ) : (
                <div className="space-y-6">
                    {/* Hero Progress Card + Right Metadata Card */}
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1B5A] via-[#1C3C94] to-[#0A4FD8] p-6 text-white shadow-md lg:col-span-2">
                            <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
                                <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="rounded-md bg-white/15 px-2.5 py-1 text-xs font-bold tracking-wide text-white">
                                            {allocation.projectCode}
                                        </span>
                                        <AllocationStatusBadge
                                            value={allocation.status}
                                            className="!border-white/25 !bg-white/15 !text-white"
                                        />
                                        <AllocationStatusBadge
                                            value={allocation.allocationType}
                                            className="!border-white/25 !bg-white/15 !text-white"
                                        />
                                        {allocation.sdgCode && (
                                            <span className="rounded-full border border-emerald-300/40 bg-emerald-400/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-100">
                                                {allocation.sdgCode}
                                            </span>
                                        )}
                                    </div>

                                    <h2 className="mt-4 text-xl font-extrabold leading-snug sm:text-2xl">
                                        {allocation.projectTitle}
                                    </h2>

                                    <p className="mt-2 line-clamp-2 text-sm text-blue-100">
                                        {allocation.projectDescription}
                                    </p>

                                    <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                                        {allocation.domain && (
                                            <span className="rounded-lg bg-white/10 px-2.5 py-1 font-medium text-blue-50">
                                                Domain: {allocation.domain}
                                            </span>
                                        )}
                                        {allocation.difficulty && (
                                            <span className="rounded-lg bg-white/10 px-2.5 py-1 font-medium text-blue-50">
                                                {allocation.difficulty.charAt(0).toUpperCase() +
                                                    allocation.difficulty.slice(1).toLowerCase()}
                                            </span>
                                        )}
                                        {allocation.techStack?.map((tech) => (
                                            <span
                                                key={tech}
                                                className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 font-medium text-white"
                                            >
                                                {tech}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className="flex justify-center sm:justify-end">
                                    <CircularProgress percentage={allocation.progressPercent} />
                                </div>
                            </div>
                        </div>

                        {/* Right Metadata & Next Milestone Card */}
                        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                            <div className="space-y-4">
                                <div>
                                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                                        Assigned Faculty Mentor
                                    </p>
                                    <p className="mt-1 text-base font-bold text-slate-900">
                                        {allocation.facultyName || "No faculty assigned"}
                                    </p>
                                    <p className="text-xs text-slate-500">
                                        {allocation.facultyName
                                            ? allocation.facultyDesignation || "Faculty Supervisor"
                                            : "Awaiting department mentor assignment"}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-4 text-xs">
                                    <div>
                                        <p className="text-slate-400">Selection Date</p>
                                        <p className="mt-0.5 font-semibold text-slate-800">
                                            {allocation.assignedDate}
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-slate-400">Project Deadline</p>
                                        <p className="mt-0.5 font-semibold text-slate-800">
                                            {allocation.deadlineDate || "TBD"}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {nextMilestone && (
                                <div className="mt-5 rounded-xl border border-blue-100 bg-[#EDF3FF] p-4">
                                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#23418F]">
                                        <Calendar size={13} />
                                        <span>
                                            {allocation.status === "COMPLETED"
                                                ? "Final Milestone"
                                                : "Next Milestone"}
                                        </span>
                                    </div>
                                    <p className="mt-1 text-sm font-bold text-slate-900">
                                        {nextMilestone.stageOrder}. {nextMilestone.title}
                                    </p>
                                    <p className="mt-0.5 text-xs font-medium text-[#23418F]">
                                        {nextMilestone.completedAt
                                            ? `Completed ${nextMilestone.completedAt}`
                                            : nextMilestone.dueDate
                                                ? `Due ${nextMilestone.dueDate}`
                                                : "Schedule pending"}
                                    </p>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* 7-Stage Horizontal Project Timeline */}
                    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                                <h3 className="text-base font-bold text-slate-900">
                                    Project Lifecycle &amp; Milestone Tracker
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Sequential evaluation milestones from proposal approval through ESE evaluation.
                                </p>
                            </div>
                            <span className="text-xs font-semibold text-[#23418F]">
                                {milestones.filter((m) => m.status === "COMPLETED").length} of{" "}
                                {milestones.length} stages completed
                            </span>
                        </div>

                        <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-7 md:gap-2">
                            {milestones.map((m, idx) => {
                                const isCompleted = m.status === "COMPLETED";
                                const isCurrent = m.status === "CURRENT";
                                const isMinor = isSmallMilestone(m);
                                const prevCompleted =
                                    idx > 0 && milestones[idx - 1].status === "COMPLETED";

                                return (
                                    <div key={m.stageOrder} className="relative flex md:flex-col">
                                        {idx > 0 && (
                                            <div
                                                className={`hidden md:block absolute right-1/2 top-6 h-0.5 w-full -translate-y-1/2 ${
                                                    isCompleted || isCurrent || prevCompleted
                                                        ? "bg-[#0A4FD8]"
                                                        : "bg-slate-200"
                                                }`}
                                            />
                                        )}

                                        <div className="relative z-10 flex items-center gap-3 md:flex-col md:items-center md:text-center">
                                            <div className="flex h-12 w-12 shrink-0 items-center justify-center">
                                                <div
                                                    className={`flex items-center justify-center rounded-full transition ${
                                                        isMinor
                                                            ? `h-7 w-7 border-[1.5px] ${
                                                                  isCompleted
                                                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                                                      : isCurrent
                                                                        ? "border-[#0A4FD8] bg-[#EDF3FF] text-[#0A4FD8] ring-2 ring-blue-100"
                                                                        : "border-slate-300 bg-white text-slate-400"
                                                              }`
                                                            : `h-12 w-12 border-2 shadow-xs ${
                                                                  isCompleted
                                                                      ? "border-emerald-600 bg-emerald-600 text-white"
                                                                      : isCurrent
                                                                        ? "border-[#0A4FD8] bg-[#EDF3FF] text-[#0A4FD8] ring-4 ring-blue-100"
                                                                        : "border-slate-300 bg-white text-slate-500"
                                                              }`
                                                    }`}
                                                >
                                                    {isCompleted ? (
                                                        isMinor ? (
                                                            <Check size={13} strokeWidth={2.5} />
                                                        ) : (
                                                            <CheckCircle2 size={22} />
                                                        )
                                                    ) : isCurrent ? (
                                                        <CircleDot size={isMinor ? 14 : 22} />
                                                    ) : (
                                                        <Clock size={isMinor ? 12 : 20} />
                                                    )}
                                                </div>
                                            </div>

                                            <div className={isMinor ? "md:mt-1.5" : "md:mt-2"}>
                                                <p
                                                    className={`font-semibold uppercase tracking-wide ${
                                                        isMinor
                                                            ? "text-[10px] text-slate-400"
                                                            : "text-[11px] text-slate-500"
                                                    }`}
                                                >
                                                    Stage {m.stageOrder}
                                                </p>
                                                <p
                                                    className={`mt-0.5 leading-snug ${
                                                        isMinor
                                                            ? `text-xs font-medium ${
                                                                  isCompleted || isCurrent
                                                                      ? "text-slate-700"
                                                                      : "text-slate-400"
                                                              }`
                                                            : `text-[13.5px] font-bold ${
                                                                  isCompleted || isCurrent
                                                                      ? "text-slate-900"
                                                                      : "text-slate-600"
                                                              }`
                                                    }`}
                                                >
                                                    {m.title}
                                                </p>
                                                <p
                                                    className={`mt-1 ${
                                                        isMinor
                                                            ? "text-[11px] text-slate-400"
                                                            : "text-xs text-slate-500"
                                                    }`}
                                                >
                                                    {isCompleted && m.completedAt
                                                        ? `Completed ${m.completedAt}`
                                                        : m.dueDate
                                                            ? `Due ${m.dueDate}`
                                                            : "Upcoming"}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {/* Bottom Row: Faculty Information Card + Team / Allocation Details */}
                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        {/* Faculty Information Card */}
                        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                            {allocation.facultyName ? (
                                <div>
                                    <div className="flex items-center justify-between gap-3">
                                        <h3 className="text-base font-bold text-slate-900">
                                            Faculty Mentor Information
                                        </h3>
                                        <button
                                            type="button"
                                            onClick={() => setShowFacultyModal(true)}
                                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#23418F] transition hover:bg-[#EDF3FF]"
                                        >
                                            View Profile
                                        </button>
                                    </div>

                                    <div className="mt-5 flex items-start gap-4">
                                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#23418F] text-lg font-bold text-white">
                                            {facultyInitials || "F"}
                                        </div>

                                        <div className="min-w-0 space-y-1">
                                            <p className="text-base font-bold text-slate-900">
                                                {allocation.facultyName}
                                            </p>
                                            <p className="text-xs font-medium text-slate-500">
                                                {allocation.facultyDesignation || "Faculty Mentor"} ·{" "}
                                                {allocation.facultyDepartment || "MCA Department"}
                                            </p>
                                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-2 text-xs text-slate-600">
                                                <span className="inline-flex items-center gap-1.5">
                                                    <Mail size={14} className="text-slate-400" />
                                                    {allocation.facultyEmail}
                                                </span>
                                                {(allocation.facultyRoomNo ||
                                                    allocation.facultyExtensionNo) && (
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <MapPin
                                                            size={14}
                                                            className="text-slate-400"
                                                        />
                                                        {allocation.facultyRoomNo || "Office TBD"}
                                                        {allocation.facultyExtensionNo
                                                            ? ` · Ext. ${allocation.facultyExtensionNo}`
                                                            : ""}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div>
                                    <h3 className="text-base font-bold text-slate-900">
                                        Faculty Mentor Information
                                    </h3>
                                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                                        <p className="font-semibold">No faculty assigned</p>
                                        <p className="mt-1 text-xs text-amber-800">
                                            A faculty mentor has not been assigned to this project yet.
                                            The department coordinator will assign one shortly.
                                        </p>
                                    </div>
                                </div>
                            )}
                        </section>

                        <section className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-base font-bold text-slate-900">
                                        {allocation.targetType === "TEAM"
                                            ? "Team & Allocation Details"
                                            : "Allocation Details"}
                                    </h3>
                                    <span className="rounded-md bg-slate-100 px-2.5 py-1 font-mono text-xs font-semibold text-slate-700">
                                        {allocation.targetCode}
                                    </span>
                                </div>

                                <div className="mt-4 flex items-center gap-2 text-sm font-semibold text-slate-800">
                                    {allocation.targetType === "TEAM" ? (
                                        <Users size={16} className="text-[#23418F]" />
                                    ) : (
                                        <UserRound size={16} className="text-[#23418F]" />
                                    )}
                                    <span>{allocation.targetName}</span>
                                    <span className="text-xs font-normal text-slate-500">
                                        · Batch {allocation.batch}
                                    </span>
                                </div>

                                {allocation.members?.length > 0 && (
                                    <div className="mt-3 flex flex-wrap gap-2">
                                        {allocation.members.map((member) => (
                                            <span
                                                key={member.id}
                                                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-[#F7F9FE] px-3 py-1 text-xs font-medium text-slate-700"
                                            >
                                                {member.name}
                                                {member.isLeader && (
                                                    <span className="rounded bg-[#23418F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                                        Leader
                                                    </span>
                                                )}
                                            </span>
                                        ))}
                                    </div>
                                )}

                                {allocation.remarks && (
                                    <p className="mt-3 rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                                        <strong>Mentor Remarks:</strong> {allocation.remarks}
                                    </p>
                                )}
                            </div>

                            <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                                <span className="text-xs text-slate-500">
                                    Facing difficulty or mismatch?
                                </span>
                                <Link
                                    to="/student/concerns"
                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A4FD8] hover:underline"
                                >
                                    <AlertTriangle size={14} />
                                    Raise Concern
                                </Link>
                            </div>
                        </section>
                    </div>
                </div>
            )}

            {/* Faculty Profile Quick Modal */}
            {showFacultyModal && allocation && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
                        <div className="flex items-start justify-between">
                            <div className="flex items-center gap-3">
                                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#23418F] font-bold text-white">
                                    {facultyInitials || "F"}
                                </div>
                                <div>
                                    <h4 className="text-base font-bold text-slate-900">
                                        {allocation.facultyName}
                                    </h4>
                                    <p className="text-xs text-slate-500">
                                        {allocation.facultyDesignation || "Faculty Mentor"}
                                    </p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setShowFacultyModal(false)}
                                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="mt-5 space-y-3 rounded-xl border border-slate-200 bg-[#F7F9FE] p-4 text-sm text-slate-700">
                            <div className="flex items-center gap-2.5">
                                <Building2 size={16} className="text-[#23418F]" />
                                <span>{allocation.facultyDepartment || "MCA Department"}</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <Mail size={16} className="text-[#23418F]" />
                                <span>{allocation.facultyEmail}</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <MapPin size={16} className="text-[#23418F]" />
                                <span>{allocation.facultyRoomNo || "Room not updated"}</span>
                            </div>
                            <div className="flex items-center gap-2.5">
                                <Phone size={16} className="text-[#23418F]" />
                                <span>
                                    {allocation.facultyExtensionNo
                                        ? `Extension ${allocation.facultyExtensionNo}`
                                        : "Extension not updated"}
                                </span>
                            </div>
                        </div>

                        <div className="mt-5 flex justify-end">
                            <button
                                type="button"
                                onClick={() => setShowFacultyModal(false)}
                                className="rounded-xl bg-[#0A4FD8] px-4 py-2 text-xs font-semibold text-white"
                            >
                                Close
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default StudentDashboard;
