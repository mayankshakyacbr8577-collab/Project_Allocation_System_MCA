import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";

import { useAuth } from "../../context/AuthContext";
import {
    getLookupTags,
    getProjectById,
    selectProjectForStudent,
    updateProject,
    updateProjectStatus,
} from "../../services/projectService";
import { getMyProject } from "../../services/allocationService";
import { getMyProfile } from "../../services/directoryService";
import { emitNotificationsUpdated } from "../../services/studentTeamService";
import { ProjectDetailsCard } from "../../components/project-ideas/ProjectDetailsModal";
import ProjectFormModal from "../../components/project-ideas/ProjectFormModal";
import ConfirmModal from "../../components/project-ideas/ConfirmModal";
import Toast from "../../components/project-ideas/Toast";

function ProjectDetails() {
    const { id } = useParams();
    const navigate = useNavigate();
    const { user } = useAuth();

    const role = user?.role || "STUDENT";
    const basePath = `/${role.toLowerCase()}/projects`;

    const [project, setProject] = useState(null);
    const [lookups, setLookups] = useState({ categories: [], sdgs: [], domains: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [statusAction, setStatusAction] = useState(null);
    const [selectOpen, setSelectOpen] = useState(false);
    const [editOpen, setEditOpen] = useState(false);
    const [formLoading, setFormLoading] = useState(false);
    const [actionLoading, setActionLoading] = useState(false);
    const [toast, setToast] = useState(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [studentBlockInfo, setStudentBlockInfo] = useState({ reason: "", label: "" });
    const [teamSummary, setTeamSummary] = useState(null);

    const showToast = (message, type = "success") => setToast({ message, type });

    useEffect(() => {
        let cancelled = false;

        const load = async () => {
            try {
                const response = await getProjectById(id);
                if (cancelled) return;
                setProject(response.data);
                setError("");
            } catch (err) {
                if (!cancelled) {
                    setError(err.response?.data?.message || err.message || "Unable to load project.");
                }
            } finally {
                if (!cancelled) setLoading(false);
            }
        };

        load();
        if (role === "STUDENT") {
            Promise.all([
                getMyProject().catch(() => ({ allocation: null })),
                getMyProfile().catch(() => ({ profile: null })),
            ]).then(([allocRes, profRes]) => {
                if (cancelled) return;
                const alloc = allocRes?.allocation;
                const prof = profRes?.profile;
                setTeamSummary(
                    prof?.teamId
                        ? { teamName: prof.teamName, isLeader: Boolean(prof.isTeamLeader) }
                        : null
                );
                if (alloc && alloc.status !== "CHANGED") {
                    setStudentBlockInfo({
                        reason: `Already allocated (${alloc.projectCode || alloc.allocationCode})`,
                        label: "Already Allocated",
                    });
                } else if (prof?.teamId && !prof?.isTeamLeader) {
                    setStudentBlockInfo({
                        reason: "Only your team leader can select a project",
                        label: "Leader Only",
                    });
                } else {
                    setStudentBlockInfo({ reason: "", label: "" });
                }
            });
        }
        return () => {
            cancelled = true;
        };
    }, [id, reloadKey, role]);

    useEffect(() => {
        if (role === "ADMIN" || role === "FACULTY") {
            getLookupTags()
                .then((res) => setLookups(res.data || { categories: [], sdgs: [], domains: [] }))
                .catch(() => setLookups({ categories: [], sdgs: [], domains: [] }));
        }
    }, [role]);

    const handleStatusConfirm = async () => {
        if (!statusAction || !project) return;

        try {
            setActionLoading(true);
            await updateProjectStatus(project.id, statusAction);
            showToast(
                statusAction === "APPROVED"
                    ? "Project approved successfully."
                    : "Project rejected successfully."
            );
            setStatusAction(null);
            setReloadKey((k) => k + 1);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to update status.", "error");
        } finally {
            setActionLoading(false);
        }
    };

    const handleSelectConfirm = async () => {
        if (!project) return;

        const isMulti = Boolean(
            project.allow_multiple_teams ?? project.multi_team_eligible
        );
        try {
            setActionLoading(true);
            const response = await selectProjectForStudent(project.id);
            showToast(response.message || "Project selection request submitted.");
            emitNotificationsUpdated();
            setProject((prev) =>
                prev
                    ? { ...prev, availability_status: isMulti ? "AVAILABLE" : "SELECTED" }
                    : prev
            );
            setStudentBlockInfo({
                reason: "Project already selected",
                label: "Already Allocated",
            });
            setSelectOpen(false);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to select project.", "error");
        } finally {
            setActionLoading(false);
        }
    };

    const handleEditSubmit = async (payload) => {
        if (!project) return;

        try {
            setFormLoading(true);
            await updateProject(project.id, payload);
            showToast("Project updated successfully.");
            setEditOpen(false);
            setReloadKey((k) => k + 1);
        } catch (err) {
            showToast(err.response?.data?.message || err.message || "Unable to save project.", "error");
        } finally {
            setFormLoading(false);
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 py-24 text-slate-500 shadow-sm">
                <Loader2 size={18} className="animate-spin" />
                <span className="text-[13px]">Loading project details...</span>
            </div>
        );
    }

    if (
        error ||
        !project ||
        (role === "STUDENT" && project.approval_status !== "APPROVED")
    ) {
        return (
            <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
                <p className="text-[14px] font-semibold text-slate-700">
                    {error || "Project not found."}
                </p>
                <button
                    type="button"
                    onClick={() => navigate(basePath)}
                    className="mt-3 rounded-lg border border-slate-200 px-4 py-2 text-[12.5px] font-semibold text-[#1E3A8A] transition hover:bg-slate-50"
                >
                    Back to projects
                </button>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-4xl">
            <ProjectDetailsCard
                project={project}
                role={role}
                currentUserId={user?.id}
                onClose={() => navigate(basePath)}
                onEdit={() => setEditOpen(true)}
                onApprove={() => setStatusAction("APPROVED")}
                onReject={() => setStatusAction("REJECTED")}
                onSelect={() => setSelectOpen(true)}
                selectDisabled={Boolean(studentBlockInfo.reason)}
                selectLabel={studentBlockInfo.reason ? (studentBlockInfo.label || "Unavailable") : "Select Project"}
                actionLoading={actionLoading}
            />

            <ProjectFormModal
                open={editOpen}
                project={project}
                lookups={lookups}
                onSubmit={handleEditSubmit}
                onClose={() => setEditOpen(false)}
                loading={formLoading}
            />

            <ConfirmModal
                open={Boolean(statusAction)}
                title={statusAction === "APPROVED" ? "Approve project?" : "Reject project?"}
                message={
                    statusAction === "APPROVED"
                        ? `"${project.title}" will become visible to students for selection.`
                        : `"${project.title}" will be marked as rejected and hidden from students.`
                }
                confirmLabel={statusAction === "APPROVED" ? "Approve" : "Reject"}
                confirmStyle={
                    statusAction === "APPROVED"
                        ? "bg-emerald-600 hover:bg-emerald-700"
                        : "bg-red-600 hover:bg-red-700"
                }
                loading={actionLoading}
                onConfirm={handleStatusConfirm}
                onCancel={() => setStatusAction(null)}
            />

            <ConfirmModal
                open={selectOpen}
                title={teamSummary?.isLeader ? "Select project for your team?" : "Select this project?"}
                message={
                    teamSummary?.isLeader
                        ? `You are selecting "${project.title}" (${project.project_code}) as Team Leader of "${teamSummary.teamName}". All accepted team members will be assigned this project.`
                        : `You are about to select "${project.title}" (${project.project_code}). Your selection request will be sent to the allocation module for processing.`
                }
                confirmLabel="Select Project"
                loading={actionLoading}
                onConfirm={handleSelectConfirm}
                onCancel={() => setSelectOpen(false)}
            />

            <Toast toast={toast} onClose={() => setToast(null)} />
        </div>
    );
}

export default ProjectDetails;
