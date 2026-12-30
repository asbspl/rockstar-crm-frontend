
import { useMemo, useState } from "react";
import {
    ArrowLeft,
    Plus,
    Folder,
    MoreHorizontal,
    Pencil,
    Trash2,
    X,
    Check,
} from "lucide-react";

import "../styles/MyListsPage.css";

type PointStatus = "To Do" | "In Progress" | "Completed";

interface WorkPoint {
    id: number;
    title: string;
    description: string;
    status: PointStatus;
}

interface WorkList {
    id: number;
    name: string;
    description: string;
    points: WorkPoint[];
}

const initialLists: WorkList[] = [
    {
        id: 1,
        name: "Website Development",
        description: "Website project work",
        points: [
            { id: 1, title: "Homepage Design", description: "", status: "Completed" },
            { id: 2, title: "API Integration", description: "", status: "In Progress" },
            { id: 3, title: "Mobile Responsive Design", description: "", status: "To Do" },
            { id: 4, title: "Testing & Bug Fixing", description: "", status: "To Do" },
        ],
    },
    {
        id: 2,
        name: "CRM Development",
        description: "CRM module development",
        points: [
            { id: 5, title: "Task Management", description: "", status: "Completed" },
            { id: 6, title: "Employee Module", description: "", status: "In Progress" },
            { id: 7, title: "Reports Module", description: "", status: "To Do" },
        ],
    },
];

const emptyPoint = {
    title: "",
    description: "",
    status: "To Do" as PointStatus,
};

