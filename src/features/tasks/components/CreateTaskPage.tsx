import { useEffect, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { useNavigate, useParams, useLocation } from "react-router-dom";

import {
    createTask,
    getTaskById,
    updateTask,
    getTaskEmployeeOptions,
    getTaskAttachments,
    uploadTaskAttachment,
    deleteTaskAttachment,
    createTaskSubtask,
    updateTaskSubtask,
    deleteTaskSubtask,
    type TaskEmployeeOption,
} from "../api/tasks.api";

import { usePermissions } from "../../../hooks/usePermissions";

import type {
    CreateTaskPayload,
    TaskPriority,
    TaskVisibility,
    CreateTaskSubtaskPayload,
    TaskAttachment,
} from "../types/tasks.types";

import "../styles/tasks-common.css";

// Convert API timestamp to datetime-local input format
const toDateTimeLocal = (value: string | null | undefined): string => {
    if (!value) return "";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "";

    const pad = (num: number) => String(num).padStart(2, "0");

    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
        date.getDate()
    )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

// Convert local datetime input to UTC ISO timestamp.
// ISO timestamp will preserve the browser's local timezone conversion.
const toApiTimestamp = (value: string): string | null => {
    if (!value) return null;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        throw new Error("Please enter a valid date and time.");
    }

    return date.toISOString();
};

