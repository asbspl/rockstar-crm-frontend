
import apiClient from "../../../api/client";

import type {
    Task,
    TaskList,
    TaskNotification,
    TaskFilters,
    TaskDashboard,
    CreateTaskPayload,
    UpdateTaskPayload,
    TaskStatus,
    TaskSubtask,
    TaskComment,
    CreateTaskListPayload,
    CreateTaskSubtaskPayload,
    UpdateTaskSubtaskPayload,
} from "../types/tasks.types";

const BASE_URL = "api/tasks";

const getData = <T>(response: any): T => {
    return response?.data?.data ?? response?.data;
};

// ================================
// TASKS
// ================================

// COMPLETE / REOPEN SUBTASK
export const toggleTaskSubtask = async (
    subtaskId: number,
    is_completed: boolean
): Promise<TaskSubtask> => {
    const response = await apiClient.patch(
        `${BASE_URL}/subtasks/${subtaskId}`,
        {
            is_completed,
        }
    );

    return getData<TaskSubtask>(response);
};

export const getMyTasks = async (
    filters: TaskFilters = {}
): Promise<Task[]> => {
    const response = await apiClient.get(`${BASE_URL}/my`, {
        params: filters,
    });

    return getData<Task[]>(response);
};

export const getTeamTasks = async (
    filters: TaskFilters = {}
): Promise<Task[]> => {
    const response = await apiClient.get(`${BASE_URL}/team`, {
        params: filters,
    });

    return getData<Task[]>(response);
};

export const getTaskReportData = async (
    filters: TaskFilters = {},
): Promise<Task[]> => {
    const response = await apiClient.get(`${BASE_URL}/reports/tasks`, {
        params: {
            ...filters,
            start_date: filters.from_date,
            end_date: filters.to_date,
        },
    });
    return getData<Task[]>(response);
};

export const getTaskById = async (
    taskId: number
): Promise<Task> => {
    const response = await apiClient.get(`${BASE_URL}/${taskId}`);
    return getData<Task>(response);
};

export const createTask = async (
    payload: CreateTaskPayload
): Promise<Task> => {
    const response = await apiClient.post(BASE_URL, payload);
    return getData<Task>(response);
};

export const updateTask = async (
    taskId: number,
    payload: UpdateTaskPayload
): Promise<Task> => {
    const response = await apiClient.put(
        `${BASE_URL}/${taskId}`,
        payload
    );

    return getData<Task>(response);
};

export const deleteTask = async (
    taskId: number
): Promise<any> => {
    const response = await apiClient.delete(
        `${BASE_URL}/${taskId}`
    );

    return response.data;
};

export const updateTaskStatus = async (
    taskId: number,
    status: TaskStatus,
    completion_remarks?: string
): Promise<Task> => {
    const response = await apiClient.patch(
        `${BASE_URL}/${taskId}/status`,
        {
            status,
            completion_remarks,
        }
    );

    return getData<Task>(response);
};

export const assignTask = async (
    taskId: number,
    employeeIds: number[]
): Promise<Task> => {
    const response = await apiClient.post(
        `${BASE_URL}/${taskId}/assignees`,
        {
            employee_ids: employeeIds,
        }
    );

    return getData<Task>(response);
};

// ================================
// SUBTASKS
// ================================

export const getTaskSubtasks = async (
    taskId: number
): Promise<TaskSubtask[]> => {
    const response = await apiClient.get(
        `${BASE_URL}/${taskId}/subtasks`
    );

    return getData<TaskSubtask[]>(response);
};

export const createTaskSubtask = async (
    taskId: number,
    payload: CreateTaskSubtaskPayload
): Promise<TaskSubtask> => {
    const response = await apiClient.post(
        `${BASE_URL}/${taskId}/subtasks`,
        payload
    );

    return getData<TaskSubtask>(response);
};

export const updateTaskSubtask = async (
    taskId: number,
    subtaskId: number,
    payload: UpdateTaskSubtaskPayload
): Promise<TaskSubtask> => {
    const response = await apiClient.put(
        `${BASE_URL}/${taskId}/subtasks/${subtaskId}`,
        payload
    );

    return getData<TaskSubtask>(response);
};

