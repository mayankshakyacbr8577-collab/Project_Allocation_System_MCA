import { CheckCircle2, X, XCircle } from "lucide-react";

const APPROVAL_BADGE_MAP = {
    APPROVED: {
        label: "Approved",
        pill: "bg-emerald-50 text-emerald-700",
        dot: "bg-emerald-500",
    },
    PENDING_REVIEW: {
        label: "Pending Review",
        pill: "bg-amber-50 text-amber-700",
        dot: "bg-amber-500",
    },
    REJECTED: {
        label: "Rejected",
        pill: "bg-red-50 text-red-700",
        dot: "bg-red-500",
    },
};

const AVAILABILITY_BADGE_MAP = {
    AVAILABLE: {
        label: "Available",
        pill: "bg-emerald-50 text-emerald-700",
        dot: "bg-emerald-500",
    },
    FACULTY_ASSIGNED: {
        label: "Faculty Assigned",
        pill: "bg-blue-50 text-blue-700",
        dot: "bg-blue-500",
    },
    SELECTED: {
        label: "Selected",
        pill: "bg-blue-50 text-blue-700",
        dot: "bg-blue-500",
    },
};

const DIFFICULTY_LABELS = {
    EASY: "Easy",
    INTERMEDIATE: "Intermediate",
    ADVANCED: "Advanced",
};

const DEFAULT_OUTCOMES = [
    "Functional end-to-end prototype",
    "Validated model or system performance",
    "Technical documentation and deployment guide",
];

// eslint-disable-next-line react-refresh/only-export-components
export const canEditProject = (project, role, currentUserId) => {
    if (!project) return false;
    if (project.contributor_type === "STUDENT") return false;
    if (role === "ADMIN") return true;
    if (role !== "FACULTY" || project.contributor_type !== "FACULTY") return false;

    const ownerId = project.faculty_id ?? project.contributor_id;
    return Number(ownerId) === Number(currentUserId);
};

const normalizeOutcomes = (rawOutcomes) => {
    if (Array.isArray(rawOutcomes) && rawOutcomes.length > 0) {
        return rawOutcomes;
    }
    if (typeof rawOutcomes === "string" && rawOutcomes.trim()) {
        return rawOutcomes
            .split(/\r?\n/)
            .map((line) => line.replace(/^[-•*]\s*/, "").trim())
            .filter(Boolean);
    }
    return DEFAULT_OUTCOMES;
};

