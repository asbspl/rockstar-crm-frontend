import {
    useCallback,
    useEffect,
    useMemo,
    useRef,
    useState,
    type FormEvent,
} from "react";

import apiClient from "../../../api/client";
import "./RateMatrixManagementPage.css";

import ManagementLayout from "../../../components/common/ManagementLayout/ManagementLayout";
import ActionButton from "../../../components/common/ActionButton/ActionButton";
import ConfirmDialog from "../../../components/common/ConfirmDialog/ConfirmDialog";

import {
    createRateMatrix,
    deleteRateMatrix,
    getRateMatrix,
    getRateMatrices,
    updateRateMatrix,
    type RateMatrix,
    type RateMatrixInput,
} from "../api/rate-matrix.api";

type Mode = "create" | "edit";

type ClientOption = {
    id: number;
    client_name?: string;
    name?: string;
};

type CustomerOption = {
    id: number;
    customer_name?: string;
    name?: string;
    client_id?: number | string | null;
};

type SiteOption = {
    id: number;
    site_name?: string;
    customer_id?: number | string | null;
    location_id?: number | string | null;
    line_1?: string | null;
    line_2?: string | null;
};

type LocationOption = {
    id: number;
    location_name?: string;
    name?: string;
};

type ProductOption = {
    id: number;
    product_code?: string;
    product_name?: string;
    standard_rate?: number | string;
};

type OptionRow = Record<string, unknown>;

const emptyForm: RateMatrixInput = {
    client_id: 0,
    customer_id: 0,
    site_id: 0,
    location_id: 0,
    product_id: 0,
    rate: 0,
};

function getErrorMessage(
    error: unknown,
    fallback: string
): string {
    const value = error as {
        response?: {
            data?: {
                message?: string;
            };
        };
        message?: string;
    };

    return (
        value.response?.data?.message ||
        value.message ||
        fallback
    );
}

function extractRows(
    value: unknown,
    collectionNames: string[]
): OptionRow[] {
    if (Array.isArray(value)) {
        return value as OptionRow[];
    }

    if (!value || typeof value !== "object") {
        return [];
    }

    const root = value as Record<string, unknown>;
    const payload = root.data ?? root;

    if (Array.isArray(payload)) {
        return payload as OptionRow[];
    }

    if (payload && typeof payload === "object") {
        const data = payload as Record<string, unknown>;

        for (const key of [
            ...collectionNames,
            "rows",
            "items",
            "data",
        ]) {
            if (Array.isArray(data[key])) {
                return data[key] as OptionRow[];
            }
        }
    }

    for (const key of [
        ...collectionNames,
        "rows",
        "items",
    ]) {
        if (Array.isArray(root[key])) {
            return root[key] as OptionRow[];
        }
    }

    return [];
}
async function fetchAllRows(
    endpoint: string,
    collectionName: string
): Promise<OptionRow[]> {
    const limit = 100;

    const firstResponse = await apiClient.get(endpoint, {
        params: {
            page: 1,
            limit,
            search: "",
        },
    });

    const allRows = extractRows(
        firstResponse.data,
        [collectionName]
    );

    const responseData = firstResponse.data as Record<
        string,
        unknown
    >;

    const pagination = responseData.pagination as
        | {
            total?: number;
            totalPages?: number;
        }
        | undefined;

    const total = Number(pagination?.total ?? allRows.length);

    const totalPages = Math.max(
        1,
        Number(
            pagination?.totalPages ||
            Math.ceil(total / limit)
        )
    );

    if (totalPages <= 1) {
        return allRows;
    }

    const remainingPages = await Promise.all(
        Array.from(
            { length: totalPages - 1 },
            (_, index) =>
                apiClient.get(endpoint, {
                    params: {
                        page: index + 2,
                        limit,
                        search: "",
                    },
                })
        )
    );

    for (const response of remainingPages) {
        allRows.push(
            ...extractRows(
                response.data,
                [collectionName]
            )
        );
    }

    return allRows;
}