export default function CreateTaskPage() {
    const navigate = useNavigate();
    const location = useLocation();

    const backPath = location.state?.from || "/tasks";

    const backLabel =
        backPath.includes("team")
            ? "Back to Team Tasks"
            : "Back to My Tasks";
    const { taskId } = useParams();

    const isEditMode = Boolean(taskId);
    const numericTaskId = Number(taskId);

    const { hasPermission } = usePermissions();

    const employeeDropdownRef = useRef<HTMLDivElement>(null);
    const initialSubtaskIdsRef = useRef<number[]>([]);

    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [priority, setPriority] = useState<TaskPriority>("Medium");
    const [visibility, setVisibility] = useState<TaskVisibility>("Team");
    const [startDate, setStartDate] = useState("");
    const [dueDate, setDueDate] = useState("");

    const [employees, setEmployees] = useState<TaskEmployeeOption[]>([]);
    const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<number[]>([]);

    const [subtasks, setSubtasks] = useState<CreateTaskSubtaskPayload[]>([]);
    const [editingSubtaskIndex, setEditingSubtaskIndex] = useState<number | null>(null);

    const [existingAttachments, setExistingAttachments] = useState<TaskAttachment[]>([]);
    const [selectedFiles, setSelectedFiles] = useState<File[]>([]);

    const [employeeSearch, setEmployeeSearch] = useState("");
    const [employeeDropdownOpen, setEmployeeDropdownOpen] = useState(false);

    const [submitting, setSubmitting] = useState(false);
    const [loading, setLoading] = useState(isEditMode);
    const [error, setError] = useState("");

const canCreate = hasPermission("tasks.create");

const canUpdate =
    hasPermission("tasks.update") ||
    hasPermission("tasks.update_assigned");

const canAssign = hasPermission("tasks.assign");

    // LOAD EMPLOYEES
useEffect(() => {
    if (!canAssign) {
        setEmployees([]);
        return;
    }

    const loadEmployees = async () => {
        try {
            const data = await getTaskEmployeeOptions();
            setEmployees(data);
        } catch (err) {
            console.error("Unable to load employees:", err);
        }
    };

    void loadEmployees();
}, [canAssign]);

    // LOAD EXISTING TASK IN EDIT MODE
    useEffect(() => {
        if (!isEditMode) {
            setLoading(false);
            return;
        }

        if (!Number.isInteger(numericTaskId) || numericTaskId <= 0) {
            setError("Invalid task ID.");
            setLoading(false);
            return;
        }

        const loadTask = async () => {
            try {
                setLoading(true);
                setError("");

                const task = await getTaskById(numericTaskId);

                setTitle(task.title || "");
                setDescription(task.description || "");
                setPriority(task.priority || "Medium");
                setVisibility(
                    String(task.visibility).toLowerCase() === "private"
                        ? "Private"
                        : "Team"
                );
setStartDate(toDateTimeLocal(task.start_date));
setDueDate(toDateTimeLocal(task.due_date));

if (String(task.visibility).toLowerCase() === "private") {
    setSelectedAssigneeIds([]);
} else {
    setSelectedAssigneeIds(
        (task.assignees || [])
            .filter((assignee) => assignee.is_active !== false)
            .map((assignee) => Number(assignee.employee_id))
    );
}

                const existingSubtasks = task.subtasks || [];

                initialSubtaskIdsRef.current = existingSubtasks
                    .map((item) => Number(item.id))
                    .filter((id) => Number.isInteger(id) && id > 0);

setSubtasks(
    existingSubtasks.map((item, index) => ({
        id: item.id,
        title: item.title || "",
        is_required: item.is_required ?? false,
        sort_order: item.sort_order ?? index + 1,
    }))
);

                const attachments = await getTaskAttachments(numericTaskId);
                setExistingAttachments(attachments);

            } catch (err: any) {
                setError(
                    err?.response?.data?.message ||
                    err?.message ||
                    "Unable to load task."
                );
            } finally {
                setLoading(false);
            }
        };

        void loadTask();
    }, [isEditMode, numericTaskId]);

    // ADD SUBTASK
    // ADD SUBTASK
    const addSubtask = () => {
        setSubtasks((previous) => {
const newSubtask: CreateTaskSubtaskPayload = {
    title: "",
    is_required: false,
    sort_order: previous.length + 1,
};

            const next = [...previous, newSubtask];

            setEditingSubtaskIndex(next.length - 1);

            return next;
        });
    };

    // UPDATE SUBTASK
    const updateSubtask = (
        index: number,
        field: keyof CreateTaskSubtaskPayload,
        value: string | boolean
    ) => {
        setSubtasks((previous) =>
            previous.map((item, i) =>
                i === index ? { ...item, [field]: value } : item
            )
        );
    };

    // REMOVE SUBTASK
    const removeSubtask = (index: number) => {
        setSubtasks((previous) =>
            previous
                .filter((_, i) => i !== index)
                .map((item, i) => ({
                    ...item,
                    sort_order: i + 1,
                }))
        );

        setEditingSubtaskIndex((current) => {
            if (current === null) return null;
            if (current === index) return null;
            return current > index ? current - 1 : current;
        });
    };

    // SELECT ATTACHMENTS
    const handleFileSelection = (
        event: ChangeEvent<HTMLInputElement>
    ) => {
        const files = Array.from(event.target.files || []);

        const availableSlots =
            4 - existingAttachments.length - selectedFiles.length;

        if (files.length > availableSlots) {
            setError(
                `Maximum 4 attachments allowed. You can add only ${Math.max(
                    0,
                    availableSlots
                )} more file(s).`
            );

            event.target.value = "";
            return;
        }

        setError("");

        setSelectedFiles((previous) => [
            ...previous,
            ...files,
        ]);

        event.target.value = "";
    };

    // REMOVE SELECTED FILE
    const removeSelectedFile = (index: number) => {
        setSelectedFiles((previous) =>
            previous.filter((_, i) => i !== index)
        );
    };

    // DELETE EXISTING ATTACHMENT
    const removeExistingAttachment = async (attachmentId: number) => {
        try {
            setError("");

            await deleteTaskAttachment(attachmentId);

            setExistingAttachments((previous) =>
                previous.filter((item) => item.id !== attachmentId)
            );

        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to delete attachment."
            );
        }
    };

    // CLOSE EMPLOYEE DROPDOWN ON OUTSIDE CLICK
    useEffect(() => {
        const handleOutsideClick = (event: MouseEvent) => {
            if (
                employeeDropdownRef.current &&
                !employeeDropdownRef.current.contains(event.target as Node)
            ) {
                setEmployeeDropdownOpen(false);
            }
        };

        document.addEventListener("mousedown", handleOutsideClick);

        return () => {
            document.removeEventListener("mousedown", handleOutsideClick);
        };
    }, []);

    // SUBMIT TASK
    const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setError("");

        if (!title.trim()) {
            setError("Task title is required.");
            return;
        }

        if (existingAttachments.length + selectedFiles.length > 4) {
            setError("Maximum 4 attachments are allowed per task.");
            return;
        }
        if (subtasks.some((item) => !item.title.trim())) {
            setError("Please enter a title for every subtask or delete the empty subtask.");
            return;
        }
        if (
    (startDate && Number.isNaN(new Date(startDate).getTime())) ||
    (dueDate && Number.isNaN(new Date(dueDate).getTime()))
) {
    setError("Please enter valid Start Date & Time and Due Date & Time.");
    return;
}

