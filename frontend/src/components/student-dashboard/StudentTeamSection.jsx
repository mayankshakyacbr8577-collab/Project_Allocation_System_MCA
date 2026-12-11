import { useEffect, useState } from "react";
import {
    Check,
    Clock,
    Crown,
    Mail,
    Plus,
    Send,
    UserMinus,
    UserPlus,
    Users,
    X,
} from "lucide-react";
import ConfirmModal from "../project-ideas/ConfirmModal";
import {
    cancelSentInvitation,
    createStudentTeam,
    removeTeamMember,
    respondToTeamInvitation,
    searchStudentCandidates,
    sendTeamInvitation,
} from "../../services/studentTeamService";

const INVITE_STATUS_META = {
    PENDING: {
        label: "Pending",
        pill: "bg-amber-50 text-amber-700 border-amber-200",
    },
    ACCEPTED: {
        label: "Accepted",
        pill: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    REJECTED: {
        label: "Rejected",
        pill: "bg-red-50 text-red-700 border-red-200",
    },
    EXPIRED: {
        label: "Expired",
        pill: "bg-slate-100 text-slate-600 border-slate-200",
    },
    CANCELLED: {
        label: "Cancelled",
        pill: "bg-slate-100 text-slate-500 border-slate-200",
    },
};

const EXPIRY_OPTIONS = [
    { value: 24, label: "24 Hours" },
    { value: 48, label: "2 Days" },
    { value: 72, label: "3 Days" },
    { value: 120, label: "5 Days" },
    { value: 168, label: "7 Days" },
];

const formatDateShort = (value) => {
    if (!value) return "—";
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return "—";
    return parsed.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
    });
};

