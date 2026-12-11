import { ChevronLeft, ChevronRight } from "lucide-react";

function Pagination({ pagination, onPageChange }) {
    if (!pagination || !pagination.total) return null;

    const page = Number(pagination.page) || 1;
    const total = Number(pagination.total) || 0;
    const totalPages = Math.max(1, Number(pagination.totalPages) || 1);
    const limit = Number(pagination.limit) || 6;
    const start = (page - 1) * limit + 1;
    const end = Math.min(page * limit, total);

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3.5">
            <p className="text-[12.5px] text-slate-500">
                Showing {start}–{end} of {total} records
            </p>

            <div className="flex items-center gap-1.5">
                <button
                    type="button"
                    onClick={() => onPageChange(page - 1)}
                    disabled={page <= 1}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Previous page"
                >
                    <ChevronLeft size={15} />
                </button>

                {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <button
                        key={p}
                        type="button"
                        onClick={() => onPageChange(p)}
                        className={`h-8 min-w-8 rounded-lg px-2 text-[12px] font-semibold transition ${
                            p === page
                                ? "bg-[#1E3A8A] text-white"
                                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                    >
                        {p}
                    </button>
                ))}

                <button
                    type="button"
                    onClick={() => onPageChange(page + 1)}
                    disabled={page >= totalPages}
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Next page"
                >
                    <ChevronRight size={15} />
                </button>
            </div>
        </div>
    );
}

export default Pagination;
