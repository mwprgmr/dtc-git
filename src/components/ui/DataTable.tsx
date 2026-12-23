import type { ReactNode } from 'react';
import { EmptyState, ErrorState, SkeletonRows } from './StateViews';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: TableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: ReactNode;
  onRowClick?: (row: T) => void;
}

const ALIGN_CLASSES = {
  left: 'text-left',
  right: 'text-right',
  center: 'text-center',
} as const;

export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading = false,
  error = null,
  onRetry,
  emptyTitle = 'No records available',
  emptyDescription = 'Records stored in Supabase will appear here.',
  emptyAction,
  onRowClick,
}: DataTableProps<T>) {
  if (isLoading) {
    return (
      <div className="overflow-x-auto">
        <div className="border-b border-slate-200 bg-[#F4F6F8] px-5 py-3 flex gap-4">
          {columns.map((col) => (
            <div
              key={col.key}
              className="text-xs font-display font-bold text-[#756E62] flex-1 whitespace-nowrap"
            >
              {col.header}
            </div>
          ))}
        </div>
        <SkeletonRows rows={5} columns={columns.length} />
      </div>
    );
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} />;
  }

  if (data.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  return (
    <div className="overflow-x-auto scrollbar-subtle">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-slate-200 bg-[#F4F6F8]">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`px-5 py-3 text-xs font-display font-bold text-[#756E62] tracking-wide whitespace-nowrap ${ALIGN_CLASSES[col.align ?? 'left']} ${col.className ?? ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {data.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`h-11 text-sm text-[#0B2B48] transition-colors duration-150 ${
                onRowClick ? 'hover:bg-[#F3F1ED]/70 cursor-pointer' : 'hover:bg-[#F4F6F8]/70'
              }`}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`px-5 py-2.5 whitespace-nowrap ${ALIGN_CLASSES[col.align ?? 'left']} ${col.className ?? ''}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