export default function StudentTeamSection({
    teamState,
    onStateChange,
    onToast,
}) {
    const team = teamState?.team || null;
    const role = teamState?.role || null;
    const sentInvitations = teamState?.sentInvitations || [];
    const receivedInvitations = teamState?.receivedInvitations || [];
    const defaultExpiry = Number(
        teamState?.settings?.defaultInvitationExpiryHours || 72
    );
    const maxTeamSize = Number(teamState?.settings?.maxTeamSize || 4);

    const [teamForm, setTeamForm] = useState({ teamName: "", teamCode: "" });
    const [creatingTeam, setCreatingTeam] = useState(false);

    const [inviteIdentifier, setInviteIdentifier] = useState("");
    const [customExpiryHours, setCustomExpiryHours] = useState(null);
    const inviteExpiryHours = customExpiryHours ?? defaultExpiry;
    const [inviting, setInviting] = useState(false);
    const [candidateResults, setCandidateResults] = useState([]);
    const [searchingCandidates, setSearchingCandidates] = useState(false);

    const [actionLoading, setActionLoading] = useState(false);
    const [inviteDecisionTarget, setInviteDecisionTarget] = useState(null);
    const [removeMemberTarget, setRemoveMemberTarget] = useState(null);
    const [cancelInviteTarget, setCancelInviteTarget] = useState(null);

    const cleanInviteQuery = inviteIdentifier.trim();
    const candidates =
        cleanInviteQuery.length >= 2 && role === "LEADER" ? candidateResults : [];

    useEffect(() => {
        if (cleanInviteQuery.length < 2 || role !== "LEADER") {
            return undefined;
        }

        let cancelled = false;
        const timer = setTimeout(async () => {
            try {
                setSearchingCandidates(true);
                const res = await searchStudentCandidates(cleanInviteQuery);
                if (!cancelled) {
                    setCandidateResults(res.students || []);
                }
            } catch {
                if (!cancelled) setCandidateResults([]);
            } finally {
                if (!cancelled) setSearchingCandidates(false);
            }
        }, 220);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [cleanInviteQuery, role]);

    const pendingReceived = receivedInvitations.filter(
        (inv) => inv.status === "PENDING"
    );

    const handleCreateTeam = async (e) => {
        e.preventDefault();
        if (!teamForm.teamName.trim()) {
            onToast("Please enter a unique team name.", "error");
            return;
        }

        try {
            setCreatingTeam(true);
            const res = await createStudentTeam({
                teamName: teamForm.teamName.trim(),
                teamCode: teamForm.teamCode.trim() || undefined,
            });
            setTeamForm({ teamName: "", teamCode: "" });
            onStateChange?.(res);
            onToast(res.message || "Team created successfully.");
        } catch (err) {
            onToast(
                err.response?.data?.message || "Unable to create team.",
                "error"
            );
        } finally {
            setCreatingTeam(false);
        }
    };

    const handleSendInvite = async (e) => {
        e.preventDefault();
        if (!inviteIdentifier.trim()) {
            onToast("Enter a student's college email or College ID.", "error");
            return;
        }

        try {
            setInviting(true);
            const res = await sendTeamInvitation({
                identifier: inviteIdentifier.trim(),
                expiryHours: Number(inviteExpiryHours) || defaultExpiry,
            });
            setInviteIdentifier("");
            setCandidateResults([]);
            onStateChange?.(res);
            onToast(res.warning || res.message || "Team invitation sent.");
        } catch (err) {
            onToast(
                err.response?.data?.message || "Unable to send team invitation.",
                "error"
            );
        } finally {
            setInviting(false);
        }
    };

    const handleRespondInvite = async () => {
        if (!inviteDecisionTarget) return;
        const { invitation, action } = inviteDecisionTarget;

        try {
            setActionLoading(true);
            const res = await respondToTeamInvitation(invitation.id, action);
            setInviteDecisionTarget(null);
            onStateChange?.(res);
            onToast(
                res.message ||
                    (action === "ACCEPT"
                        ? "Joined team successfully."
                        : "Invitation declined.")
            );
        } catch (err) {
            onToast(
                err.response?.data?.message ||
                    "Unable to process invitation response.",
                "error"
            );
        } finally {
            setActionLoading(false);
        }
    };

    const handleCancelSentInvite = async () => {
        if (!cancelInviteTarget) return;
        try {
            setActionLoading(true);
            const res = await cancelSentInvitation(cancelInviteTarget.id);
            setCancelInviteTarget(null);
            onStateChange?.(res);
            onToast(res.message || "Invitation cancelled.");
        } catch (err) {
            onToast(
                err.response?.data?.message || "Unable to cancel invitation.",
                "error"
            );
        } finally {
            setActionLoading(false);
        }
    };

    const handleRemoveMember = async () => {
        if (!removeMemberTarget) return;
        try {
            setActionLoading(true);
            const res = await removeTeamMember(removeMemberTarget.id);
            setRemoveMemberTarget(null);
            onStateChange?.(res);
            onToast(res.message || "Team member removed.");
        } catch (err) {
            onToast(
                err.response?.data?.message || "Unable to remove team member.",
                "error"
            );
        } finally {
            setActionLoading(false);
        }
    };

    const isLeader = role === "LEADER";
    const isTeamFull = Boolean(team && team.memberCount >= maxTeamSize);

    return (
        <section className="space-y-5">
            {/* Pending Received Invitations */}
            {pendingReceived.length > 0 && (
                <div className="rounded-2xl border border-blue-200 bg-[#F7F9FE] p-5 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A] text-white">
                                <Mail size={17} />
                            </div>
                            <div>
                                <h3 className="text-sm font-bold text-[#0B1B5A]">
                                    Pending Team Invitations ({pendingReceived.length})
                                </h3>
                                <p className="text-xs text-slate-600">
                                    Review incoming invitations. A student can belong to only one active team.
                                </p>
                            </div>
                        </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                        {pendingReceived.map((inv) => {
                            const acceptBlocked = Boolean(team);
                            return (
                                <div
                                    key={inv.id}
                                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4"
                                >
                                    <div>
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="text-sm font-bold text-slate-900">
                                                    {inv.teamName}
                                                </p>
                                                <p className="text-xs font-mono text-[#1E3A8A]">
                                                    {inv.teamCode} · {inv.memberCount}/{inv.maxTeamSize} members
                                                </p>
                                            </div>
                                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700">
                                                <Clock size={11} />
                                                Pending
                                            </span>
                                        </div>

                                        <div className="mt-3 space-y-1 text-xs text-slate-600">
                                            <p>
                                                <strong>Team Leader:</strong> {inv.leaderName} ({inv.leaderCollegeId})
                                            </p>
                                            <p>
                                                <strong>Expires:</strong> {formatDateShort(inv.expiresAt)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                                        <button
                                            type="button"
                                            disabled={acceptBlocked}
                                            onClick={() =>
                                                setInviteDecisionTarget({
                                                    invitation: inv,
                                                    action: "ACCEPT",
                                                })
                                            }
                                            title={
                                                acceptBlocked
                                                    ? `Already in team ${team?.teamName}`
                                                    : "Accept team invitation"
                                            }
                                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                                        >
                                            <Check size={14} />
                                            {acceptBlocked ? "Already in a Team" : "Accept Invitation"}
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setInviteDecisionTarget({
                                                    invitation: inv,
                                                    action: "REJECT",
                                                })
                                            }
                                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                                        >
                                            <X size={14} />
                                            Reject
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Main Team Management Card */}
            <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDF3FF] text-[#1E3A8A]">
                            <Users size={20} />
                        </div>
                        <div>
                            <h2 className="text-base font-bold text-slate-900">
                                Team Management
                            </h2>
                            <p className="text-xs text-slate-500">
                                Create a team (max {maxTeamSize} members), invite classmates, and manage team membership.
                            </p>
                        </div>
                    </div>

                    {team && (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-lg bg-[#EDF3FF] px-3 py-1 font-mono text-xs font-bold text-[#1E3A8A]">
                                {team.teamCode}
                            </span>
                            <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                                    isLeader
                                        ? "border-blue-200 bg-blue-50 text-[#1E3A8A]"
                                        : "border-slate-200 bg-slate-100 text-slate-700"
                                }`}
                            >
                                {isLeader && <Crown size={13} />}
                                {isLeader ? "Team Leader" : "Team Member"}
                            </span>
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-700">
                                Team Size: {team.memberCount}/{maxTeamSize}
                            </span>
                        </div>
                    )}
                </div>

                {!team ? (
                    <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-12">
                        <form
                            onSubmit={handleCreateTeam}
                            className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-5 lg:col-span-7"
                        >
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Create a New Team
                                </h3>
                                <p className="mt-0.5 text-xs text-slate-500">
                                    Creating a team makes you the Team Leader. You can invite up to{" "}
                                    {maxTeamSize - 1} additional members.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div>
                                    <label
                                        htmlFor="st-team-name"
                                        className="mb-1 block text-xs font-semibold text-slate-700"
                                    >
                                        Team Name *
                                    </label>
                                    <input
                                        id="st-team-name"
                                        type="text"
                                        required
                                        maxLength={100}
                                        value={teamForm.teamName}
                                        onChange={(e) =>
                                            setTeamForm((prev) => ({
                                                ...prev,
                                                teamName: e.target.value,
                                            }))
                                        }
                                        placeholder="e.g. Innovators Squad"
                                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                                    />
                                </div>

                                <div>
                                    <label
                                        htmlFor="st-team-code"
                                        className="mb-1 block text-xs font-semibold text-slate-700"
                                    >
                                        Custom Team ID (Optional)
                                    </label>
                                    <input
                                        id="st-team-code"
                                        type="text"
                                        maxLength={32}
                                        value={teamForm.teamCode}
                                        onChange={(e) =>
                                            setTeamForm((prev) => ({
                                                ...prev,
                                                teamCode: e.target.value.toUpperCase(),
                                            }))
                                        }
                                        placeholder="Auto-generated if blank"
                                        className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-sm font-mono text-slate-800 outline-none focus:border-[#1E3A8A]"
                                    />
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                <span className="text-[11px] text-slate-500">
                                    Max team size: {maxTeamSize} members (1 Leader + {maxTeamSize - 1} Members)
                                </span>
                                <button
                                    type="submit"
                                    disabled={creatingTeam}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#172f73] disabled:opacity-60"
                                >
                                    <Plus size={15} />
                                    {creatingTeam ? "Creating Team..." : "Create Team"}
                                </button>
                            </div>
                        </form>

                        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Joining an Existing Team?
                                </h3>
                                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                                    Ask your Team Leader to send an invitation to your registered KIET email or College ID. Once invited, it will appear at the top of your dashboard and under Notifications.
                                </p>
                            </div>

                            <div className="mt-4 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
                                <p className="font-semibold text-slate-800">
                                    Team Rules
                                </p>
                                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                                    <li>A student may belong to only one active team.</li>
                                    <li>Membership begins only after you explicitly accept an invitation.</li>
                                    <li>Only the Team Leader can select a project for the team.</li>
                                </ul>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="space-y-6 p-6">
                        {/* Team Summary Strip */}
                        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-100 bg-slate-50/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                    Team Name
                                </p>
                                <p className="mt-1 text-sm font-bold text-slate-900">
                                    {team.teamName}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                    Team Leader
                                </p>
                                <p className="mt-1 text-sm font-semibold text-slate-800">
                                    {team.leaderName}
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                    Your Role &amp; Capacity
                                </p>
                                <p className="mt-1 text-sm font-semibold text-slate-800">
                                    {isLeader ? "Team Leader" : "Team Member"} · {team.memberCount}/{maxTeamSize} Members
                                </p>
                            </div>
                            <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                                    Team Project Status
                                </p>
                                <p className="mt-1 text-sm font-semibold text-slate-800">
                                    {team.activeAllocation
                                        ? `${team.activeAllocation.projectTitle}`
                                        : isLeader
                                          ? "Ready to select project"
                                          : "Waiting for Team Leader"}
                                </p>
                            </div>
                        </div>

                        {!isLeader && (
                            <div className="rounded-xl border border-blue-200 bg-[#EDF3FF]/70 px-4 py-3 text-xs text-[#1E3A8A]">
                                You are a <strong>Team Member</strong> in <strong>{team.teamName}</strong>. Only your Team Leader (<strong>{team.leaderName}</strong>) can invite or remove members and select the team project.
                            </div>
                        )}

                        {/* Team Members Table */}
                        <div>
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                <h3 className="text-sm font-bold text-slate-900">
                                    Accepted Team Members ({team.memberCount}/{maxTeamSize})
                                </h3>
                                {isLeader && team.hasActiveAllocation && (
                                    <span className="text-xs text-slate-500">
                                        Member removal is locked while an active project allocation exists.
                                    </span>
                                )}
                            </div>

                            <div className="overflow-x-auto rounded-xl border border-slate-200">
                                <table className="w-full min-w-[640px] text-left text-xs">
                                    <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                        <tr>
                                            <th className="px-4 py-3">Member Name</th>
                                            <th className="px-4 py-3">College ID</th>
                                            <th className="px-4 py-3">Email</th>
                                            <th className="px-4 py-3">Role</th>
                                            <th className="px-4 py-3">Joined</th>
                                            {isLeader && (
                                                <th className="px-4 py-3 text-right">Action</th>
                                            )}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {team.members.map((member) => (
                                            <tr key={member.id} className="hover:bg-slate-50/60">
                                                <td className="px-4 py-3 font-semibold text-slate-900">
                                                    {member.name}
                                                </td>
                                                <td className="px-4 py-3 font-mono text-slate-600">
                                                    {member.collegeId}
                                                </td>
                                                <td className="px-4 py-3 text-slate-600">
                                                    {member.email}
                                                </td>
                                                <td className="px-4 py-3">
                                                    <span
                                                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                                                            member.isLeader
                                                                ? "border-blue-200 bg-[#EDF3FF] text-[#1E3A8A]"
                                                                : "border-slate-200 bg-slate-100 text-slate-700"
                                                        }`}
                                                    >
                                                        {member.isLeader && <Crown size={11} />}
                                                        {member.isLeader ? "Team Leader" : "Team Member"}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-3 text-slate-500">
                                                    {formatDateShort(member.joinedAt)}
                                                </td>
                                                {isLeader && (
                                                    <td className="px-4 py-3 text-right">
                                                        {member.isLeader ? (
                                                            <span className="text-[11px] text-slate-400">
                                                                Leader
                                                            </span>
                                                        ) : (
                                                            <button
                                                                type="button"
                                                                disabled={team.hasActiveAllocation}
                                                                onClick={() => setRemoveMemberTarget(member)}
                                                                title={
                                                                    team.hasActiveAllocation
                                                                        ? "Cannot remove members after project allocation"
                                                                        : "Remove member from team"
                                                                }
                                                                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-45"
                                                            >
                                                                <UserMinus size={12} />
                                                                Remove
                                                            </button>
                                                        )}
                                                    </td>
                                                )}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                        {/* Leader-Only Invitation Form & Sent Invitations */}
                        {isLeader && (
                            <div className="grid grid-cols-1 gap-6 border-t border-slate-100 pt-5 lg:grid-cols-12">
                                {/* Invite Form */}
                                <form
                                    onSubmit={handleSendInvite}
                                    className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4 lg:col-span-5"
                                >
                                    <div className="flex items-center gap-2">
                                        <UserPlus size={16} className="text-[#1E3A8A]" />
                                        <h3 className="text-sm font-bold text-slate-900">
                                            Invite Team Member
                                        </h3>
                                    </div>

                                    {isTeamFull ? (
                                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
                                            Your team has reached the maximum size of {maxTeamSize} members. Remove a member before sending new invitations.
                                        </div>
                                    ) : (
                                        <>
                                            <div className="relative">
                                                <label
                                                    htmlFor="invite-identifier"
                                                    className="mb-1 block text-xs font-semibold text-slate-700"
                                                >
                                                    Student Email or College ID *
                                                </label>
                                                <input
                                                    id="invite-identifier"
                                                    type="text"
                                                    value={inviteIdentifier}
                                                    onChange={(e) => setInviteIdentifier(e.target.value)}
                                                    placeholder="student@kiet.edu or 2025MCA001"
                                                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                    required
                                                />

                                                {(candidates.length > 0 ||
                                                    (searchingCandidates && cleanInviteQuery.length >= 2)) && (
                                                    <div className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                                                        {searchingCandidates ? (
                                                            <p className="px-3 py-2 text-xs text-slate-400">
                                                                Searching registered students...
                                                            </p>
                                                        ) : (
                                                            candidates.map((cand) => (
                                                                <button
                                                                    key={cand.id}
                                                                    type="button"
                                                                    disabled={cand.inTeam}
                                                                    onClick={() => {
                                                                        setInviteIdentifier(cand.email);
                                                                        setCandidateResults([]);
                                                                    }}
                                                                    className="flex w-full items-center justify-between gap-2 border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-55"
                                                                >
                                                                    <div className="min-w-0">
                                                                        <p className="truncate font-semibold text-slate-800">
                                                                            {cand.name}
                                                                        </p>
                                                                        <p className="truncate text-[11px] text-slate-500">
                                                                            {cand.collegeId} · {cand.email}
                                                                        </p>
                                                                    </div>
                                                                    <span
                                                                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                                                            cand.inTeam
                                                                                ? "bg-slate-100 text-slate-500"
                                                                                : "bg-emerald-50 text-emerald-700"
                                                                        }`}
                                                                    >
                                                                        {cand.inTeam ? "In Team" : "Available"}
                                                                    </span>
                                                                </button>
                                                            ))
                                                        )}
                                                    </div>
                                                )}
                                            </div>

                                            <div>
                                                <label
                                                    htmlFor="invite-expiry"
                                                    className="mb-1 block text-xs font-semibold text-slate-700"
                                                >
                                                    Invitation Expiry
                                                </label>
                                                <select
                                                    id="invite-expiry"
                                                    value={inviteExpiryHours}
                                                    onChange={(e) => setCustomExpiryHours(Number(e.target.value))}
                                                    className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 outline-none focus:border-[#1E3A8A]"
                                                >
                                                    {EXPIRY_OPTIONS.map((opt) => (
                                                        <option key={opt.value} value={opt.value}>
                                                            {opt.label}
                                                            {opt.value === defaultExpiry ? " (Default)" : ""}
                                                        </option>
                                                    ))}
                                                    {!EXPIRY_OPTIONS.some((o) => o.value === defaultExpiry) && (
                                                        <option value={defaultExpiry}>
                                                            {defaultExpiry} Hours (Default)
                                                        </option>
                                                    )}
                                                </select>
                                            </div>

                                            <button
                                                type="submit"
                                                disabled={inviting}
                                                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#172f73] disabled:opacity-60"
                                            >
                                                <Send size={14} />
                                                {inviting ? "Sending Invitation..." : "Send Invitation"}
                                            </button>
                                        </>
                                    )}
                                </form>

                                {/* Sent Invitations Tracker */}
                                <div className="space-y-3 lg:col-span-7">
                                    <h3 className="text-sm font-bold text-slate-900">
                                        Sent Invitations ({sentInvitations.length})
                                    </h3>

                                    {sentInvitations.length === 0 ? (
                                        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
                                            No invitations sent yet. Use the form to invite classmates by college email or College ID.
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto rounded-xl border border-slate-200">
                                            <table className="w-full min-w-[520px] text-left text-xs">
                                                <thead className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                                    <tr>
                                                        <th className="px-3.5 py-2.5">Student</th>
                                                        <th className="px-3.5 py-2.5">Status</th>
                                                        <th className="px-3.5 py-2.5">Expires</th>
                                                        <th className="px-3.5 py-2.5 text-right">Action</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {sentInvitations.map((inv) => {
                                                        const meta =
                                                            INVITE_STATUS_META[inv.status] ||
                                                            INVITE_STATUS_META.PENDING;
                                                        return (
                                                            <tr key={inv.id} className="hover:bg-slate-50/60">
                                                                <td className="px-3.5 py-2.5">
                                                                    <p className="font-semibold text-slate-900">
                                                                        {inv.studentName}
                                                                    </p>
                                                                    <p className="text-[11px] text-slate-500">
                                                                        {inv.studentCollegeId} · {inv.studentEmail}
                                                                    </p>
                                                                </td>
                                                                <td className="px-3.5 py-2.5">
                                                                    <span
                                                                        className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.pill}`}
                                                                    >
                                                                        {meta.label}
                                                                    </span>
                                                                </td>
                                                                <td className="px-3.5 py-2.5 text-slate-500">
                                                                    {formatDateShort(inv.expiresAt)}
                                                                </td>
                                                                <td className="px-3.5 py-2.5 text-right">
                                                                    {inv.status === "PENDING" ? (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setCancelInviteTarget(inv)}
                                                                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                                                                        >
                                                                            Cancel
                                                                        </button>
                                                                    ) : (
                                                                        <span className="text-[11px] text-slate-400">
                                                                            {inv.respondedAt
                                                                                ? formatDateShort(inv.respondedAt)
                                                                                : "—"}
                                                                        </span>
                                                                    )}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>

            {/* Confirm Accept / Reject Invitation */}
            <ConfirmModal
                open={Boolean(inviteDecisionTarget)}
                title={
                    inviteDecisionTarget?.action === "ACCEPT"
                        ? "Accept team invitation?"
                        : "Reject team invitation?"
                }
                message={
                    inviteDecisionTarget?.action === "ACCEPT"
                        ? `You will join "${inviteDecisionTarget?.invitation.teamName}" (${inviteDecisionTarget?.invitation.teamCode}) led by ${inviteDecisionTarget?.invitation.leaderName}. You can belong to only one team.`
                        : `Decline the invitation to join "${inviteDecisionTarget?.invitation.teamName}"?`
                }
                confirmLabel={
                    inviteDecisionTarget?.action === "ACCEPT"
                        ? "Accept Invitation"
                        : "Reject Invitation"
                }
                confirmStyle={
                    inviteDecisionTarget?.action === "ACCEPT"
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-red-600 hover:bg-red-700"
                }
                loading={actionLoading}
                onConfirm={handleRespondInvite}
                onCancel={() => setInviteDecisionTarget(null)}
            />

            {/* Confirm Remove Member */}
            <ConfirmModal
                open={Boolean(removeMemberTarget)}
                title="Remove team member?"
                message={`Remove ${removeMemberTarget?.name} (${removeMemberTarget?.collegeId}) from your team?`}
                confirmLabel="Remove Member"
                confirmStyle="bg-red-600 hover:bg-red-700"
                loading={actionLoading}
                onConfirm={handleRemoveMember}
                onCancel={() => setRemoveMemberTarget(null)}
            />

            {/* Confirm Cancel Pending Invitation */}
            <ConfirmModal
                open={Boolean(cancelInviteTarget)}
                title="Cancel pending invitation?"
                message={`Withdraw the team invitation sent to ${cancelInviteTarget?.studentName}?`}
                confirmLabel="Cancel Invitation"
                loading={actionLoading}
                onConfirm={handleCancelSentInvite}
                onCancel={() => setCancelInviteTarget(null)}
            />
        </section>
    );
}
