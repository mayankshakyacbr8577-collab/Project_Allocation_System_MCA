import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
    getProjects,
    getLookupTags,
    createProject,
    updateProject,
    updateProjectStatus,
    updateProjectAvailability,
    updateProjectMultiTeam,
} from "../../services/projectService";
import ProjectFilters from "../../components/project-ideas/ProjectFilters";
import ProjectManagementTable from "../../components/project-ideas/ProjectManagementTable";
import ProjectFormModal from "../../components/project-ideas/ProjectFormModal";
import ProjectDetailsModal from "../../components/project-ideas/ProjectDetailsModal";
import StudentIdeasModerationTable from "../../components/project-ideas/StudentIdeasModerationTable";
import ConfirmModal from "../../components/project-ideas/ConfirmModal";
import Pagination from "../../components/project-ideas/Pagination";
import Toast from "../../components/project-ideas/Toast";
import formatStatusLabel from "../../utils/formatLabel";
import { Plus, FolderOpen, Loader2 } from "lucide-react";

const EMPTY_FILTERS = {
    search: "",
    category_id: "",
    sdg_id: "",
    domain_id: "",
    difficulty: "",
    approval_status: "",
};

const isAdminRole = (role) => role === "ADMIN";
const PAGE_LIMIT_BY_ROLE = { ADMIN: 6, FACULTY: 10 };

