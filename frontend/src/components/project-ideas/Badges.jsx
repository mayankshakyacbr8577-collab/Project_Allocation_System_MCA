import formatStatusLabel from "../../utils/formatLabel";

const approvalMeta = {
    APPROVED: {
        cls: "bg-emerald-50 text-emerald-700",
        dot: "bg-emerald-500",
        label: "Approved",
    },
    PENDING_REVIEW: {
        cls: "bg-amber-50 text-amber-700",
        dot: "bg-amber-500",
        label: "Pending Review",
    },
    REJECTED: {
        cls: "bg-red-50 text-red-700",
        dot: "bg-red-500",
        label: "Rejected",
    },
};

const availabilityStyles = {
    AVAILABLE: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    FACULTY_ASSIGNED: "bg-sky-50 text-sky-700 ring-sky-200",
    SELECTED: "bg-orange-50 text-orange-700 ring-orange-200",
};

const difficultyMeta = {
    EASY: {
        cls: "bg-emerald-50 text-emerald-700",
        dot: "bg-emerald-500",
        label: "Easy",
    },
    INTERMEDIATE: {
        cls: "bg-amber-50 text-amber-700",
        dot: "bg-amber-500",
        label: "Intermediate",
    },
    ADVANCED: {
        cls: "bg-rose-50 text-rose-700",
        dot: "bg-rose-500",
        label: "Advanced",
    },
};

const contributorStyles = {
    ADMIN: "bg-[#EDF3FF] text-[#23418F] ring-blue-200",
    FACULTY: "bg-violet-50 text-violet-700 ring-violet-200",
    ALUMNI: "bg-teal-50 text-teal-700 ring-teal-200",
    STUDENT: "bg-indigo-50 text-[#1E3A8A] ring-indigo-200",
};

const baseBadge =
    "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap";

const dotBadge =
    "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap";

export function ApprovalBadge({ status, contributorType }) {
    if (contributorType === "STUDENT") {
        return (
            <span className={`${dotBadge} bg-indigo-50 text-[#1E3A8A]`}>
                <span className="h-1.5 w-1.5 rounded-full bg-[#1E3A8A]" />
                Student Idea
            </span>
        );
    }
    const meta = approvalMeta[status] || approvalMeta.PENDING_REVIEW;
    return (
        <span className={`${dotBadge} ${meta.cls}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
        </span>
    );
}

export function AvailabilityPill({ status }) {
    return (
        <span className={`${baseBadge} ${availabilityStyles[status] || availabilityStyles.AVAILABLE}`}>
            {formatStatusLabel(status, "Available")}
        </span>
    );
}

export function DifficultyBadge({ difficulty }) {
    const meta = difficultyMeta[difficulty] || difficultyMeta.INTERMEDIATE;
    return (
        <span className={`${dotBadge} ${meta.cls}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
            {meta.label}
        </span>
    );
}

export function ContributorBadge({ type }) {
    return (
        <span className={`${baseBadge} ${contributorStyles[type] || contributorStyles.ADMIN}`}>
            {formatStatusLabel(type, "Admin")}
        </span>
    );
}

export function LookupBadge({ label: badgeLabel }) {
    if (!badgeLabel) return null;
    return (
        <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-inset ring-slate-200">
            {badgeLabel}
        </span>
    );
}