export function ProjectDetailsCard({
    project,
    role,
    currentUserId,
    onClose,
    onEdit,
    onApprove,
    onReject,
    onSelect,
    selectDisabled = false,
    selectLabel = "Select Project",
    actionLoading = false,
}) {
    if (!project) return null;

    const isStudentSubmission = project.contributor_type === "STUDENT";
    const approvalMeta = isStudentSubmission
        ? {
              label: "Student Idea",
              pill: "bg-indigo-50 text-[#1E3A8A]",
              dot: "bg-[#1E3A8A]",
          }
        : APPROVAL_BADGE_MAP[project.approval_status] || APPROVAL_BADGE_MAP.PENDING_REVIEW;
    const availabilityMeta =
        AVAILABILITY_BADGE_MAP[project.availability_status] || AVAILABILITY_BADGE_MAP.AVAILABLE;

    const canModerate = role === "ADMIN" || role === "FACULTY";
    const showModerateActions =
        canModerate &&
        !isStudentSubmission &&
        project.approval_status === "PENDING_REVIEW" &&
        typeof onApprove === "function" &&
        typeof onReject === "function";

    const showEditButton =
        typeof onEdit === "function" && canEditProject(project, role, currentUserId);

    const showSelectButton =
        role === "STUDENT" &&
        project.approval_status === "APPROVED" &&
        project.availability_status === "AVAILABLE" &&
        typeof onSelect === "function";

    const problemStatement =
        project.problem_statement ||
        "Current systems rely on fragmented and reactive processes, creating avoidable delays, operational cost and poor visibility for stakeholders.";
    const proposedSolution =
        project.proposed_solution ||
        "Design a secure, measurable platform with real-time data capture, actionable insights and a simple workflow for end users.";
    const outcomes = normalizeOutcomes(project.expected_outcomes ?? project.expected_outcome);

    const metadataRows = [
        { label: "Category", value: project.category_name || "—" },
        { label: "Sustainable Goal", value: project.sdg_code || project.sdg_name || "—" },
        { label: "Domain", value: project.domain_name || "—" },
        {
            label: "Technology",
            value: Array.isArray(project.tags) && project.tags.length > 0 ? project.tags.join(", ") : "—",
        },
        {
            label: "Difficulty",
            value: DIFFICULTY_LABELS[project.difficulty] || project.difficulty || "Intermediate",
        },
        { label: "Duration", value: project.duration || "12–16 weeks" },
        {
            label: "Available seats",
            value:
                project.available_seats ||
                (project.allow_multiple_teams ? "Multiple teams" : "1 student / team"),
        },
    ];

    return (
        <div className="flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
            {/* Modal / Card Top Header */}
            <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
                <div>
                    <h2 className="text-[18px] font-semibold tracking-tight text-slate-900">
                        Project Idea Details
                    </h2>
                    <p className="mt-0.5 text-[12.5px] text-slate-500">
                        ProjectHub · KIET Department Portal
                    </p>
                </div>
                {onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                        aria-label="Close project details"
                    >
                        <X size={20} />
                    </button>
                )}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-6 py-5">
                {/* Identity Row */}
                <div className="flex flex-col gap-4 border-b border-slate-100 pb-5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <span className="inline-flex rounded-md bg-[#EDF3FF] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[#1E3A8A]">
                            {project.project_code}
                        </span>
                        <h3 className="mt-2.5 text-[22px] font-semibold tracking-tight text-slate-900">
                            {project.title}
                        </h3>
                        <p className="mt-1 text-[13px] text-slate-500">
                            Contributed by {project.contributor_name || "Department Admin"}
                        </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2.5">
                        <span
                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-4 text-[12px] font-medium whitespace-nowrap ${approvalMeta.pill}`}
                        >
                            <span className={`h-1.5 w-1.5 rounded-full ${approvalMeta.dot}`} />
                            {approvalMeta.label}
                        </span>
                        <span
                            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-4 text-[12px] font-medium whitespace-nowrap ${availabilityMeta.pill}`}
                        >
                            <span className={`h-1.5 w-1.5 rounded-full ${availabilityMeta.dot}`} />
                            {availabilityMeta.label}
                        </span>
                    </div>
                </div>

                {/* Two-column Details Section */}
                <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
                    {/* Left narrative */}
                    <div className="space-y-5 lg:col-span-7">
                        <div>
                            <h4 className="text-[13px] font-semibold text-slate-800">
                                Project description
                            </h4>
                            <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-500">
                                {project.description}
                            </p>
                        </div>

                        <div>
                            <h4 className="text-[13px] font-semibold text-slate-800">
                                Problem statement
                            </h4>
                            <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-500">
                                {problemStatement}
                            </p>
                        </div>

                        <div>
                            <h4 className="text-[13px] font-semibold text-slate-800">
                                Proposed solution
                            </h4>
                            <p className="mt-1.5 whitespace-pre-wrap text-[13.5px] leading-relaxed text-slate-500">
                                {proposedSolution}
                            </p>
                        </div>

                        <div>
                            <h4 className="text-[13px] font-semibold text-slate-800">
                                Expected outcomes
                            </h4>
                            <ul className="mt-1.5 space-y-1 pl-4 text-[13.5px] leading-relaxed text-slate-500">
                                {outcomes.map((item) => (
                                    <li key={item}>{item}</li>
                                ))}
                            </ul>
                        </div>
                    </div>

                    {/* Right specification card */}
                    <div className="lg:col-span-5">
                        <div className="rounded-xl bg-slate-50/90 px-5 py-2">
                            {metadataRows.map((row) => (
                                <div
                                    key={row.label}
                                    className="flex items-center justify-between gap-4 border-b border-slate-200/70 py-3 last:border-b-0"
                                >
                                    <span className="shrink-0 text-[13px] text-slate-500">
                                        {row.label}
                                    </span>
                                    <span className="text-right text-[13px] font-semibold text-slate-900">
                                        {row.value}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-6 py-4">
                <div className="flex flex-wrap items-center gap-2">
                    {showModerateActions && (
                        <>
                            <button
                                type="button"
                                onClick={() => onApprove(project)}
                                disabled={actionLoading}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                            >
                                <CheckCircle2 size={15} />
                                Approve
                            </button>
                            <button
                                type="button"
                                onClick={() => onReject(project)}
                                disabled={actionLoading}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-[13px] font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                            >
                                <XCircle size={15} />
                                Reject
                            </button>
                        </>
                    )}
                </div>

                <div className="ml-auto flex flex-wrap items-center gap-2.5">
                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50"
                        >
                            Close
                        </button>
                    )}

                    {showEditButton && (
                        <button
                            type="button"
                            onClick={() => onEdit(project)}
                            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-[13px] font-semibold text-slate-800 transition hover:bg-slate-50"
                        >
                            Edit Project
                        </button>
                    )}

                    {showSelectButton && (
                        <button
                            type="button"
                            onClick={() => onSelect(project)}
                            disabled={actionLoading || selectDisabled}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-semibold text-white transition ${
                                actionLoading || selectDisabled
                                    ? "cursor-not-allowed bg-[#94A3C4]"
                                    : "bg-[#1E3A8A] hover:bg-[#172e6e]"
                            }`}
                        >
                            <CheckCircle2 size={15} />
                            {selectLabel}
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

function ProjectDetailsModal({ open, ...cardProps }) {
    if (!open || !cardProps.project) return null;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
            onClick={(e) => {
                if (e.target === e.currentTarget && cardProps.onClose) {
                    cardProps.onClose();
                }
            }}
        >
            <div className="w-full max-w-4xl">
                <ProjectDetailsCard {...cardProps} />
            </div>
        </div>
    );
}

export default ProjectDetailsModal;