export default function MyListsPage() {
    const [lists, setLists] = useState<WorkList[]>(initialLists);
    const [selectedListId, setSelectedListId] = useState<number | null>(null);

    const [showListForm, setShowListForm] = useState(false);
    const [showPointForm, setShowPointForm] = useState(false);

    const [editingListId, setEditingListId] = useState<number | null>(null);
    const [editingPointId, setEditingPointId] = useState<number | null>(null);

    const [listName, setListName] = useState("");
    const [listDescription, setListDescription] = useState("");

    const [pointForm, setPointForm] = useState(emptyPoint);
    const [statusFilter, setStatusFilter] = useState("All");

    const selectedList = lists.find(
        (list) => list.id === selectedListId
    );

    const getCounts = (points: WorkPoint[]) => {
        const completed = points.filter(
            (point) => point.status === "Completed"
        ).length;

        const inProgress = points.filter(
            (point) => point.status === "In Progress"
        ).length;

        const todo = points.filter(
            (point) => point.status === "To Do"
        ).length;

        const total = points.length;

        return {
            total,
            completed,
            inProgress,
            todo,
            percentage: total
                ? Math.round((completed / total) * 100)
                : 0,
        };
    };

    const filteredPoints = useMemo(() => {
        if (!selectedList) return [];

        if (statusFilter === "All") {
            return selectedList.points;
        }

        return selectedList.points.filter(
            (point) => point.status === statusFilter
        );
    }, [selectedList, statusFilter]);

    const openCreateList = () => {
        setEditingListId(null);
        setListName("");
        setListDescription("");
        setShowListForm(true);
    };

    const openEditList = (list: WorkList) => {
        setEditingListId(list.id);
        setListName(list.name);
        setListDescription(list.description);
        setShowListForm(true);
    };

    const saveList = () => {
        if (!listName.trim()) return;

        if (editingListId !== null) {
            setLists((previous) =>
                previous.map((list) =>
                    list.id === editingListId
                        ? {
                            ...list,
                            name: listName.trim(),
                            description: listDescription.trim(),
                        }
                        : list
                )
            );
        } else {
            const newList: WorkList = {
                id: Date.now(),
                name: listName.trim(),
                description: listDescription.trim(),
                points: [],
            };

            setLists((previous) => [newList, ...previous]);
        }

        setShowListForm(false);
    };

    const deleteList = (id: number) => {
        if (!window.confirm("Delete this list?")) return;

        setLists((previous) =>
            previous.filter((list) => list.id !== id)
        );

        if (selectedListId === id) {
            setSelectedListId(null);
        }
    };

    const openCreatePoint = () => {
        setEditingPointId(null);
        setPointForm(emptyPoint);
        setShowPointForm(true);
    };

    const openEditPoint = (point: WorkPoint) => {
        setEditingPointId(point.id);
        setPointForm({
            title: point.title,
            description: point.description,
            status: point.status,
        });
        setShowPointForm(true);
    };

    const savePoint = () => {
        if (!selectedList || !pointForm.title.trim()) return;

        setLists((previous) =>
            previous.map((list) => {
                if (list.id !== selectedList.id) return list;

                if (editingPointId !== null) {
                    return {
                        ...list,
                        points: list.points.map((point) =>
                            point.id === editingPointId
                                ? {
                                    ...point,
                                    ...pointForm,
                                    title: pointForm.title.trim(),
                                }
                                : point
                        ),
                    };
                }

                return {
                    ...list,
                    points: [
                        ...list.points,
                        {
                            id: Date.now(),
                            ...pointForm,
                            title: pointForm.title.trim(),
                        },
                    ],
                };
            })
        );

        setShowPointForm(false);
    };

    const deletePoint = (pointId: number) => {
        if (!selectedList) return;
        if (!window.confirm("Delete this point?")) return;

        setLists((previous) =>
            previous.map((list) =>
                list.id === selectedList.id
                    ? {
                        ...list,
                        points: list.points.filter(
                            (point) => point.id !== pointId
                        ),
                    }
                    : list
            )
        );
    };

    const changePointStatus = (
        pointId: number,
        status: PointStatus
    ) => {
        if (!selectedList) return;

        setLists((previous) =>
            previous.map((list) =>
                list.id === selectedList.id
                    ? {
                        ...list,
                        points: list.points.map((point) =>
                            point.id === pointId
                                ? { ...point, status }
                                : point
                        ),
                    }
                    : list
            )
        );
    };

    const statusClass = (status: PointStatus) => {
        if (status === "Completed") return "ml-status-completed";
        if (status === "In Progress") return "ml-status-progress";
        return "ml-status-todo";
    };

    return (
        <div className="my-lists-page">

            {!selectedList ? (
                <>
                    <div className="ml-page-header">
                        <div>
                            <h1>My Lists</h1>
                            <p>Manage your work and organize your points.</p>
                        </div>

                        <button
                            className="ml-primary-btn"
                            onClick={openCreateList}
                        >
                            <Plus size={18} />
                            Create List
                        </button>
                    </div>

                    <div className="ml-list-grid">
                        {lists.map((list) => {
                            const counts = getCounts(list.points);

                            return (
                                <div className="ml-list-card" key={list.id}>
                                    <div className="ml-card-top">
                                        <button
                                            className="ml-folder-button"
                                            onClick={() => {
                                                setSelectedListId(list.id);
                                                setStatusFilter("All");
                                            }}
                                        >
                                            <Folder size={23} />
                                        </button>

                                        <div className="ml-card-actions">
                                            <button
                                                title="Edit list"
                                                onClick={() => openEditList(list)}
                                            >
                                                <Pencil size={16} />
                                            </button>

                                            <button
                                                title="Delete list"
                                                className="ml-delete-icon"
                                                onClick={() => deleteList(list.id)}
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    <button
                                        className="ml-card-content"
                                        onClick={() => {
                                            setSelectedListId(list.id);
                                            setStatusFilter("All");
                                        }}
                                    >
                                        <h3>{list.name}</h3>
                                        <p>{list.description || "No description"}</p>
                                    </button>

                                    <div className="ml-card-progress-info">
                                        <span>{counts.total} Points</span>
                                        <strong>{counts.percentage}% done</strong>
                                    </div>

                                    <div className="ml-progress-track">
                                        <div
                                            className="ml-progress-fill"
                                            style={{
                                                width: `${counts.percentage}%`,
                                            }}
                                        />
                                    </div>

                                    <div className="ml-count-badges">
                                        <span className="ml-count-done">
                                            {counts.completed} Done
                                        </span>
                                        <span className="ml-count-progress">
                                            {counts.inProgress} Progress
                                        </span>
                                        <span className="ml-count-todo">
                                            {counts.todo} Todo
                                        </span>
                                    </div>
                                </div>
                            );
                        })}

                        {lists.length === 0 && (
                            <div className="ml-empty-state">
                                <Folder size={42} />
                                <h3>No lists created</h3>
                                <p>Create your first list to get started.</p>
                                <button
                                    className="ml-primary-btn"
                                    onClick={openCreateList}
                                >
                                    <Plus size={18} />
                                    Create List
                                </button>
                            </div>
                        )}
                    </div>
                </>
            ) : (
                <>
                    <button
                        className="ml-back-button"
                        onClick={() => setSelectedListId(null)}
                    >
                        <ArrowLeft size={18} />
                        Back to My Lists
                    </button>

                    <div className="ml-detail-header">
                        <div>
                            <h1>{selectedList.name}</h1>
                            <p>{selectedList.description}</p>
                        </div>

                        <div className="ml-detail-actions">
                            <button
                                className="ml-secondary-btn"
                                onClick={() => openEditList(selectedList)}
                            >
                                <Pencil size={16} />
                                Edit List
                            </button>

                            <button
                                className="ml-primary-btn"
                                onClick={openCreatePoint}
                            >
                                <Plus size={18} />
                                Add Point
                            </button>
                        </div>
                    </div>

                    {(() => {
                        const counts = getCounts(selectedList.points);

                        return (
                            <>
                                <div className="ml-summary-grid">
                                    <div className="ml-summary-card">
                                        <strong>{counts.total}</strong>
                                        <span>Total Points</span>
                                    </div>

                                    <div className="ml-summary-card">
                                        <strong className="ml-green">
                                            {counts.completed}
                                        </strong>
                                        <span>Completed</span>
                                    </div>

                                    <div className="ml-summary-card">
                                        <strong className="ml-blue">
                                            {counts.inProgress}
                                        </strong>
                                        <span>In Progress</span>
                                    </div>

                                    <div className="ml-summary-card">
                                        <strong>{counts.todo}</strong>
                                        <span>To Do</span>
                                    </div>
                                </div>

                                <div className="ml-overall-progress">
                                    <div className="ml-overall-progress-top">
                                        <strong>Overall Progress</strong>
                                        <strong>{counts.percentage}%</strong>
                                    </div>

                                    <div className="ml-progress-track">
                                        <div
                                            className="ml-progress-fill"
                                            style={{
                                                width: `${counts.percentage}%`,
                                            }}
                                        />
                                    </div>
                                </div>
                            </>
                        );
                    })()}

                    <div className="ml-points-section">
                        <div className="ml-points-header">
                            <div>
                                <h2>Points / Work Items</h2>
                                <p>Manage individual work points in this list.</p>
                            </div>

                            <select
                                value={statusFilter}
                                onChange={(event) =>
                                    setStatusFilter(event.target.value)
                                }
                                className="ml-filter-select"
                            >
                                <option value="All">All Points</option>
                                <option value="To Do">To Do</option>
                                <option value="In Progress">In Progress</option>
                                <option value="Completed">Completed</option>
                            </select>
                        </div>

                        <div className="ml-points-list">
                            {filteredPoints.map((point, index) => (
                                <div className="ml-point-row" key={point.id}>
                                    <div className="ml-point-number">
                                        {index + 1}
                                    </div>

                                    <div className="ml-point-info">
                                        <h3>{point.title}</h3>
                                        {point.description && (
                                            <p>{point.description}</p>
                                        )}
                                    </div>

                                    <select
                                        value={point.status}
                                        className={`ml-status-select ${statusClass(point.status)}`}
                                        onChange={(event) =>
                                            changePointStatus(
                                                point.id,
                                                event.target.value as PointStatus
                                            )
                                        }
                                    >
                                        <option value="To Do">To Do</option>
                                        <option value="In Progress">In Progress</option>
                                        <option value="Completed">Completed</option>
                                    </select>

                                    <div className="ml-point-actions">
                                        <button
                                            title="Edit point"
                                            onClick={() => openEditPoint(point)}
                                        >
                                            <Pencil size={16} />
                                        </button>

                                        <button
                                            title="Delete point"
                                            className="ml-delete-icon"
                                            onClick={() => deletePoint(point.id)}
                                        >
                                            <Trash2 size={16} />
                                        </button>
                                    </div>
                                </div>
                            ))}

                            {filteredPoints.length === 0 && (
                                <div className="ml-empty-points">
                                    <Check size={32} />
                                    <h3>No points found</h3>
                                    <p>Add a point or change the status filter.</p>
                                </div>
                            )}
                        </div>

                        <button
                            className="ml-add-point-button"
                            onClick={openCreatePoint}
                        >
                            <Plus size={18} />
                            Add New Point
                        </button>
                    </div>
                </>
            )}

            {showListForm && (
                <div
                    className="ml-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setShowListForm(false);
                        }
                    }}
                >
                    <div className="ml-modal">
                        <div className="ml-modal-header">
                            <h2>{editingListId ? "Edit List" : "Create List"}</h2>
                            <button onClick={() => setShowListForm(false)}>
                                <X size={20} />
                            </button>
                        </div>

                        <label>List Name *</label>
                        <input
                            value={listName}
                            onChange={(event) => setListName(event.target.value)}
                            placeholder="Enter list name"
                            autoFocus
                        />

                        <label>Description</label>
                        <textarea
                            value={listDescription}
                            onChange={(event) =>
                                setListDescription(event.target.value)
                            }
                            placeholder="Enter description"
                            rows={3}
                        />

                        <div className="ml-modal-footer">
                            <button
                                className="ml-secondary-btn"
                                onClick={() => setShowListForm(false)}
                            >
                                Cancel
                            </button>
                            <button
                                className="ml-primary-btn"
                                onClick={saveList}
                                disabled={!listName.trim()}
                            >
                                Save List
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {showPointForm && (
                <div
                    className="ml-modal-overlay"
                    onMouseDown={(event) => {
                        if (event.target === event.currentTarget) {
                            setShowPointForm(false);
                        }
                    }}
                >
                    <div className="ml-modal">
                        <div className="ml-modal-header">
                            <h2>{editingPointId ? "Edit Point" : "Add New Point"}</h2>
                            <button onClick={() => setShowPointForm(false)}>
                                <X size={20} />
                            </button>
                        </div>

                        <label>Point Name *</label>
                        <input
                            value={pointForm.title}
                            onChange={(event) =>
                                setPointForm({
                                    ...pointForm,
                                    title: event.target.value,
                                })
                            }
                            placeholder="Enter work point name"
                            autoFocus
                        />

                        <label>Description</label>
                        <textarea
                            value={pointForm.description}
                            onChange={(event) =>
                                setPointForm({
                                    ...pointForm,
                                    description: event.target.value,
                                })
                            }
                            placeholder="Enter description"
                            rows={3}
                        />

                        <label>Status</label>
                        <select
                            value={pointForm.status}
                            onChange={(event) =>
                                setPointForm({
                                    ...pointForm,
                                    status: event.target.value as PointStatus,
                                })
                            }
                        >
                            <option value="To Do">To Do</option>
                            <option value="In Progress">In Progress</option>
                            <option value="Completed">Completed</option>
                        </select>

                        <div className="ml-modal-footer">
                            <button
                                className="ml-secondary-btn"
                                onClick={() => setShowPointForm(false)}
                            >
                                Cancel
                            </button>
                            <button
                                className="ml-primary-btn"
                                onClick={savePoint}
                                disabled={!pointForm.title.trim()}
                            >
                                Save Point
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
