import {
    TeamServiceError,
    cancelTeamInvitation,
    createStudentTeam,
    getStudentTeamState,
    removeStudentTeamMember,
    respondToTeamInvitation,
    searchCandidateStudents,
    sendTeamInvitation
} from "../services/studentTeamService.js";

const handleTeamError = (res, error, fallback) => {
    if (error instanceof TeamServiceError) {
        return res.status(error.statusCode || 400).json({
            success: false,
            message: error.message
        });
    }
    console.error(`${fallback}:`, error);
    return res.status(500).json({
        success: false,
        message: fallback
    });
};

export const fetchMyTeamState = async (req, res) => {
    try {
        const state = await getStudentTeamState(req.user.id);
        return res.status(200).json({
            success: true,
            ...state
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to load your team dashboard.");
    }
};

export const findCandidateStudents = async (req, res) => {
    try {
        const students = await searchCandidateStudents({
            studentUserId: req.user.id,
            query: req.query.q || ""
        });
        return res.status(200).json({
            success: true,
            students
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to search students.");
    }
};

export const createMyTeam = async (req, res) => {
    try {
        const { teamName, teamCode } = req.body || {};
        const state = await createStudentTeam({
            studentUserId: req.user.id,
            teamName,
            teamCode
        });
        return res.status(201).json({
            success: true,
            message: `Team "${state.team?.teamName}" created. You are now the Team Leader.`,
            ...state
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to create team.");
    }
};

export const inviteStudentToTeam = async (req, res) => {
    try {
        const { identifier, expiryHours } = req.body || {};
        const result = await sendTeamInvitation({
            leaderUserId: req.user.id,
            identifier,
            expiryHours
        });
        const baseMessage = result.emailDelivered
            ? `Invitation emailed and notified to ${result.invitedName} (${result.invitedEmail}).`
            : `Invitation sent to ${result.invitedName} via in-app notification.`;
        return res.status(201).json({
            success: true,
            message: baseMessage,
            warning: result.warning,
            emailDelivered: result.emailDelivered,
            ...result.state
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to send team invitation.");
    }
};

export const respondMyTeamInvitation = async (req, res) => {
    try {
        const invitationId = Number(req.params.id);
        if (!Number.isInteger(invitationId) || invitationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid invitation ID."
            });
        }
        const { action } = req.body || {};
        const result = await respondToTeamInvitation({
            studentUserId: req.user.id,
            invitationId,
            action
        });
        return res.status(200).json({
            success: true,
            message:
                result.action === "ACCEPTED"
                    ? "Invitation accepted! You have joined the team."
                    : "Invitation declined.",
            ...result.state
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to respond to team invitation.");
    }
};

export const cancelSentTeamInvitation = async (req, res) => {
    try {
        const invitationId = Number(req.params.id);
        if (!Number.isInteger(invitationId) || invitationId <= 0) {
            return res.status(400).json({
                success: false,
                message: "Invalid invitation ID."
            });
        }
        const state = await cancelTeamInvitation({
            leaderUserId: req.user.id,
            invitationId
        });
        return res.status(200).json({
            success: true,
            message: "Pending invitation cancelled.",
            ...state
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to cancel invitation.");
    }
};

export const removeMemberFromMyTeam = async (req, res) => {
    try {
        const state = await removeStudentTeamMember({
            leaderUserId: req.user.id,
            memberStudentId: req.params.studentId
        });
        return res.status(200).json({
            success: true,
            message: "Team member removed.",
            ...state
        });
    } catch (error) {
        return handleTeamError(res, error, "Unable to remove team member.");
    }
};