export const deleteTaskSubtask = async (
    taskId: number,
    subtaskId: number
): Promise<void> => {
    await apiClient.delete(
        `${BASE_URL}/${taskId}/subtasks/${subtaskId}`
    );
};

// ================================
// ATTACHMENTS
// ================================

export interface TaskAttachment {
    id: number;
    task_id: number;
    original_file_name: string;
    stored_file_name: string;
    file_path: string;
    mime_type?: string | null;
    file_size?: number;
    uploaded_by?: number;
    created_at?: string;
}

export const getTaskAttachments = async (
    taskId: number
): Promise<TaskAttachment[]> => {
    const response = await apiClient.get(
        `${BASE_URL}/${taskId}/attachments`
    );

    return getData<TaskAttachment[]>(response);
};

export const uploadTaskAttachment = async (
    taskId: number,
    file: File
): Promise<TaskAttachment> => {
    const formData = new FormData();
    formData.append("file", file);

    const response = await apiClient.post(
        `${BASE_URL}/${taskId}/attachments`,
        formData
    );

    return getData<TaskAttachment>(response);
};

export const deleteTaskAttachment = async (
    attachmentId: number
): Promise<void> => {
    await apiClient.delete(
        `${BASE_URL}/attachments/${attachmentId}`
    );
};

// ================================
// COMMENTS
// ================================

export const getTaskComments = async (
    taskId: number
): Promise<TaskComment[]> => {
    const response = await apiClient.get(
        `${BASE_URL}/${taskId}/comments`
    );

    return getData<TaskComment[]>(response);
};

export const addTaskComment = async (
    taskId: number,
    comment: string
): Promise<TaskComment> => {
    const response = await apiClient.post(
        `${BASE_URL}/${taskId}/comments`,
        {
            comment,
        }
    );

    return getData<TaskComment>(response);
};

// ================================
// TASK LISTS
// ================================

export const getTaskLists = async (): Promise<TaskList[]> => {
    const response = await apiClient.get(
        `${BASE_URL}/lists`
    );

    return getData<TaskList[]>(response);
};

export const createTaskList = async (
    payload: CreateTaskListPayload
): Promise<TaskList> => {
    const response = await apiClient.post(
        `${BASE_URL}/lists`,
        payload
    );

    return getData<TaskList>(response);
};

// ================================
// NOTIFICATIONS
// ================================

export const getTaskNotifications = async (): Promise<
    TaskNotification[]
> => {
    const response = await apiClient.get(
        `${BASE_URL}/notifications`
    );

    return getData<TaskNotification[]>(response);
};

export const markTaskNotificationRead = async (
    notificationId: number
): Promise<void> => {
    await apiClient.patch(
        `${BASE_URL}/notifications/${notificationId}/read`
    );
};

// ================================
// DASHBOARD
// ================================

export const getTaskDashboard = async (): Promise<TaskDashboard> => {
    const response = await apiClient.get(
        `${BASE_URL}/dashboard`
    );

    return getData<TaskDashboard>(response);
};

// ================================
// CALENDAR
// ================================

export const getTaskCalendar = async (filters: {
    from_date: string;
    to_date: string;
}): Promise<Task[]> => {
    const response = await apiClient.get(
        `${BASE_URL}/calendar`,
        {
            params: {
                start_date: filters.from_date,
                end_date: filters.to_date,
            },
        }
    );

    return getData<Task[]>(response);
};

export interface TaskEmployeeOption {
    id: number;
    employee_name: string;
    employee_code?: string;
}

export async function getTaskEmployeeOptions(): Promise<TaskEmployeeOption[]> {
    const response = await apiClient.get(`${BASE_URL}/employee-options`);

    const data = response.data?.data ?? response.data;

    if (Array.isArray(data)) {
        return data;
    }

    if (Array.isArray(data?.employees)) {
        return data.employees;
    }

    return [];
}
