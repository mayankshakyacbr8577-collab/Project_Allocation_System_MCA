import { useNavigate } from "react-router-dom";
import { Eye, CheckCircle2, XCircle, Pencil, Users, ClipboardList } from "lucide-react";

import {
    ApprovalBadge,
    AvailabilityPill,
    DifficultyBadge,
    ContributorBadge,
    LookupBadge,
} from "./Badges";
import formatStatusLabel from "../../utils/formatLabel";
import { canEditProject } from "./ProjectDetailsModal";

const AVAILABILITY_OPTIONS = ["AVAILABLE", "FACULTY_ASSIGNED", "SELECTED"];

function ProjectManagementTable({
    projects,
    basePath,
    role,
    currentUserId,
    onView,
    onEdit,
    onApprove,
    onReject,
    onAvailabilityChange,
    onMultiTeamToggle,
    actionLoadingId,
}) {
    const navigate = useNavigate();
    const openDetails = (project) => {
        if (onView) onView(project);
        else navigate(`${basePath}/${project.id}`);
    };

    if (projects.length === 0) {
        return (
            <div className="px-6 py-16 text-center">
                <p className="text-[14px] font-semibold text-slate-700">No projects found</p>
                <p className="mt-1 text-[12.5px] text-slate-500">
                    Try adjusting your search or filters.
                </p>
            </div>
        );
    }

    const isAdmin = role === "ADMIN";

    return (
        <div className="overflow-x-auto">
            <table className={`w-full text-left text-[13px] ${isAdmin ? "min-w-[1260px]" : "min-w-[980px]"}`}>
                <thead>
                    <tr className="border-y border-slate-100 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        <th className="whitespace-nowrap px-5 py-3">Project ID</th>
                        <th className="whitespace-nowrap px-5 py-3">{isAdmin ? "Project Title" : "Title"}</th>
                        <th className="whitespace-nowrap px-5 py-3">
                            {isAdmin ? "Alumni Contributor" : "Contributor"}
                        </th>
                        <th className="whitespace-nowrap px-5 py-3">Category</th>
                        <th className="whitespace-nowrap px-5 py-3">SDG</th>
                        <th className="whitespace-nowrap px-5 py-3">Domain</th>
                        <th className="whitespace-nowrap px-5 py-3">Difficulty</th>
                        <th className="whitespace-nowrap px-5 py-3">{isAdmin ? "Status" : "Approval"}</th>
                        <th className="whitespace-nowrap px-5 py-3">Availability</th>
                        <th className="whitespace-nowrap px-5 py-3">Multi-Team</th>
                        <th className="whitespace-nowrap px-5 py-3 text-right">Actions</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {projects.map((project) => (
                        <tr key={project.id} className="transition hover:bg-slate-50/60">
                            <td className="whitespace-nowrap px-5 py-3.5">
                                <button
                                    type="button"
                                    onClick={() => openDetails(project)}
                                    className="inline-flex rounded-md bg-[#EDF3FF] px-2.5 py-1 font-mono text-[11.5px] font-semibold text-[#1E3A8A] transition hover:bg-blue-100"
                                >
                                    {project.project_code}
                                </button>
                            </td>
                            <td className="max-w-[260px] px-5 py-3.5">
                                <button
                                    type="button"
                                    onClick={() => openDetails(project)}
                                    className="block w-full truncate text-left font-semibold text-slate-800 transition hover:text-[#1E3A8A]"
                                    title={project.title}
                                >
                                    {project.title}
                                </button>
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                                {isAdmin ? (
                                    project.contributor_name || "—"
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <ContributorBadge type={project.contributor_type} />
                                        <span className="max-w-[130px] truncate text-slate-600">
                                            {project.contributor_name}
                                        </span>
                                    </div>
                                )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                                {isAdmin ? (
                                    project.category_name || "—"
                                ) : (
                                    <LookupBadge label={project.category_name} />
                                )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                                {isAdmin ? (
                                    project.sdg_code || project.sdg_name || "—"
                                ) : (
                                    <LookupBadge label={project.sdg_code || project.sdg_name} />
                                )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5 text-slate-600">
                                {isAdmin ? (
                                    project.domain_name || "—"
                                ) : (
                                    <LookupBadge label={project.domain_name} />
                                )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                                <DifficultyBadge difficulty={project.difficulty} />
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                                <ApprovalBadge
                                    status={project.approval_status}
                                    contributorType={project.contributor_type}
                                />
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                                {isAdmin ? (
                                    <select
                                        value={project.availability_status}
                                        disabled={actionLoadingId === project.id}
                                        onChange={(e) =>
                                            onAvailabilityChange(project, e.target.value)
                                        }
                                        className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11.5px] font-semibold text-slate-700 outline-none transition focus:border-[#1E3A8A] disabled:opacity-50"
                                        aria-label={`Availability for ${project.project_code}`}
                                    >
                                        {AVAILABILITY_OPTIONS.map((status) => (
                                            <option key={status} value={status}>
                                                {formatStatusLabel(status)}
                                            </option>
                                        ))}
                                    </select>
                                ) : (
                                    <AvailabilityPill status={project.availability_status} />
                                )}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                                {(() => {
                                    const isMulti = Boolean(
                                        project.allow_multiple_teams ?? project.multi_team_eligible
                                    );
                                    return (
                                        <button
                                            type="button"
                                            disabled={actionLoadingId === project.id || !onMultiTeamToggle}
                                            onClick={() => onMultiTeamToggle && onMultiTeamToggle(project, !isMulti)}
                                            title="Toggle whether multiple teams can take this project"
                                            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition disabled:opacity-50 ${
                                                isMulti
                                                    ? "border-blue-200 bg-[#EDF3FF] text-[#23418F] hover:bg-blue-100"
                                                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                                            }`}
                                        >
                                            <Users size={12} />
                                            {isMulti ? "Multi-Team" : "Single Team"}
                                        </button>
                                    );
                                })()}
                            </td>
                            <td className="whitespace-nowrap px-5 py-3.5">
                                <div className="flex items-center justify-end gap-1.5">
                                    <button
                                        type="button"
                                        onClick={() => openDetails(project)}
                                        className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition hover:bg-slate-50"
                                    >
                                        <Eye size={13} />
                                        View
                                    </button>
                                    {canEditProject(project, role, currentUserId) && (
                                        <button
                                            type="button"
                                            onClick={() => onEdit(project)}
                                            className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11.5px] font-semibold text-slate-600 transition hover:bg-slate-50"
                                        >
                                            <Pencil size={13} />
                                            Edit
                                        </button>
                                    )}
                                    {(role === "ADMIN" || role === "FACULTY") &&
                                        project.approval_status === "APPROVED" &&
                                        (project.availability_status === "AVAILABLE" ||
                                            Boolean(
                                                project.allow_multiple_teams ??
                                                    project.multi_team_eligible
                                            )) && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    navigate(
                                                        `/${role.toLowerCase()}/assignments?projectId=${project.id}`
                                                    )
                                                }
                                                className="flex items-center gap-1 rounded-lg bg-[#EDF3FF] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#23418F] transition hover:bg-blue-100"
                                            >
                                                <ClipboardList size={13} />
                                                Assign
                                            </button>
                                        )}
                                    {project.approval_status === "PENDING_REVIEW" && (
                                        <>
                                            <button
                                                type="button"
                                                onClick={() => onApprove(project)}
                                                disabled={actionLoadingId === project.id}
                                                className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                                            >
                                                <CheckCircle2 size={13} />
                                                Approve
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => onReject(project)}
                                                disabled={actionLoadingId === project.id}
                                                className="flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1.5 text-[11.5px] font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                                            >
                                                <XCircle size={13} />
                                                Reject
                                            </button>
                                        </>
                                    )}
                                </div>
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

export default ProjectManagementTable;