function optionId(row: OptionRow): number {
    return Number(
        row.id ??
        row.client_id ??
        row.customer_id ??
        row.site_id ??
        row.location_id ??
        row.product_id
    );
}

function getClientName(client: ClientOption): string {
    return (
        client.client_name ||
        client.name ||
        `Client ${client.id}`
    );
}

function getCustomerName(customer: CustomerOption): string {
    return (
        customer.customer_name ||
        customer.name ||
        `Customer ${customer.id}`
    );
}

function getSiteName(site: SiteOption): string {
    return site.site_name || `Site ${site.id}`;
}


function getProductName(product: ProductOption): string {
    return (
        product.product_name ||
        product.product_code ||
        `Product ${product.id}`
    );
}

type SearchDropdownOption = {
    id: number;
    label: string;
};

type SearchableDropdownProps = {
    options: SearchDropdownOption[];
    value: number;
    placeholder: string;
    storageKey: string;
    disabled?: boolean;
    required?: boolean;
    onChange: (id: number) => void;
};

function SearchableDropdown({
    options,
    value,
    placeholder,
    storageKey,
    disabled = false,
    required = false,
    onChange,
}: SearchableDropdownProps) {
    const [open, setOpen] = useState(false);
const [activeIndex, setActiveIndex] = useState(0);
const activeOptionRef = useRef<HTMLButtonElement | null>(null);

    const [search, setSearch] = useState(() => {
    try {
        return sessionStorage.getItem(storageKey) || "";
    } catch {
        return "";
    }
});


useEffect(() => {
    try {
        if (search) {
            sessionStorage.setItem(storageKey, search);
        } else {
            sessionStorage.removeItem(storageKey);
        }
    } catch (error) {
        console.error("Unable to save dropdown search:", error);
    }
}, [search, storageKey]);
const [debouncedSearch, setDebouncedSearch] = useState(() => {
    try {
        return (
            sessionStorage.getItem(storageKey) || ""
        ).trim().toLowerCase();
    } catch {
        return "";
    }
});



    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(search.trim().toLowerCase());
        }, 300);

        return () => clearTimeout(timer);
    }, [search]);

    const filteredOptions = useMemo(() => {
        if (!debouncedSearch) return options;

        return options.filter((option) =>
            option.label.toLowerCase().includes(debouncedSearch)
        );
    }, [options, debouncedSearch]);

    useEffect(() => {
    if (!open) return;

    activeOptionRef.current?.scrollIntoView({
        block: "nearest",
        behavior: "smooth",
    });
}, [activeIndex, open]);

    const selectedOption = options.find(
        (option) => option.id === value
    );

    return (
        <div style={{ position: "relative", width: "100%" }}>
<input
    required={required}
    disabled={disabled}
    autoComplete="off"
    placeholder={placeholder}
    value={open || search ? search : selectedOption?.label || ""}
    onFocus={() => {
        setOpen(true);
    }}
    onChange={(event) => {
        setSearch(event.target.value);
        setActiveIndex(0);
        setOpen(true);
    }}
    onKeyDown={(event) => {
        if (event.key === "ArrowDown") {
            event.preventDefault();

            if (!open) {
                setOpen(true);
                setActiveIndex(0);
                return;
            }

            setActiveIndex((current) =>
                filteredOptions.length === 0
                    ? 0
                    : (current + 1) % filteredOptions.length
            );
        }

        if (event.key === "ArrowUp") {
            event.preventDefault();

            if (!open) {
                setOpen(true);
                setActiveIndex(
                    Math.max(0, filteredOptions.length - 1)
                );
                return;
            }

            setActiveIndex((current) =>
                filteredOptions.length === 0
                    ? 0
                    : (
                        current - 1 + filteredOptions.length
                    ) % filteredOptions.length
            );
        }

        if (event.key === "Enter" && open) {
            event.preventDefault();

            const selectedOption = filteredOptions[activeIndex];

            if (selectedOption) {
                onChange(selectedOption.id);
                setSearch("");
                setDebouncedSearch("");
                setActiveIndex(0);
                setOpen(false);
            }
        }

        if (event.key === "Escape") {
            setOpen(false);
        }
    }}
    onBlur={() => {
        setTimeout(() => setOpen(false), 150);
    }}
/>

            {open && !disabled && (
                <div
                    style={{
                        position: "absolute",
                        top: "calc(100% + 4px)",
                        left: 0,
                        right: 0,
                        maxHeight: 220,
                        overflowY: "auto",
                        background: "#fff",
                        border: "1px solid #cbd5e1",
                        borderRadius: 5,
                        boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
                        zIndex: 1000,
                    }}
                >
                    {filteredOptions.length > 0 ? (
                        filteredOptions.map((option, index) => (
                           <button
    key={option.id}
    ref={index === activeIndex ? activeOptionRef : null}
                                type="button"
                                onMouseDown={(event) =>
                                    event.preventDefault()
                                }
onClick={() => {
    onChange(option.id);
    setSearch("");
    setDebouncedSearch("");
    setActiveIndex(0);
    setOpen(false);
}}
style={{
    display: "block",
    width: "100%",
    padding: "9px 12px",
    border: 0,
    background:
        index === activeIndex
            ? "#dbeafe"
            : option.id === value
                ? "#eff6ff"
                : "#fff",
    textAlign: "left",
    cursor: "pointer",
    fontSize: 13,
    color: "#334155",
}}
                            >
                                {option.label}
                            </button>
                        ))
                    ) : (
                        <div
                            style={{
                                padding: "12px 14px",
                                fontSize: 13,
                                color: "#64748b",
                                textAlign: "center",
                                background: "#f8fafc",
                                borderTop: "1px solid #e2e8f0",
                                fontStyle: "italic",
                            }}
                        >
                            No options found
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

function formatRate(rate: number | string): string {
    const amount = Number(rate);

    return Number.isFinite(amount)
        ? amount.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        })
        : "0.00";
}

export default function RateMatrixManagementPage() {
    const [rateMatrices, setRateMatrices] = useState<RateMatrix[]>(
        []
    );

    const [clients, setClients] = useState<ClientOption[]>([]);
    const [customers, setCustomers] = useState<CustomerOption[]>(
        []
    );
    const [sites, setSites] = useState<SiteOption[]>([]);
    const [,setLocations] = useState<LocationOption[]>(
        []
    );
    const [products, setProducts] = useState<ProductOption[]>([]);

    const [optionsLoading, setOptionsLoading] = useState(true);

const [search, setSearch] = useState(() => {
    try {
        return sessionStorage.getItem(
            "rate_matrix_list_search"
        ) || "";
    } catch {
        return "";
    }
});
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState(10);
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [notice, setNotice] = useState("");

    const [mode, setMode] = useState<Mode | null>(null);
    const [selectedId, setSelectedId] = useState<number | null>(
        null
    );
    const [form, setForm] = useState<RateMatrixInput>({
        ...emptyForm,
    });

    const [rateMatrixToDelete, setRateMatrixToDelete] =
        useState<RateMatrix | null>(null);
    const [deletingId, setDeletingId] = useState<number | null>(
        null
    );

    const loadRateMatrices = useCallback(async () => {
        setLoading(true);
        setError("");

        try {
            const result = await getRateMatrices({
                page,
                limit,
                search,
            });

            setRateMatrices(result.data ?? []);
            setTotal(result.pagination?.total ?? 0);
            setTotalPages(
                Math.max(1, result.pagination?.totalPages ?? 1)
            );
        } catch (err) {
            setError(
                getErrorMessage(
                    err,
                    "Unable to load Rate Matrix records."
                )
            );
        } finally {
            setLoading(false);
        }
    }, [page, limit, search]);

    useEffect(() => {
        void loadRateMatrices();
    }, [loadRateMatrices]);

    useEffect(() => {
        let cancelled = false;

        async function loadOptions() {
            setOptionsLoading(true);

            try {
                const results = await Promise.allSettled([
                    fetchAllRows("api/clients", "clients"),
                    fetchAllRows("api/customers", "customers"),
                    fetchAllRows("api/sites", "sites"),
                    fetchAllRows("api/locations", "locations"),
                    fetchAllRows("api/products", "products"),
                ]);

                if (cancelled) return;

                const [
                    clientResponse,
                    customerResponse,
                    siteResponse,
                    locationResponse,
                    productResponse,
                ] = results;

                if (clientResponse.status === "fulfilled") {
                    const rows = clientResponse.value;

                    setClients(
                        rows
                            .map((row) => ({
                                id: optionId(row),
                                client_name: String(
                                    row.client_name ??
                                    row.name ??
                                    ""
                                ),
                                name: String(row.name ?? ""),
                            }))
                            .filter(
                                (row) =>
                                    Number.isSafeInteger(row.id) &&
                                    row.id > 0
                            )
                    );
                }

                if (customerResponse.status === "fulfilled") {
                    const rows = customerResponse.value;

                    setCustomers(
                        rows
                            .map((row) => ({
                                id: optionId(row),
                                customer_name: String(
                                    row.customer_name ??
                                    row.name ??
                                    ""
                                ),
                                name: String(row.name ?? ""),
                                client_id:
                                    row.client_id == null
                                        ? null
                                        : Number(row.client_id),
                            }))
                            .filter(
                                (row) =>
                                    Number.isSafeInteger(row.id) &&
                                    row.id > 0
                            )
                    );
                }

                if (siteResponse.status === "fulfilled") {
                    const rows = siteResponse.value;

                    setSites(
                        rows
                            .map((row) => ({
                                id: optionId(row),
                                site_name: String(row.site_name ?? ""),
                                customer_id:
                                    row.customer_id == null
                                        ? null
                                        : Number(row.customer_id),
                                location_id:
                                    row.location_id == null
                                        ? null
                                        : Number(row.location_id),
                                line_1: String(row.line_1 ?? ""),
                                line_2: String(row.line_2 ?? ""),
                            }))
                            .filter(
                                (row) =>
                                    Number.isSafeInteger(row.id) &&
                                    row.id > 0
                            )
                    );
                }

                if (locationResponse.status === "fulfilled") {
                    const rows = locationResponse.value;

                    setLocations(
                        rows
                            .map((row) => ({
                                id: optionId(row),
                                location_name: String(
                                    row.location_name ??
                                    row.name ??
                                    ""
                                ),
                                name: String(row.name ?? ""),
                            }))
                            .filter(
                                (row) =>
                                    Number.isSafeInteger(row.id) &&
                                    row.id > 0
                            )
                    );
                }

                if (productResponse.status === "fulfilled") {
                    const rows = productResponse.value;

                    setProducts(
                        rows
                            .map((row) => ({
                                id: optionId(row),
                                product_code: String(
                                    row.product_code ?? ""
                                ),
                                product_name: String(
                                    row.product_name ?? ""
                                ),
                                standard_rate:
                                    row.standard_rate as
                                    | number
                                    | string
                                    | undefined,
                            }))
                            .filter(
                                (row) =>
                                    Number.isSafeInteger(row.id) &&
                                    row.id > 0
                            )
                    );
                }

                const failed = results.some(
                    (result) => result.status === "rejected"
                );

                if (failed) {
                    setError(
                        "Some dropdown data could not be loaded. Check the Clients, Customers, Sites, Locations, and Products APIs."
                    );
                }
            } catch (err) {
                if (!cancelled) {
                    setError(
                        getErrorMessage(
                            err,
                            "Unable to load Rate Matrix dropdowns."
                        )
                    );
                }
            } finally {
                if (!cancelled) {
                    setOptionsLoading(false);
                }
            }
        }

        void loadOptions();

        return () => {
            cancelled = true;
        };
    }, []);
    useEffect(() => {
    try {
        if (search) {
            sessionStorage.setItem(
                "rate_matrix_list_search",
                search
            );
        } else {
            sessionStorage.removeItem(
                "rate_matrix_list_search"
            );
        }
    } catch (error) {
        console.error("Unable to save Rate Matrix search:", error);
    }
}, [search]);

    const filteredCustomers = useMemo(() => {
        if (!form.client_id) return [];

        return customers.filter(
            (customer) =>
                customer.client_id == null ||
                Number(customer.client_id) === form.client_id
        );
    }, [customers, form.client_id]);

    const filteredSites = useMemo(() => {
        if (!form.customer_id) return [];

        return sites.filter(
            (site) =>
                site.customer_id == null ||
                Number(site.customer_id) === form.customer_id
        );
    }, [sites, form.customer_id]);


    const selectedSite = useMemo(() => {
        if (!form.site_id) return null;

        return sites.find(
            (site) => site.id === Number(form.site_id)
        ) ?? null;
    }, [sites, form.site_id]);

    const selectedSiteLocationName = useMemo(() => {
        if (!selectedSite) return "";

        return [
            selectedSite.line_1,
            selectedSite.line_2,
        ]
            .map((value) => value?.trim())
            .filter(Boolean)
            .join(", ");
    }, [selectedSite]);

    const clientDropdownOptions = useMemo(
        () =>
            clients.map((client) => ({
                id: client.id,
                label: getClientName(client),
            })),
        [clients]
    );

    const customerDropdownOptions = useMemo(
        () =>
            filteredCustomers.map((customer) => ({
                id: customer.id,
                label: getCustomerName(customer),
            })),
        [filteredCustomers]
    );

    const siteDropdownOptions = useMemo(
        () =>
            filteredSites.map((site) => ({
                id: site.id,
                label: getSiteName(site),
            })),
        [filteredSites]
    );


    const productDropdownOptions = useMemo(
        () =>
            products.map((product) => ({
                id: product.id,
                label: product.product_code
                    ? `${product.product_code} — ${getProductName(product)}`
                    : getProductName(product),
            })),
        [products]
    );

    const selectedProduct = useMemo(
        () =>
            products.find(
                (product) => product.id === form.product_id
            ),
        [products, form.product_id]
    );

    function setField<K extends keyof RateMatrixInput>(
        key: K,
        value: RateMatrixInput[K]
    ) {
        setForm((current) => ({
            ...current,
            [key]: value,
        }));
    }

    function closeForm() {
        setMode(null);
        setSelectedId(null);
        setForm({ ...emptyForm });
        setError("");
        setNotice("");
    }

    function openCreateForm() {
        setSelectedId(null);
        setForm({ ...emptyForm });
        setError("");
        setNotice("");
        setMode("create");
    }

    async function openEditForm(item: RateMatrix) {
        setError("");
        setNotice("");

        try {
            const full = await getRateMatrix(Number(item.id));

            setSelectedId(Number(full.id));

            setForm({
                client_id: Number(full.client_id),
                customer_id: Number(full.customer_id),
                site_id: Number(full.site_id),
                location_id: Number(full.location_id),
                product_id: Number(full.product_id),
                rate: Number(full.rate),
            });

            setMode("edit");
        } catch (err) {
            setError(
                getErrorMessage(
                    err,
                    "Unable to load Rate Matrix details."
                )
            );
        }
    }

    function handleProductChange(value: string) {
        const productId = Number(value) || 0;

        setField("product_id", productId);

        const product = products.find(
            (item) => item.id === productId
        );

        if (product) {
            setField(
                "rate",
                Number(product.standard_rate ?? 0)
            );
        }
    }

function handleSiteChange(value: string) {
    const siteId = Number(value) || 0;

    const site = sites.find(
        (item) => item.id === siteId
    );

    setForm((current) => ({
        ...current,
        site_id: siteId,
        location_id: Number(site?.location_id) || 0,
    }));
}

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();

        if (!mode) return;

        setError("");
        setNotice("");

        if (!form.client_id) {
            setError("Please select a Client.");
            return;
        }

        if (!form.customer_id) {
            setError("Please select a Customer.");
            return;
        }

        if (!form.site_id) {
            setError("Please select a Customer Site Name.");
            return;
        }
        if (!selectedSiteLocationName.trim()) {
            setError("Selected Customer Site does not have an address.");
            return;
        }

        if (!form.product_id) {
            setError("Please select a Product.");
            return;
        }

        const rate = Number(form.rate);

        if (!Number.isFinite(rate) || rate < 0) {
            setError(
                "Product rate must be a valid non-negative amount."
            );
            return;
        }

        const payload: RateMatrixInput = {
            client_id: Number(form.client_id),
            customer_id: Number(form.customer_id),
            site_id: Number(form.site_id),
            location_id: Number(form.location_id),
            product_id: Number(form.product_id),
            rate: Math.round(rate * 100) / 100,
        };

        setSaving(true);

        try {
            if (mode === "create") {
                await createRateMatrix(payload);
            } else if (selectedId !== null) {
                await updateRateMatrix(selectedId, payload);
            } else {
                throw new Error(
                    "No Rate Matrix record selected for updating."
                );
            }

            const message =
                mode === "create"
                    ? "Rate Matrix added successfully."
                    : "Rate Matrix updated successfully.";

            closeForm();
            await loadRateMatrices();
            setNotice(message);
        } catch (err) {
            setError(
                getErrorMessage(
                    err,
                    "Unable to save Rate Matrix."
                )
            );
        } finally {
            setSaving(false);
        }
    }

    async function removeRateMatrix(item: RateMatrix) {
        setDeletingId(Number(item.id));
        setError("");

        try {
            await deleteRateMatrix(Number(item.id));
            setRateMatrixToDelete(null);

            if (rateMatrices.length === 1 && page > 1) {
                setPage((current) => current - 1);
            } else {
                await loadRateMatrices();
            }

            setNotice("Rate Matrix deleted successfully.");
        } catch (err) {
            setError(
                getErrorMessage(
                    err,
                    "Unable to delete Rate Matrix."
                )
            );
        } finally {
            setDeletingId(null);
        }
    }

    const startIndex = (page - 1) * limit;

    const alert = error ? (
        <div
            className="rate-matrix-alert rate-matrix-alert--error"
            role="alert"
        >
            {error}
        </div>
    ) : notice ? (
        <div
            className="rate-matrix-alert rate-matrix-alert--success"
            role="status"
        >
            {notice}
        </div>
    ) : null;

    return (
        <ManagementLayout
            title="Manage Rate Matrix"
            description="Manage product rates for clients, customers, sites, and locations."
            showForm={mode !== null}
            listTitle="Our Rate Matrix List"
            addButtonText="Add Rate Matrix"
            onAdd={openCreateForm}
            onBack={closeForm}
            formTitle={
                mode === "create"
                    ? "Add New Rate Matrix"
                    : "Update Rate Matrix"
            }
            formAction={mode === "create" ? "create" : "update"}
            error={alert}
            toolbar={
                mode === null ? (
                    <>
                        {/* Show entries */}
                        <div className="management-page__toolbar-group">
                            <label htmlFor="rate-matrix-limit">
                                Show
                            </label>

                            <select
                                id="rate-matrix-limit"
                                value={limit}
                                onChange={(event) => {
                                    setLimit(Number(event.target.value));
                                    setPage(1);
                                }}
                            >
                                {[10, 25, 50, 100].map((number) => (
                                    <option key={number} value={number}>
                                        {number}
                                    </option>
                                ))}
                            </select>

                            <span>entries</span>
                        </div>

                        {/* Search */}
                        <div className="management-page__toolbar-group">
                            <label htmlFor="rate-matrix-search">
                                Search:
                            </label>

                            <input
                                id="rate-matrix-search"
                                type="search"
                                value={search}
                                placeholder="Search Rate Matrix..."
                                onChange={(event) => {
                                    setSearch(event.target.value);
                                    setPage(1);
                                }}
                            />
                        </div>
                    </>
                ) : null
            }
            pagination={
                mode === null ? (
                    <>
                        <span className="management-page__pagination-info">
                            Showing{" "}
                            {total === 0 ? 0 : startIndex + 1} to{" "}
                            {Math.min(startIndex + rateMatrices.length, total)}{" "}
                            of {total} entries
                        </span>

                        <div className="management-page__pagination-controls">
                            <button
                                type="button"
                                disabled={page <= 1 || loading}
                                onClick={() => {
                                    setPage((current) => current - 1);
                                }}
                            >
                                Previous
                            </button>

                            <span>
                                Page {page} of {totalPages}
                            </span>

                            <button
                                type="button"
                                disabled={page >= totalPages || loading}
                                onClick={() => {
                                    setPage((current) => current + 1);
                                }}
                            >
                                Next
                            </button>
                        </div>
                    </>
                ) : null
            }
        >
            {mode === null ? (
                <div className="rate-matrix-table-wrapper">
                    <table className="rate-matrix-table">
                        <thead>
                            <tr>
                                <th>S/N</th>
                                <th>Client</th>
                                <th>Customer Name</th>
                                <th>Customer Site Name</th>
                                <th>Location</th>
                                <th>Product</th>
                                <th>Rate</th>
                                <th>Action</th>
                            </tr>
                        </thead>

                        <tbody>
                            {loading ? (
                                <tr>
                                    <td
                                        colSpan={8}
                                        className="rate-matrix-table-message"
                                    >
                                        Loading Rate Matrix...
                                    </td>
                                </tr>
                            ) : rateMatrices.length === 0 ? (
                                <tr>
                                    <td
                                        colSpan={8}
                                        className="rate-matrix-table-message"
                                    >
                                        No Rate Matrix records found.
                                    </td>
                                </tr>
                            ) : (
                                rateMatrices.map((item, index) => (
                                    <tr key={item.id}>
                                        <td>{startIndex + index + 1}</td>
                                        <td>{item.client_name || "—"}</td>
                                        <td>{item.customer_name || "—"}</td>
                                        <td>
                                            {item.customer_site_name || "—"}
                                        </td>
<td>
    {(() => {
        const site = sites.find(
            (site) => site.id === Number(item.site_id)
        );

        const siteAddress = [
            site?.line_1,
            site?.line_2,
        ]
            .map((value) => value?.trim())
            .filter(Boolean)
            .join(", ");

        return (
            <div className="rate-matrix-address-scroll">
                {siteAddress || item.location_name || "—"}
            </div>
        );
    })()}
</td>
                                        <td>
                                            {item.product_name || "—"}
                                        </td>
                                        <td className="rate-matrix-amount">
                                            {formatRate(item.rate)}
                                        </td>
                                        <td>
                                            <div className="rate-matrix-actions">
                                                <ActionButton
                                                    action="edit"
                                                    type="button"
                                                    title="Edit Rate Matrix"
                                                    onClick={() =>
                                                        void openEditForm(item)
                                                    }
                                                />

                                                <ActionButton
                                                    action="delete"
                                                    type="button"
                                                    title="Delete Rate Matrix"
                                                    disabled={
                                                        deletingId !== null
                                                    }
                                                    onClick={() =>
                                                        setRateMatrixToDelete(
                                                            item
                                                        )
                                                    }
                                                />
                                            </div>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>
            ) : (
                <form
                    className="rate-matrix-form"
                    onSubmit={submit}
                >
                    <fieldset
                        className="rate-matrix-fieldset"
                        disabled={saving || optionsLoading}
                    >
                        <legend>Add New Rate Matrix Form</legend>

                        <p className="rate-matrix-intro">
                            You can add new Rate Matrix from here.
                        </p>

                        <div className="rate-matrix-form-grid">
                            <label className="rate-matrix-form-field">
                                <span>Client Name *</span>

                                <SearchableDropdown
                                    options={clientDropdownOptions}
                                    value={form.client_id}
                                    placeholder={
                                        optionsLoading ? "Loading clients..." : "Select Client"
                                    }
                                    storageKey="rate_matrix_client_search"
                                    required
                                    onChange={(clientId) => {
                                        setForm((current) => ({
                                            ...current,
                                            client_id: clientId,
                                            customer_id: 0,
                                            site_id: 0,
                                            location_id: 0,
                                        }));
                                    }}
                                />
                            </label>

                            <label className="rate-matrix-form-field">
                                <span>Customer Name *</span>

                                <SearchableDropdown
                                    options={customerDropdownOptions}
                                    value={form.customer_id}
                                    placeholder={
                                        !form.client_id
                                            ? "Select Client First"
                                            : "Select Customer"
                                    }
                                    storageKey="rate_matrix_customer_search"
                                    disabled={!form.client_id}
                                    required
                                    onChange={(customerId) => {
                                        setForm((current) => ({
                                            ...current,
                                            customer_id: customerId,
                                            site_id: 0,
                                            location_id: 0,
                                        }));
                                    }}
                                />
                            </label>

                            <label className="rate-matrix-form-field">
                                <span>Customer Site Name *</span>

                                <SearchableDropdown
                                    options={siteDropdownOptions}
                                    value={form.site_id}
                                    placeholder={
                                        !form.customer_id
                                            ? "Select Customer First"
                                            : "Select Site"
                                    }
                                    storageKey="rate_matrix_site_search"
                                    disabled={!form.customer_id}
                                    required
                                    onChange={(siteId) =>
                                        handleSiteChange(String(siteId))
                                    }
                                />
                            </label>

                            <label className="rate-matrix-form-field">
                                <span>Site Address</span>
                                <textarea
                                    value={selectedSiteLocationName}
                                    placeholder={
                                        !form.site_id
                                            ? "Select Customer Site First"
                                            : "Location not available"
                                    }
                                    readOnly
                                    rows={1}
                                />
                            </label>

                            <label className="rate-matrix-form-field">
                                <span>Product *</span>

                                <SearchableDropdown
                                    options={productDropdownOptions}
                                    value={form.product_id}
                                    placeholder="Select Product"
                                    storageKey="rate_matrix_product_search"
                                    required
                                    onChange={(productId) =>
                                        handleProductChange(String(productId))
                                    }
                                />
                            </label>

<label className="rate-matrix-form-field">
    <span>Product Rate ₹ *</span>

    <input
        required
        type="number"
        min={0}
        max={9999999999.99}
        step="0.01"
        placeholder="Enter Product Rate"
        value={form.rate === 0 ? "" : form.rate}
        onChange={(event) =>
            setField(
                "rate",
                event.target.value === ""
                    ? 0
                    : Number(event.target.value)
            )
        }
    />

    {selectedProduct && (
        <small>
            Product standard rate: ₹
            {formatRate(selectedProduct.standard_rate ?? 0)}
        </small>
    )}
</label>
                        </div>
                    </fieldset>

                    <footer className="rate-matrix-form-footer">
                        <button
                            type="submit"
                            className="rate-matrix-primary-button"
                            disabled={saving || optionsLoading}
                        >
                            {saving
                                ? "Saving..."
                                : mode === "create"
                                    ? "Save Rate Matrix"
                                    : "Update Rate Matrix"}
                        </button>

                        <button
                            type="button"
                            className="rate-matrix-secondary-button"
                            disabled={saving}
                            onClick={closeForm}
                        >
                            Cancel
                        </button>
                    </footer>
                </form>
            )}

            <ConfirmDialog
                open={rateMatrixToDelete !== null}
                title="Delete Rate Matrix?"
                message={
                    rateMatrixToDelete
                        ? `Are you sure you want to delete the rate for ${rateMatrixToDelete.product_name} at ${rateMatrixToDelete.customer_site_name}?`
                        : ""
                }
                itemName={
                    rateMatrixToDelete?.product_name ||
                    "this Rate Matrix record"
                }
                confirmText="Delete"
                loading={deletingId !== null}
                onCancel={() => {
                    if (deletingId === null) {
                        setRateMatrixToDelete(null);
                    }
                }}
                onConfirm={() => {
                    if (rateMatrixToDelete) {
                        void removeRateMatrix(rateMatrixToDelete);
                    }
                }}
            />
        </ManagementLayout>
    );
}