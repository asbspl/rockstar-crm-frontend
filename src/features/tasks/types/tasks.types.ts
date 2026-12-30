
export type TaskStatus =
    | "To Do"
    | "In Progress"
    | "Completed"
    | "Cancelled"
    | "On Hold";

export type TaskPriority =
    | "Low"
    | "Medium"
    | "High"
    | "Urgent";

export type TaskVisibility = "Team" | "Private";

export type TaskRelatedType = "customer" | "site" | "lead";

export type TaskFrequency = "daily" | "weekly" | "monthly";

export type TaskReminderType =
    | "task_start_today"
    | "1_day_before"
    | "task_due_today"
    | "1_hour_before"
    | "30_minutes_before"
    | "at_due_time";

export type TaskReviewStatus =
    | "pending"
    | "approved"
    | "sent_back";

export type TaskReviewAction = "approved" | "sent_back";


export interface TaskAssignee {
    id?: number;
    task_id?: number;

    employee_id: number;
    employee_name?: string;
    employee_code?: string;

    user_id?: number;

    assigned_by?: number;
    assigned_by_name?: string;
    assigned_at?: string;

    is_active?: boolean;
     is_super_admin?: boolean;
}

export interface TaskSubtask {
    id: number;
    task_id: number;
    title: string;
    description?: string | null;
    sort_order?: number;

    priority: TaskPriority;
    status: TaskStatus;

    is_completed: boolean;
    is_required: boolean;

    completed_by?: number | null;
    completed_at?: string | null;

    created_at?: string;
    updated_at?: string;
}

export interface Task {
    id: number;
    title: string;
    description?: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    visibility: TaskVisibility;

    created_by: number;
    creator_name?: string;

    list_id?: number | null;
    list_name?: string | null;

    start_date?: string | null;
    due_date?: string | null;
    completed_at?: string | null;

    assignees?: TaskAssignee[];
    subtasks?: TaskSubtask[];

    related_type?: TaskRelatedType | null;
    related_id?: number | null;
    related_name?: string | null;

    require_subtasks_completion?: boolean;
    require_completion_remarks?: boolean;
    completion_remarks?: string | null;

    review_status?: TaskReviewStatus | null;
    reviewed_by?: number | null;
    reviewed_at?: string | null;
    review_remarks?: string | null;

    parent_task_id?: number | null;
    recurring_rule_id?: number | null;

    created_at?: string;
    updated_at?: string;
}

export interface CreateTaskPayload {
    title: string;
    description?: string;
    status?: TaskStatus;
    priority?: TaskPriority;
    visibility?: TaskVisibility;

    list_id?: number | null;
    start_date?: string | null;
    due_date?: string | null;

    assignee_ids?: number[];

    related_type?: TaskRelatedType | null;
    related_id?: number | null;

    require_subtasks_completion?: boolean;
    require_completion_remarks?: boolean;

    subtasks?: CreateTaskSubtaskPayload[];
}

export interface UpdateTaskPayload extends Partial<CreateTaskPayload> {
    completion_remarks?: string | null;
}

export interface CreateTaskSubtaskPayload {
    id?: number;
    title: string;
    description?: string;
    priority?: TaskPriority;
    is_required?: boolean;
    sort_order?: number;
}

export interface UpdateTaskSubtaskPayload {
    title?: string;
    description?: string | null;
    priority?: TaskPriority;
    status?: TaskStatus;
    is_completed?: boolean;
    is_required?: boolean;
    sort_order?: number;
}

export interface TaskList {
    id: number;
    name: string;
    description?: string | null;
    owner_user_id: number;
    created_by: number;
    visibility?: TaskVisibility;
    created_at?: string;
    updated_at?: string;
}

export interface CreateTaskListPayload {
    name: string;
    description?: string;
}

export interface TaskListMember {
    id: number;
    list_id: number;
    user_id: number;
    user_name?: string;
    access_level: "view" | "edit" | "admin";
    added_by?: number;
    created_at?: string;
}

export interface TaskComment {
    id: number;
    task_id: number;
    user_id: number;
    user_name?: string;
    comment: string;
    is_edited?: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface TaskAttachment {
    id: number;
    task_id: number;
    comment_id?: number | null;
    uploaded_by: number;
    original_file_name: string;
    stored_file_name: string;
    file_path: string;
    mime_type?: string | null;
    file_size: number;
    created_at?: string;
}

export interface TaskNotification {
    id: number;
    user_id: number;
    task_id?: number | null;
    notification_type: string;
    title: string;
    message: string;
    is_read: boolean;
    read_at?: string | null;
    created_at?: string;
}

export interface TaskActivityLog {
    id: number;
    task_id: number;
    user_id: number;
    user_name?: string;
    action: string;
    field_name?: string | null;
    old_value?: string | null;
    new_value?: string | null;
    description?: string | null;
    metadata?: Record<string, unknown> | null;
    created_at?: string;
}

export interface TaskReminder {
    id: number;
    task_id: number;
    user_id: number;
    reminder_type: TaskReminderType;
    scheduled_at: string;
    sent_at?: string | null;
    is_sent: boolean;
}

export interface TaskRecurringRule {
    id: number;
    frequency: TaskFrequency;
    interval_value: number;
    start_date: string;
    end_date?: string | null;
    weekdays?: number[];
    day_of_month?: number | null;
    next_run_at?: string | null;
    last_run_at?: string | null;
    is_active: boolean;
}

export interface TaskReview {
    id: number;
    task_id: number;
    submitted_by: number;
    reviewed_by?: number | null;
    status: TaskReviewStatus;
    remarks?: string | null;
    submitted_at?: string;
    reviewed_at?: string | null;
}

export interface TaskFilters {
    status?: TaskStatus | "";
    priority?: TaskPriority | "";
    assigned_to?: number;
    created_by?: number;
    employee_id?: number;
    list_id?: number;
    related_type?: TaskRelatedType;
    related_id?: number;
    from_date?: string;
    to_date?: string;
    search?: string;
    page?: number;
    limit?: number;
}

export interface TaskDashboard {
    total_tasks: number;
    pending_tasks: number;
    in_progress_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
    completion_percentage: number;
}

export interface TaskEmployeeReport {
    employee_id: number;
    employee_name: string;
    total_tasks: number;
    pending_tasks: number;
    in_progress_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
    completion_percentage: number;
}

export interface TaskPriorityReport {
    priority: TaskPriority;
    total_tasks: number;
}

export interface TaskCalendarEvent {
    id: number;
    title: string;
    start: string;
    end?: string;
    status: TaskStatus;
    priority: TaskPriority;
    task: Task;
}

export interface TaskApiResponse<T> {
    success: boolean;
    message?: string;
    data: T;
}

export interface PaginatedTasks {
    tasks: Task[];
    total: number;
    page: number;
    limit: number;
}
