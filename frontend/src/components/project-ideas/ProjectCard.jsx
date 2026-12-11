import { useNavigate } from "react-router-dom";

const AVAILABILITY_BADGE_MAP = {
    AVAILABLE: {
        label: "Available",
        dot: "bg-emerald-600",
        pill: "bg-emerald-50 text-emerald-700",
    },
    FACULTY_ASSIGNED: {
        label: "Faculty Assigned",
        dot: "bg-blue-600",
        pill: "bg-blue-50 text-blue-700",
    },
    SELECTED: {
        label: "Selected",
        dot: "bg-blue-600",
        pill: "bg-blue-50 text-blue-700",
    },
};

function ProjectCard({
    project,
    basePath,
    onSelect,
    onView,
    selectionBlockReason = "",
    selectionBlockLabel = "",
}) {
    const navigate = useNavigate();
    const isMultiTeam = Boolean(
        project.allow_multiple_teams ?? project.multi_team_eligible
    );
    const isOpen =
        project.availability_status === "AVAILABLE" ||
        (isMultiTeam && project.availability_status === "SELECTED");
    const selectable = isOpen && !selectionBlockReason;
    const buttonLabel = !isOpen
        ? "Unavailable"
        : selectionBlockReason
            ? selectionBlockLabel || "Restricted"
            : "Select";
    const statusInfo =
        AVAILABILITY_BADGE_MAP[project.availability_status] ||
        AVAILABILITY_BADGE_MAP.AVAILABLE;

    const metaTags = [
        project.contributor_type === "STUDENT" ? "Student Idea" : null,
        project.sdg_code || project.sdg_name,
        project.category_name,
        project.domain_name,
    ].filter(Boolean);

    return (
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 hover:shadow-sm">
            <div>
                {/* Top row: Code + Availability pill */}
                <div className="flex items-center justify-between gap-2">
                    <span className="rounded-md bg-[#EEF4FF] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1E40AF]">
                        {project.project_code}
                    </span>

                    <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${statusInfo.pill}`}
                    >
                        <span className={`h-1.5 w-1.5 rounded-full ${statusInfo.dot}`} />
                        {statusInfo.label}
                    </span>
                </div>

                {/* Title & Description */}
                <h3
                    className="mt-2.5 line-clamp-1 text-[14.5px] font-semibold text-slate-900"
                    title={project.title}
                >
                    {project.title}
                </h3>

                <p className="mt-1 line-clamp-2 min-h-[34px] text-[12px] leading-[1.45] text-slate-500">
                    {project.description}
                </p>

                {/* Metadata tags */}
                {metaTags.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {metaTags.map((tag) => (
                            <span
                                key={tag}
                                className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600"
                            >
                                {tag}
                            </span>
                        ))}
                    </div>
                )}

                {/* Tech stack summary pill */}
                {project.tags?.length > 0 && (
                    <div className="mt-1.5">
                        <span
                            className="inline-block max-w-full truncate rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-600"
                            title={project.tags.join(", ")}
                        >
                            {project.tags.join(", ")}
                        </span>
                    </div>
                )}
            </div>

            {/* Footer */}
            <div className="mt-3.5 flex items-end justify-between gap-2 pt-1">
                <div className="min-w-0">
                    <p className="text-[10.5px] text-slate-400">Contributed by</p>
                    <p className="truncate text-[12px] font-semibold text-slate-800">
                        {project.contributor_name || "Department Admin"}
                    </p>
                </div>

                <div className="flex shrink-0 items-center gap-2.5">
                    <button
                        type="button"
                        onClick={() => (onView ? onView(project) : navigate(`${basePath}/${project.id}`))}
                        className="px-1 py-1 text-[12px] font-medium text-slate-600 transition hover:text-[#1E3A8A]"
                    >
                        View details
                    </button>

                    <button
                        type="button"
                        onClick={() => onSelect(project)}
                        disabled={!selectable}
                        title={selectionBlockReason || ""}
                        className={`rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-white transition ${
                            selectable
                                ? "bg-[#1E3A8A] hover:bg-[#172f73]"
                                : "cursor-not-allowed bg-[#94A3C4]"
                        }`}
                    >
                        {buttonLabel}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default ProjectCard;