if (
    startDate &&
    dueDate &&
    new Date(dueDate).getTime() < new Date(startDate).getTime()
) {
    setError("Due Date & Time cannot be earlier than Start Date & Time.");
    return;
}

        const validSubtasks = subtasks
            .filter((item) => item.title.trim())
            .map((item, index) => ({
                ...item,
                title: item.title.trim(),
                is_required: item.is_required ?? false,
                sort_order: index + 1,
            }));

const payload: CreateTaskPayload = {
    title: title.trim(),
    description: description.trim() || undefined,
    priority,
    visibility,

    start_date: toApiTimestamp(startDate),
    due_date: toApiTimestamp(dueDate),

    ...(visibility === "Private"
        ? { assignee_ids: [] }
        : canAssign
            ? { assignee_ids: selectedAssigneeIds }
            : {}),

    ...(isEditMode
        ? {}
        : {
            subtasks: validSubtasks.map((item) => ({
                title: item.title,
                is_required: item.is_required,
                sort_order: item.sort_order,
            })),
        }),
};

        try {
            setSubmitting(true);

            let savedTaskId = numericTaskId;

            if (isEditMode) {
                // UPDATE MAIN TASK
                await updateTask(numericTaskId, payload);

                // EXISTING SUBTASKS: UPDATE
                const retainedSubtaskIds = validSubtasks
                    .map((item) => Number(item.id))
                    .filter((id) => Number.isInteger(id) && id > 0);

                for (const item of validSubtasks) {
                    if (item.id) {
                        await updateTaskSubtask(
                            numericTaskId,
                            item.id,
        {
    title: item.title,
    sort_order: item.sort_order,
    is_required: item.is_required ?? false,
}
                        );
                    } else {
                        // NEW SUBTASK
                        await createTaskSubtask(
                            numericTaskId,
                            {
                                title: item.title,
                                is_required: item.is_required,
                                sort_order: item.sort_order,
                            }
                        );
                    }
                }

                // DELETE REMOVED EXISTING SUBTASKS
                const deletedSubtaskIds =
                    initialSubtaskIdsRef.current.filter(
                        (id) => !retainedSubtaskIds.includes(id)
                    );

                for (const id of deletedSubtaskIds) {
                    await deleteTaskSubtask(numericTaskId, id);
                }

            } else {
                // CREATE MAIN TASK WITH SUBTASKS
                const createdTask = await createTask(payload);

                savedTaskId = Number(createdTask.id);

                if (!Number.isInteger(savedTaskId) || savedTaskId <= 0) {
                    throw new Error(
                        "Task was created, but task ID was not returned."
                    );
                }
                
            }

            // UPLOAD ATTACHMENTS
            for (const file of selectedFiles) {
                await uploadTaskAttachment(savedTaskId, file);
            }

            navigate(backPath, { replace: true });

        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                `Unable to ${isEditMode ? "update" : "create"} task.`
            );
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return (
            <div className="my-tasks-page">
                <p>Loading task...</p>
            </div>
        );
    }

    if (isEditMode && !canUpdate) {
        return (
            <div className="my-tasks-page">
                <h2>You do not have permission to edit tasks.</h2>
            </div>
        );
    }

    if (!isEditMode && !canCreate) {
        return (
            <div className="my-tasks-page">
                <h2>You do not have permission to create tasks.</h2>
            </div>
        );
    }

    return (
        <div className="my-tasks-page">

            <div className="my-tasks-header d-flex justify-content-between align-items-start">
                <div>
                    <h1>{isEditMode ? "Edit Task" : "Create Task"}</h1>
                    <p>
                        {isEditMode
                            ? "Update task details."
                            : "Create and assign a new task."}
                    </p>
                </div>

                <button
                    type="button"
                    className="my-tasks-create-btn"
                    onClick={() => navigate(backPath)}
                    disabled={submitting}
                >
                    {backLabel}
                </button>
            </div>

            {error && (
                <div className="alert alert-danger" role="alert">
                    {error}
                </div>
            )}

            <form onSubmit={handleSubmit}>

                {/* TASK TITLE */}
                <div className="mb-3">
                    <label htmlFor="task-title">Task Title *</label>
                    <input
                        id="task-title"
                        type="text"
                        className="form-control"
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        maxLength={250}
                        required
                    />
                </div>

                {/* PRIORITY */}
                <div className="mb-3">
                    <label htmlFor="task-priority">Priority</label>
                    <select
                        id="task-priority"
                        className="form-select"
                        value={priority}
                        onChange={(event) =>
                            setPriority(event.target.value as TaskPriority)
                        }
                    >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Urgent">Urgent</option>
                    </select>
                </div>

                {/* VISIBILITY */}
                <div className="mb-3">
                    <label htmlFor="task-visibility">Visibility</label>
                    <select
                        id="task-visibility"
                        className="form-select"
                        value={visibility}
                        onChange={(event) => {
                            const value = event.target.value as TaskVisibility;

                            setVisibility(value);

                            if (value === "Private") {
                                setSelectedAssigneeIds([]);
                                setEmployeeSearch("");
                                setEmployeeDropdownOpen(false);
                            }
                        }}
                    >
                        <option value="Team">Team</option>
                        <option value="Private">Private</option>
                    </select>
                </div>

{/* START DATE & TIME */}
<div className="mb-3">
    <label htmlFor="task-start-date">
        Start Date & Time
    </label>

    <input
        id="task-start-date"
        type="datetime-local"
        className="form-control"
        value={startDate}
        onChange={(event) => setStartDate(event.target.value)}
    />
</div>

{/* DUE DATE & TIME */}
<div className="mb-3">
    <label htmlFor="task-due-date">
        Due Date & Time
    </label>

    <input
        id="task-due-date"
        type="datetime-local"
        className="form-control"
        value={dueDate}
        min={startDate || undefined}
        onChange={(event) => setDueDate(event.target.value)}
    />
</div>

                {/* EMPLOYEE ASSIGNMENT */}
{visibility === "Team" && canAssign && (
                    <div
                        className="mb-3 position-relative"
                        ref={employeeDropdownRef}
                    >
                        <label className="form-label">Assign Employees</label>

                        <input
                            type="text"
                            className="form-control"
                            placeholder="Search employee name..."
                            value={employeeSearch}
                            onFocus={() => setEmployeeDropdownOpen(true)}
                            onChange={(event) => {
                                setEmployeeSearch(event.target.value);
                                setEmployeeDropdownOpen(true);
                            }}
                        />

                        {employeeDropdownOpen && (
                            <div
                                className="border rounded bg-white mt-1"
                                style={{
                                    maxHeight: "220px",
                                    overflowY: "auto",
                                    position: "absolute",
                                    top: "100%",
                                    left: 0,
                                    zIndex: 1000,
                                    width: "100%",
                                }}
                            >
                                {employees
                                    .filter((employee) =>
                                        employee.employee_name.toLowerCase().includes(
                                            employeeSearch.toLowerCase()
                                        ) ||
                                        String(employee.employee_code || "")
                                            .toLowerCase()
                                            .includes(employeeSearch.toLowerCase())
                                    )
                                    .map((employee) => {
                                        const id = Number(employee.id);
                                        const checked = selectedAssigneeIds.includes(id);

                                        return (
                                            <label
                                                key={id}
                                                className="d-flex align-items-center gap-2 px-3 py-2"
                                                style={{
                                                    cursor: "pointer",
                                                    borderBottom: "1px solid #eee",
                                                }}
                                            >
                                                <input
                                                    type="checkbox"
                                                    checked={checked}
                                                    onChange={() => {
                                                        setSelectedAssigneeIds((previous) =>
                                                            checked
                                                                ? previous.filter(
                                                                    (item) => item !== id
                                                                )
                                                                : [...previous, id]
                                                        );
                                                    }}
                                                />

                                                {employee.employee_name}

                                                {employee.employee_code
                                                    ? ` (${employee.employee_code})`
                                                    : ""}
                                            </label>
                                        );
                                    })}

                                {employees.length > 0 &&
                                    !employees.some((employee) =>
                                        employee.employee_name
                                            .toLowerCase()
                                            .includes(employeeSearch.toLowerCase()) ||
                                        String(employee.employee_code || "")
                                            .toLowerCase()
                                            .includes(employeeSearch.toLowerCase())
                                    ) && (
                                        <div className="p-3 text-muted">
                                            No matching employees found.
                                        </div>
                                    )}
                            </div>
                        )}

                        <div className="mt-2 d-flex flex-wrap gap-2">
                            {selectedAssigneeIds.map((id) => {
                                const employee = employees.find(
                                    (item) => Number(item.id) === id
                                );

                                return (
                                    <span
                                        key={id}
                                        className="badge bg-primary p-2"
                                    >
                                        {employee?.employee_name || `Employee ${id}`}

                                        <button
                                            type="button"
                                            className="btn-close btn-close-white ms-2"
                                            style={{ fontSize: "9px" }}
                                            onClick={() =>
                                                setSelectedAssigneeIds((previous) =>
                                                    previous.filter((item) => item !== id)
                                                )
                                            }
                                        />
                                    </span>
                                );
                            })}
                        </div>

                        <button
                            type="button"
                            className="btn btn-sm btn-link px-0"
                            onClick={() => setEmployeeDropdownOpen(false)}
                        >
                            Close list
                        </button>
                    </div>
                )}


                {/* SUBTASK SECTION */}
                <div className="mb-4 mt-4 p-3 border rounded">

                    <div className="d-flex justify-content-between align-items-center mb-3">
                        <h5 className="mb-0">Subtasks</h5>

                        <button
                            type="button"
                            className="btn btn-outline-primary btn-sm"
                            onClick={addSubtask}
                            disabled={submitting}
                        >
                            <i className="bi bi-plus-lg me-1" />
                            Add Subtask
                        </button>
                    </div>

                    {subtasks.length === 0 ? (
                        <div className="text-muted text-center py-3">
                            No subtasks added yet.
                        </div>
                    ) : (
                        subtasks.map((subtask, index) => (
                            <div
                                key={subtask.id ?? `new-${index}`}
                                className="border rounded p-3 mb-2"
                            >
                                <div className="d-flex justify-content-between align-items-center mb-2">

                                    <strong>Subtask {index + 1}</strong>


                                    <div className="d-flex gap-2">

                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-primary"
                                            title="Edit Subtask"
                                            disabled={submitting}
                                            onClick={() =>
                                                setEditingSubtaskIndex(index)
                                            }
                                        >
                                            <i className="bi bi-pencil" />
                                        </button>

                                        <button
                                            type="button"
                                            className="btn btn-sm btn-outline-danger"
                                            title="Delete Subtask"
                                            disabled={submitting}
                                            onClick={() => removeSubtask(index)}
                                        >
                                            <i className="bi bi-trash" />
                                        </button>

                                    </div>
                                </div>

                                {editingSubtaskIndex === index ? (
                                    <input
                                        type="text"
                                        className="form-control"
                                        placeholder="Write subtask here..."
                                        value={subtask.title}
                                        maxLength={250}
                                        disabled={submitting}
                                        autoFocus
                                        onChange={(event) =>
                                            updateSubtask(
                                                index,
                                                "title",
                                                event.target.value
                                            )
                                        }
                                        onBlur={() =>
                                            setEditingSubtaskIndex(null)
                                        }
                                    />
                                ) : (
                                    <div
                                        className="form-control bg-light"
                                        onClick={() =>
                                            setEditingSubtaskIndex(index)
                                        }
                                        style={{ cursor: "text" }}
                                    >
                                        {subtask.title ||
                                            "Click here to write subtask"}
                                    </div>
                                )}

                            </div>
                        ))
                    )}

                    {subtasks.length > 0 && (
                        <small className="text-muted">
                            Total Subtasks: {subtasks.length}
                        </small>
                    )}
                </div>

                {/* NOTES */}
                <div className="mb-4">
                    <label htmlFor="task-notes" className="form-label">
                        Notes
                    </label>

                    <textarea
                        id="task-notes"
                        className="form-control"
                        value={description}
                        onChange={(event) => setDescription(event.target.value)}
                        rows={4}
                        placeholder="Enter task notes..."
                    />
                </div>

                {/* ATTACHMENTS */}
                <div className="mb-4 p-3 border rounded">

                    <h5 className="mb-3">Attachments</h5>

                    {existingAttachments.length > 0 && (
                        <div className="mb-3">
                            <strong>Existing Attachments</strong>

                            {existingAttachments.map((attachment) => (
                                <div
                                    key={attachment.id}
                                    className="d-flex justify-content-between align-items-center border rounded p-2 mt-2"
                                >
                                    <span className="text-break">
                                        <i className="bi bi-paperclip me-2" />
                                        {attachment.original_file_name}
                                    </span>

                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger ms-2"
                                        title="Delete Attachment"
                                        disabled={submitting}
                                        onClick={() =>
                                            removeExistingAttachment(attachment.id)
                                        }
                                    >
                                        <i className="bi bi-trash" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    {selectedFiles.length > 0 && (
                        <div className="mb-3">
                            <strong>New Attachments</strong>

                            {selectedFiles.map((file, index) => (
                                <div
                                    key={`${file.name}-${index}`}
                                    className="d-flex justify-content-between align-items-center border rounded p-2 mt-2"
                                >
                                    <span className="text-break">
                                        <i className="bi bi-file-earmark me-2" />
                                        {file.name}
                                    </span>

                                    <button
                                        type="button"
                                        className="btn btn-sm btn-outline-danger ms-2"
                                        title="Remove File"
                                        disabled={submitting}
                                        onClick={() => removeSelectedFile(index)}
                                    >
                                        <i className="bi bi-x-lg" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    )}

                    <input
                        type="file"
                        className="form-control"
                        multiple
                        disabled={
                            submitting ||
                            existingAttachments.length + selectedFiles.length >= 4
                        }
                        onChange={handleFileSelection}
                    />

                    <small className="text-muted d-block mt-2">
                        Maximum 4 files per task. All file types are allowed.
                    </small>

                    <small className="text-muted d-block">
                        Selected: {existingAttachments.length + selectedFiles.length}/4
                    </small>

                </div>

                {/* SUBMIT BUTTON */}
                <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={submitting}
                >
                    {submitting
                        ? (isEditMode ? "Updating..." : "Creating...")
                        : (isEditMode ? "Update Task" : "Create Task")}
                </button>

                {/* CANCEL BUTTON */}
                <button
                    type="button"
                    className="btn btn-secondary ms-2"
                    onClick={() => navigate(backPath)}
                    disabled={submitting}
                >
                    Cancel
                </button>

            </form>
        </div>
    );
}
