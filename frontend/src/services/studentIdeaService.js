import api from "./authService";
import { emitNotificationsUpdated } from "./studentTeamService";

export const getStudentIdeas = async (params = {}) => {
    const response = await api.get("/student-ideas", { params });
    return response.data;
};

export const getStudentIdeaById = async (id) => {
    const response = await api.get(`/student-ideas/${id}`);
    return response.data;
};

export const submitStudentIdea = async (payload) => {
    const response = await api.post("/student-ideas", payload);
    return response.data;
};

export const updateStudentIdea = async (id, payload) => {
    const response = await api.put(`/student-ideas/${id}`, payload);
    return response.data;
};

export const deleteStudentIdea = async (id) => {
    const response = await api.delete(`/student-ideas/${id}`);
    emitNotificationsUpdated();
    return response.data;
};
