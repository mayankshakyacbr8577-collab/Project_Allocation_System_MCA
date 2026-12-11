import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
    getProjects,
    getLookupTags,
    selectProjectForStudent,
} from "../../services/projectService";
import { getMyProject } from "../../services/allocationService";
import { getMyProfile } from "../../services/directoryService";
import { emitNotificationsUpdated } from "../../services/studentTeamService";
import ProjectFilters from "../../components/project-ideas/ProjectFilters";
import ProjectCard from "../../components/project-ideas/ProjectCard";
import ProjectDetailsModal from "../../components/project-ideas/ProjectDetailsModal";
import ConfirmModal from "../../components/project-ideas/ConfirmModal";
import Pagination from "../../components/project-ideas/Pagination";
import Toast from "../../components/project-ideas/Toast";
import AllocationStatusBadge from "../../components/allocations/AllocationStatusBadge";
import {
    Search,
    FolderOpen,
    Loader2,
    Info,
    CheckCircle2,
    ArrowRight,
    AlertTriangle,
} from "lucide-react";

const EMPTY_FILTERS = {
    search: "",
    category_id: "",
    sdg_id: "",
    domain_id: "",
    difficulty: "",
    contributor_type: "",
};

function StudentMarketplace() {
    const { user } = useAuth();
    const basePath = "/student/projects";

    const [projects, setProjects] = useState([]);
    const [pagination, setPagination] = useState(null);
    const [lookups, setLookups] = useState({ categories: [], sdgs: [], domains: [] });
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [page, setPage] = useState(1);
    const [checkingAllocation, setCheckingAllocation] = useState(true);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    const [viewingProject, setViewingProject] = useState(null);
    const [selectTarget, setSelectTarget] = useState(null);
    const [selectLoading, setSelectLoading] = useState(false);
    const [toast, setToast] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [myAllocation, setMyAllocation] = useState(null);
    const [myProfile, setMyProfile] = useState(null);

    const showToast = (message, type = "success") => setToast({ message, type });

    const hasActiveAllocation = Boolean(
        myAllocation && myAllocation.status !== "CHANGED"
    );

    useEffect(() => {
        let active = true;
        Promise.all([
            getMyProject().catch(() => ({ allocation: null })),
            getMyProfile().catch(() => ({ profile: null })),
            getLookupTags().catch(() => ({ data: { categories: [], sdgs: [], domains: [] } })),
        ]).then(([allocRes, profRes, lookupRes]) => {
            if (!active) return;
            const allocation = allocRes?.allocation || null;
            setMyAllocation(allocation);
            setMyProfile(profRes?.profile || null);
            setLookups(lookupRes?.data || { categories: [], sdgs: [], domains: [] });
            setCheckingAllocation(false);
            if (allocation && allocation.status !== "CHANGED") {
                setLoading(false);
            }
        });
        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        if (checkingAllocation || hasActiveAllocation) return;
        let cancelled = false;

        const load = async () => {
            try {
                // role=STUDENT is enforced server-side too; here it also keeps
                // the mock branch honest about never showing unapproved projects.
                const response = await getProjects({
                    ...filters,
                    page,
                    limit: 9,
                    role: user?.role || "STUDENT",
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
    }, [checkingAllocation, hasActiveAllocation, filters, page, user, reloadKey]);

    const handleFilterChange = (field, value) => {
        setFilters((prev) => ({ ...prev, [field]: value }));
        setPage(1);
        setLoading(true);
    };

    const handlePageChange = (nextPage) => {
        setPage(nextPage);
        setLoading(true);
    };

    const handleSelectConfirm = async () => {
        if (!selectTarget) return;

        const targetId = selectTarget.id;

        try {
            setSelectLoading(true);
            const response = await selectProjectForStudent(targetId);
            showToast(response.message || "Project selection request submitted.");
            emitNotificationsUpdated();
            const freshAllocRes = await getMyProject().catch(() => null);
            setMyAllocation(
                freshAllocRes?.allocation || {
                    ...response.allocation,
                    projectCode: selectTarget.project_code,
                    projectTitle: selectTarget.title,
                }
            );
            setSelectTarget(null);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to select project.", "error");
        } finally {
            setSelectLoading(false);
        }
    };

    const isNonLeaderMember = Boolean(
        myProfile?.teamId && !myProfile?.isTeamLeader
    );
    const selectionBlockReason = isNonLeaderMember
        ? `You belong to team "${myProfile.teamName}". Only your team leader can select a project.`
        : "";
    const selectionBlockLabel = isNonLeaderMember ? "Leader Only" : "";

    return (
        <div className="space-y-5">
            {/* Header */}
            <div>
                <h1 className="text-[22px] font-bold tracking-tight text-slate-900">
                    Browse Project Ideas
                </h1>
                <p className="mt-0.5 text-[13px] text-slate-500">
                    {hasActiveAllocation
                        ? "A project has already been allocated to you."
                        : "Browse approved projects and select one for your allocation."}
                </p>
            </div>

            {checkingAllocation ? (
                <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-24 text-slate-500 shadow-sm">
                    <Loader2 size={18} className="animate-spin" />
                    <span className="text-[13px]">Checking allocation status...</span>
                </div>
            ) : hasActiveAllocation ? (
                <div className="mx-auto max-w-2xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
                    <div className="flex items-start gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EDF3FF] text-[#23418F]">
                            <CheckCircle2 size={24} />
                        </div>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                                <h2 className="text-lg font-bold text-[#0B1B5A]">
                                    Project Already Allocated
                                </h2>
                                <AllocationStatusBadge value={myAllocation.status} />
                            </div>
                            <p className="mt-1 text-sm text-slate-500">
                                You already have an active project allocation, so browsing or selecting other project ideas is disabled.
                            </p>

                            <div className="mt-4 space-y-2 rounded-xl border border-slate-200 bg-[#F7F9FE] p-4 text-sm">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-mono text-xs font-bold text-[#23418F]">
                                        {myAllocation.projectCode || myAllocation.allocationCode}
                                    </span>
                                    {myAllocation.allocationCode && (
                                        <span className="text-xs font-medium text-slate-500">
                                            Allocation ID: {myAllocation.allocationCode}
                                        </span>
                                    )}
                                </div>
                                <p className="font-semibold text-slate-900">
                                    {myAllocation.projectTitle || myAllocation.targetName}
                                </p>
                                <p className="text-xs text-slate-600">
                                    Faculty Mentor:{" "}
                                    <span className="font-semibold text-slate-800">
                                        {myAllocation.facultyName || "No faculty assigned"}
                                    </span>
                                </p>
                            </div>

                            <div className="mt-5 flex flex-wrap gap-3">
                                <Link
                                    to="/student/dashboard"
                                    className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl bg-[#23418F] px-4 text-sm font-semibold text-white transition hover:bg-[#1b3577]"
                                >
                                    <span>View Project Dashboard</span>
                                    <ArrowRight size={15} className="shrink-0" />
                                </Link>
                                <Link
                                    to="/student/concerns"
                                    className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                                >
                                    <AlertTriangle size={15} className="shrink-0" />
                                    <span>Raise Concern</span>
                                </Link>
                            </div>
                        </div>
                    </div>
                </div>
            ) : (
                <>
                    {/* Filters */}
                    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                        <ProjectFilters
                            filters={filters}
                            onFilterChange={handleFilterChange}
                            lookups={lookups}
                            compact
                            showContributorType
                        />
                    </div>

                    {selectionBlockReason && (
                        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-900">
                            <Info size={16} className="mt-0.5 shrink-0 text-amber-700" />
                            <span>{selectionBlockReason}</span>
                        </div>
                    )}

                    {/* Grid */}
                    {loading ? (
                        <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-24 text-slate-500 shadow-sm">
                            <Loader2 size={18} className="animate-spin" />
                            <span className="text-[13px]">Loading projects...</span>
                        </div>
                    ) : error ? (
                        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
                            <FolderOpen size={28} className="mx-auto text-slate-300" />
                            <p className="mt-2 text-[14px] font-semibold text-slate-700">{error}</p>
                            <button
                                type="button"
                                onClick={() => {
                                    setLoading(true);
                                    setReloadKey((k) => k + 1);
                                }}
                                className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-[#23418F] transition hover:bg-slate-50"
                            >
                                Retry
                            </button>
                        </div>
                    ) : projects.length === 0 ? (
                        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-20 text-center shadow-sm">
                            <Search size={28} className="mx-auto text-slate-300" />
                            <p className="mt-2 text-[14px] font-semibold text-slate-700">No projects available</p>
                            <p className="mt-1 text-[12.5px] text-slate-500">
                                No approved projects match your current filters.
                            </p>
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                                {projects.map((project) => (
                                    <ProjectCard
                                        key={project.id}
                                        project={project}
                                        basePath={basePath}
                                        onView={setViewingProject}
                                        onSelect={setSelectTarget}
                                        selectionBlockReason={selectionBlockReason}
                                        selectionBlockLabel={selectionBlockLabel}
                                    />
                                ))}
                            </div>
                            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                                <Pagination pagination={pagination} onPageChange={handlePageChange} />
                            </div>
                        </>
                    )}
                </>
            )}

            {/* Details Modal */}
            <ProjectDetailsModal
                open={Boolean(viewingProject)}
                project={viewingProject}
                role={user?.role || "STUDENT"}
                currentUserId={user?.id}
                onClose={() => setViewingProject(null)}
                onSelect={(project) => {
                    setViewingProject(null);
                    setSelectTarget(project);
                }}
                selectDisabled={Boolean(selectionBlockReason)}
                selectLabel={selectionBlockLabel || "Select Project"}
            />

            {/* Select confirmation */}
            <ConfirmModal
                open={Boolean(selectTarget)}
                title={myProfile?.teamId && myProfile?.isTeamLeader ? "Select project for your team?" : "Select this project?"}
                message={
                    selectTarget
                        ? myProfile?.teamId && myProfile?.isTeamLeader
                            ? `You are selecting "${selectTarget.title}" (${selectTarget.project_code}) as Team Leader of "${myProfile.teamName}". All accepted team members will be assigned this project.`
                            : `You are about to select "${selectTarget.title}" (${selectTarget.project_code}). Your selection request will be sent to the allocation module for processing.`
                        : ""
                }
                confirmLabel="Select Project"
                loading={selectLoading}
                onConfirm={handleSelectConfirm}
                onCancel={() => setSelectTarget(null)}
            />

            <Toast toast={toast} onClose={() => setToast(null)} />
        </div>
    );
}

export default StudentMarketplace;
