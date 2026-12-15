import React from 'react';
import { EmptyState, EmptyStateProps } from './EmptyState';
import { Skeleton } from './Skeleton';

export interface TableColumn<T> {
    key: string;
    header: string;
    align?: 'left' | 'center' | 'right';
    className?: string;
    render: (row: T, index: number) => React.ReactNode;
}

export interface TableProps<T> {
    columns: TableColumn<T>[];
    data: T[];
    keyExtractor: (row: T, index: number) => string | number;
    loading?: boolean;
    loadingRows?: number;
    emptyState?: EmptyStateProps;
    className?: string;
    onRowClick?: (row: T) => void;
}

/**
 * Componente Table padronizado com wrapper responsivo,
 * estado de carregamento (Skeleton) e estado vazio (EmptyState).
 */
export function Table<T>({
    columns,
    data,
    keyExtractor,
    loading = false,
    loadingRows = 5,
    emptyState,
    className = '',
    onRowClick,
}: TableProps<T>) {
    const alignClass = {
        left: 'text-left',
        center: 'text-center',
        right: 'text-right',
    };

    if (loading) {
        return (
            <div className={`bg-white rounded-xl border border-slate-200 p-4 space-y-3 ${className}`} aria-busy="true">
                {Array.from({ length: loadingRows }).map((_, idx) => (
                    <Skeleton key={idx} height="36px" />
                ))}
            </div>
        );
    }

    if (data.length === 0 && emptyState) {
        return <EmptyState {...emptyState} className={className} />;
    }

    return (
        <div className={`table-responsive bg-white rounded-xl border border-slate-200 shadow-xs ${className}`}>
            <table className="w-full text-sm border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                        {columns.map((col) => (
                            <th
                                key={col.key}
                                className={`px-4 py-3 text-micro font-black uppercase tracking-wider text-slate-500 ${alignClass[col.align || 'left']} ${col.className || ''}`}
                            >
                                {col.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                    {data.map((row, rowIndex) => (
                        <tr
                            key={keyExtractor(row, rowIndex)}
                            onClick={onRowClick ? () => onRowClick(row) : undefined}
                            className={onRowClick ? 'hover:bg-slate-50/80 cursor-pointer transition-colors' : 'hover:bg-slate-50/50 transition-colors'}
                        >
                            {columns.map((col) => (
                                <td
                                    key={col.key}
                                    className={`px-4 py-3 text-slate-700 ${alignClass[col.align || 'left']} ${col.className || ''}`}
                                >
                                    {col.render(row, rowIndex)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}
