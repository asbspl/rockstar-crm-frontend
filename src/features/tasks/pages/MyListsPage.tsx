
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    createTaskList,
    getTaskLists,
} from "../api/tasks.api";
import { usePermissions } from "../../../hooks/usePermissions";

import type { TaskList } from "../types/tasks.types";

import "../styles/tasks-common.css";

export default function MyListsPage() {
    const navigate = useNavigate();
    const { hasPermission } = usePermissions(undefined, true);

    const [lists, setLists] = useState<TaskList[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");

    const [showCreateForm, setShowCreateForm] = useState(false);
    const [listName, setListName] = useState("");
    const [listDescription, setListDescription] = useState("");

    const loadLists = useCallback(async () => {
        try {
            setLoading(true);
            setError("");

            const response = await getTaskLists();
            setLists(Array.isArray(response) ? response : []);
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to load task lists."
            );
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadLists();
    }, [loadLists]);

    const handleCreateList = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();

        const name = listName.trim();

        if (!name) {
            setError("Please enter list name.");
            return;
        }

        try {
            setSaving(true);
            setError("");

            const newList = await createTaskList({
                name,
                description: listDescription.trim() || undefined,
            });

            setLists((previous) => [newList, ...previous]);

            setListName("");
            setListDescription("");
            setShowCreateForm(false);
        } catch (err: any) {
            setError(
                err?.response?.data?.message ||
                err?.message ||
                "Unable to create task list."
            );
        } finally {
            setSaving(false);
        }
    };

    const openList = (list: TaskList) => {
        navigate(`/tasks/lists/${list.id}`);
    };

    return (
        <div className="my-lists-page">
            <div className="my-lists-header">
                <div>
                    <h1>My Lists</h1>
                    <p>Organize and manage your tasks using lists.</p>
                </div>

                {hasPermission("tasks.create") && <button
                    type="button"
                    className="my-lists-create-btn"
                    onClick={() => {
                        setError("");
                        setShowCreateForm((previous) => !previous);
                    }}
                >
                    {showCreateForm ? "Cancel" : "+ Create List"}
                </button>}
            </div>

            {error && (
                <div className="my-lists-error" role="alert">
                    {error}
                </div>
            )}

            {showCreateForm && hasPermission("tasks.create") && (
                <form
                    className="my-lists-form"
                    onSubmit={handleCreateList}
                >
                    <h2>Create New List</h2>

                    <div className="my-lists-form-group">
                        <label htmlFor="task-list-name">
                            List Name *
                        </label>

                        <input
                            id="task-list-name"
                            type="text"
                            placeholder="Enter list name"
                            value={listName}
                            maxLength={150}
                            required
                            onChange={(event) =>
                                setListName(event.target.value)
                            }
                        />
                    </div>

                    <div className="my-lists-form-group">
                        <label htmlFor="task-list-description">
                            Description
                        </label>

                        <textarea
                            id="task-list-description"
                            placeholder="Enter description (optional)"
                            value={listDescription}
                            rows={3}
                            onChange={(event) =>
                                setListDescription(event.target.value)
                            }
                        />
                    </div>

                    <div className="my-lists-form-actions">
                        <button
                            type="button"
                            className="my-lists-cancel-btn"
                            disabled={saving}
                            onClick={() => setShowCreateForm(false)}
                        >
                            Cancel
                        </button>

                        <button
                            type="submit"
                            className="my-lists-save-btn"
                            disabled={saving || !listName.trim()}
                        >
                            {saving ? "Creating..." : "Create List"}
                        </button>
                    </div>
                </form>
            )}

            <div className="my-lists-content">
                <div className="my-lists-section-heading">
                    <h2>Your Lists</h2>
                    <span>{lists.length} Lists</span>
                </div>

                {loading ? (
                    <div className="my-lists-loading">
                        Loading lists...
                    </div>
                ) : lists.length === 0 ? (
                    <div className="my-lists-empty">
                        <div className="my-lists-empty-icon">
                            <span className="bi bi-list-task" />
                        </div>

                        <h3>No Lists Found</h3>

                        <p>
                            Create your first list to organize your tasks.
                        </p>

                        {hasPermission("tasks.create") && (
                            <button
                                type="button"
                                onClick={() => setShowCreateForm(true)}
                            >
                                Create Your First List
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="my-lists-grid">
                        {lists.map((list) => (
                            <button
                                type="button"
                                className="my-list-card"
                                key={list.id}
                                onClick={() => openList(list)}
                            >
                                <div className="my-list-card-top">
                                    <div className="my-list-icon">
                                        <span className="bi bi-list-ul" />
                                    </div>

                                    <span className="my-list-arrow bi bi-arrow-up-right" />
                                </div>

                                <h3>{list.name}</h3>

                                <p>
                                    {list.description ||
                                        "No description added."}
                                </p>

                                <div className="my-list-card-footer">
                                    <span>
                                        <span className="bi bi-calendar3" />
                                        {" "}
                                        {list.created_at
                                            ? new Date(
                                                list.created_at
                                            ).toLocaleDateString()
                                            : "Recently created"}
                                    </span>
                                </div>
                            </button>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