function ProjectManagement({ role }) {
    const { user } = useAuth();
    const [searchParams, setSearchParams] = useSearchParams();
    const contributorTypeParam = searchParams.get("contributor_type") || "";
    const basePath = `/${role.toLowerCase()}/projects`;

    const [projects, setProjects] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [lookups, setLookups] = useState({ categories: [], sdgs: [], domains: [] });
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [activeTab, setActiveTab] = useState("CATALOG");
    const [formOpen, setFormOpen] = useState(false);
    const [viewingProject, setViewingProject] = useState(null);
    const [editingProject, setEditingProject] = useState(null);
    const [formLoading, setFormLoading] = useState(false);
    const [statusAction, setStatusAction] = useState(null); // { project, nextStatus }
    const [actionLoadingId, setActionLoadingId] = useState(null);
    const [toast, setToast] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);

    const showToast = (message, type = "success") => setToast({ message, type });

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            try {
                const response = await getProjects({
                    ...filters,
                    contributor_type: contributorTypeParam,
                    page,
                    limit: PAGE_LIMIT_BY_ROLE[role] || 10,
                    role: user?.role,
                });

                if (cancelled) return;
                setProjects(response.data || []);
                setPagination(response.pagination || null);
                setError("");
            } catch (err) {
                if (!cancelled) {
                    setError(err.response?.data?.message || err.message || "Unable to load projects.");
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        return () => {
            cancelled = true;
        };
    }, [filters, contributorTypeParam, page, user, role, reloadKey]);

    useEffect(() => {
        getLookupTags()
            .then((res) => setLookups(res.data || { categories: [], sdgs: [], domains: [] }))
            .catch(() => setLookups({ categories: [], sdgs: [], domains: [] }));
    }, []);

    const handleFilterChange = (field, value) => {
        if (field === "contributor_type") {
            const nextParams = new URLSearchParams(searchParams);
            if (value) nextParams.set("contributor_type", value);
            else nextParams.delete("contributor_type");
            setSearchParams(nextParams);
        } else {
            setFilters((prev) => ({ ...prev, [field]: value }));
        }
        setPage(1);
        setLoading(true);
    };

    const handlePageChange = (nextPage) => {
        setPage(nextPage);
        setLoading(true);
    };

    const handleFormSubmit = async (payload) => {
        try {
            setFormLoading(true);

            if (editingProject) {
                await updateProject(editingProject.id, payload);
                showToast("Project updated successfully.");
            } else {
                await createProject({
                    ...payload,
                    contributor_type: role,
                    contributor_name: user?.name || "Current User",
                    contributor_id: user?.id,
                });
                showToast("Project submitted for approval.");
            }

            setFormOpen(false);
            setEditingProject(null);
            if (payload.custom_domain) {
                getLookupTags()
                    .then((res) =>
                        setLookups(res.data || { categories: [], sdgs: [], domains: [] })
                    )
                    .catch(() => {});
            }
            setLoading(true);
            setReloadKey((k) => k + 1);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to save project.", "error");
        } finally {
            setFormLoading(false);
        }
    };

    const handleAvailabilityChange = async (project, availabilityStatus) => {
        try {
            setActionLoadingId(project.id);
            await updateProjectAvailability(project.id, availabilityStatus);
            showToast(`"${project.title}" marked as ${formatStatusLabel(availabilityStatus)}.`);
            setLoading(true);
            setReloadKey((k) => k + 1);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to update availability.", "error");
            setLoading(true);
            setReloadKey((k) => k + 1);
        } finally {
            setActionLoadingId(null);
        }
    };

    const handleMultiTeamToggle = async (project, allowMultipleTeams) => {
        try {
            setActionLoadingId(project.id);
            await updateProjectMultiTeam(project.id, allowMultipleTeams);
            showToast(
                allowMultipleTeams
                    ? `Multi-team assignment enabled for "${project.title}".`
                    : `"${project.title}" set to single-team only.`
            );
            setLoading(true);
            setReloadKey((k) => k + 1);
        } catch (err) {
            showToast(
                err.response?.data?.message || err.message || "Unable to update multi-team setting.",
                "error"
            );
        } finally {
            setActionLoadingId(null);
        }
    };

    const handleStatusConfirm = async () => {
        if (!statusAction) return;
        const { project, nextStatus } = statusAction;

        try {
            setActionLoadingId(project.id);
            await updateProjectStatus(project.id, nextStatus);
            showToast(
                nextStatus === "APPROVED"
                    ? `"${project.title}" approved.`
                    : `"${project.title}" rejected.`
            );
            setStatusAction(null);
            setViewingProject(null);
            setLoading(true);
            setReloadKey((k) => k + 1);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to update status.", "error");
        } finally {
            setActionLoadingId(null);
        }
    };

    return (
        <div className="space-y-5">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
                        {contributorTypeParam === "ALUMNI"
                            ? "Alumni Submitted Project Ideas"
                            : "Project Ideas"}
                    </h1>
                    <p className="mt-0.5 text-[13px] text-slate-500">
                        {contributorTypeParam === "ALUMNI"
                            ? "Showing only project proposals submitted by alumni mentors."
                            : isAdminRole(role)
                              ? "Review, approve and manage department project ideas."
                              : "Faculty view · submit, review and manage project proposals."}
                    </p>
                </div>
                {activeTab === "CATALOG" && (
                    <button
                        type="button"
                        onClick={() => {
                            setEditingProject(null);
                            setFormOpen(true);
                        }}
                        className="flex items-center gap-2 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-[13px] font-semibold text-white transition hover:bg-[#172e6e]"
                    >
                        <Plus size={16} />
                        Add Project
                    </button>
                )}
            </div>

            {/* Section Tabs: Department Catalog vs Independent Student Ideas */}
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
                <button
                    type="button"
                    onClick={() => setActiveTab("CATALOG")}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                        activeTab === "CATALOG"
                            ? "bg-[#1E3A8A] text-white shadow-xs"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                >
                    Department Project Catalog
                </button>
                <button
                    type="button"
                    onClick={() => setActiveTab("STUDENT_IDEAS")}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
                        activeTab === "STUDENT_IDEAS"
                            ? "bg-[#1E3A8A] text-white shadow-xs"
                            : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                >
                    Student Submitted Ideas
                </button>
            </div>

            {activeTab === "STUDENT_IDEAS" ? (
                <StudentIdeasModerationTable onToast={showToast} />
            ) : (
                <>
                    {/* Filters + Table + Pagination */}
                    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <div className="p-4">
                            <ProjectFilters
                                filters={{ ...filters, contributor_type: contributorTypeParam }}
                                onFilterChange={handleFilterChange}
                                lookups={lookups}
                                compact={isAdminRole(role)}
                                showApprovalStatus={!isAdminRole(role)}
                                showContributorType={!isAdminRole(role)}
                            />
                        </div>

                        {loading ? (
                            <div className="flex items-center justify-center gap-2 border-t border-slate-100 px-6 py-20 text-slate-500">
                                <Loader2 size={18} className="animate-spin" />
                                <span className="text-[13px]">Loading projects...</span>
                            </div>
                        ) : error ? (
                            <div className="border-t border-slate-100 px-6 py-16 text-center">
                                <FolderOpen size={28} className="mx-auto text-slate-300" />
                                <p className="mt-2 text-[14px] font-semibold text-slate-700">{error}</p>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setLoading(true);
                                        setReloadKey((k) => k + 1);
                                    }}
                                    className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-[#1E3A8A] transition hover:bg-slate-50"
                                >
                                    Retry
                                </button>
                            </div>
                        ) : (
                            <>
                                <ProjectManagementTable
                                    projects={projects}
                                    basePath={basePath}
                                    role={role}
                                    currentUserId={user?.id}
                                    onView={setViewingProject}
                                    onEdit={(project) => {
                                        setEditingProject(project);
                                        setFormOpen(true);
                                    }}
                                    onAvailabilityChange={handleAvailabilityChange}
                                    onMultiTeamToggle={handleMultiTeamToggle}
                                    onApprove={(project) =>
                                        setStatusAction({ project, nextStatus: "APPROVED" })
                                    }
                                    onReject={(project) =>
                                        setStatusAction({ project, nextStatus: "REJECTED" })
                                    }
                                    actionLoadingId={actionLoadingId}
                                />
                                <Pagination pagination={pagination} onPageChange={handlePageChange} />
                            </>
                        )}
                    </div>
                </>
            )}

            {/* Modals & Toast */}
            <ProjectDetailsModal
                open={Boolean(viewingProject)}
                project={viewingProject}
                role={role}
                currentUserId={user?.id}
                onClose={() => setViewingProject(null)}
                onEdit={(project) => {
                    setViewingProject(null);
                    setEditingProject(project);
                    setFormOpen(true);
                }}
                onApprove={(project) =>
                    setStatusAction({ project, nextStatus: "APPROVED" })
                }
                onReject={(project) =>
                    setStatusAction({ project, nextStatus: "REJECTED" })
                }
                actionLoading={actionLoadingId === viewingProject?.id}
            />

            <ProjectFormModal
                open={formOpen}
                project={editingProject}
                lookups={lookups}
                onSubmit={handleFormSubmit}
                onClose={() => {
                    setFormOpen(false);
                    setEditingProject(null);
                }}
                loading={formLoading}
            />

            <ConfirmModal
                open={Boolean(statusAction)}
                title={
                    statusAction?.nextStatus === "APPROVED"
                        ? "Approve project?"
                        : "Reject project?"
                }
                message={
                    statusAction?.nextStatus === "APPROVED"
                        ? `"${statusAction?.project.title}" will become visible to students for selection.`
                        : `"${statusAction?.project.title}" will be marked as rejected and hidden from students.`
                }
                confirmLabel={statusAction?.nextStatus === "APPROVED" ? "Approve" : "Reject"}
                confirmStyle={
                    statusAction?.nextStatus === "APPROVED"
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-red-600 hover:bg-red-700"
                }
                loading={actionLoadingId !== null}
                onConfirm={handleStatusConfirm}
                onCancel={() => setStatusAction(null)}
            />

            <Toast toast={toast} onClose={() => setToast(null)} />
        </div>
    );
}

export default ProjectManagement;
