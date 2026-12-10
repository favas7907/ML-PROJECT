import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Trash2,
  Download,
  ShieldCheck,
  FolderOpen,
  AudioWaveform,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { AnalysisRecord, ClassificationLabel } from '../types/forensics';
import { downloadAllHistoryCsv } from '../lib/reportExport';
import { AnalysisResultView } from '../components/AnalysisResultView';
import {
  PageHeader,
  PrimaryButton,
  SecondaryButton,
  AnalysisTable,
  EmptyState,
} from '../components/ui/DesignSystem';

const PAGE_SIZE = 10;

interface HistoryPageProps {
  analyses: AnalysisRecord[];
  onRequestDeleteAnalysis: (record: AnalysisRecord) => void;
  onRequestClearHistory: () => void;
  onRecordUpdated: (updated: AnalysisRecord) => void;
  onNavigateAnalyze: () => void;
  onNotify?: (msg: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({
  analyses,
  onRequestDeleteAnalysis,
  onRequestClearHistory,
  onRecordUpdated,
  onNavigateAnalyze,
  onNotify,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [classificationFilter, setClassificationFilter] = useState<
    'all' | ClassificationLabel
  >('all');
  const [sourceFilter, setSourceFilter] = useState<
    'all' | 'upload' | 'live_recording'
  >('all');
  const [dateFilter, setDateFilter] = useState<
    'all' | '24h' | '7d' | '30d'
  >('all');
  const [sortOrder, setSortOrder] = useState<
    'newest' | 'oldest' | 'score_desc' | 'score_asc'
  >('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const [inspectedId, setInspectedId] = useState<string | null>(null);

  const filteredRecords = useMemo(() => {
    let list = [...analyses];
    if (classificationFilter !== 'all') {
      list = list.filter((r) => r.classification === classificationFilter);
    }
    if (sourceFilter !== 'all') {
      list = list.filter((r) => r.source === sourceFilter);
    }
    if (dateFilter !== 'all') {
      const now = Date.now();
      const maxAgeMs =
        dateFilter === '24h'
          ? 24 * 60 * 60 * 1000
          : dateFilter === '7d'
          ? 7 * 24 * 60 * 60 * 1000
          : 30 * 24 * 60 * 60 * 1000;
      list = list.filter(
        (r) => now - new Date(r.created_at).getTime() <= maxAgeMs
      );
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (r) =>
          r.filename.toLowerCase().includes(q) ||
          r.analysis_id.toLowerCase().includes(q) ||
          r.model_name.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => {
      const tA = new Date(a.created_at).getTime();
      const tB = new Date(b.created_at).getTime();
      if (sortOrder === 'oldest') return tA - tB;
      if (sortOrder === 'score_desc') return (b.score ?? -1) - (a.score ?? -1);
      if (sortOrder === 'score_asc') return (a.score ?? 2) - (b.score ?? 2);
      return tB - tA;
    });
    return list;
  }, [
    analyses,
    classificationFilter,
    sourceFilter,
    dateFilter,
    searchQuery,
    sortOrder,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / PAGE_SIZE));

  useEffect(() => {
    setCurrentPage(1);
  }, [classificationFilter, sourceFilter, dateFilter, searchQuery, sortOrder]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedRecords = useMemo(() => {
    const startIdx = (currentPage - 1) * PAGE_SIZE;
    return filteredRecords.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredRecords, currentPage]);

  const inspectedRecord = useMemo(
    () => analyses.find((a) => a.analysis_id === inspectedId) || null,
    [analyses, inspectedId]
  );

  return (
    <div className="space-y-6" data-testid="history-page">
      <PageHeader
        category="User-Scoped Audit Log"
        title="Analysis History"
        description="Search, filter, and inspect completed audio authenticity analyses associated with your account."
        actions={
          analyses.length > 0 && (
            <>
              <SecondaryButton
                size="sm"
                onClick={() => {
                  downloadAllHistoryCsv(filteredRecords);
                  onNotify?.(
                    `Exported ${filteredRecords.length} record(s) to CSV`
                  );
                }}
                icon={<Download className="w-3.5 h-3.5 text-[#60A5FA]" />}
              >
                Export CSV ({filteredRecords.length})
              </SecondaryButton>
              <SecondaryButton
                size="sm"
                tone="danger"
                onClick={onRequestClearHistory}
                data-testid="purge-history-btn"
                icon={<Trash2 className="w-3.5 h-3.5" />}
              >
                Purge Session History
              </SecondaryButton>
            </>
          )
        }
      />

      {/* Search & Filter Toolbar (#111B2B, 12px radius) */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-4 space-y-3.5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Segmented Classification Filter */}
          <div
            className="flex flex-wrap items-center gap-1 bg-[#0D1727] p-1 rounded-[9px] border border-[#26354A]"
            role="group"
            aria-label="Filter by classification"
          >
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'likely_synthetic', label: 'Likely Synthetic' },
                { id: 'likely_genuine', label: 'Likely Genuine' },
                { id: 'inconclusive', label: 'Inconclusive' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setClassificationFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-[7px] transition-colors whitespace-nowrap cursor-pointer ${
                  classificationFilter === tab.id
                    ? 'bg-[#152236] text-[#F1F5F9] border border-[#26354A]'
                    : 'text-[#A3B2C7] hover:text-[#F1F5F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search, Source, Date Range & Sort Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative grow sm:grow-0">
              <Search className="w-3.5 h-3.5 text-[#718198] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search filename or ID..."
                aria-label="Search analysis history"
                className="bg-[#0D1727] border border-[#26354A] rounded-[9px] pl-8 pr-3 py-2 text-xs text-[#F1F5F9] placeholder-[#718198] focus:outline-none focus:border-[#60A5FA] w-full sm:w-52"
              />
            </div>

            <select
              aria-label="Filter by source"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as typeof sourceFilter)
              }
              className="bg-[#0D1727] border border-[#26354A] rounded-[9px] px-3 py-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#60A5FA]"
            >
              <option value="all">All Sources</option>
              <option value="upload">File Upload</option>
              <option value="live_recording">Live Monitor</option>
            </select>

            <select
              aria-label="Filter by date range"
              value={dateFilter}
              onChange={(e) =>
                setDateFilter(e.target.value as typeof dateFilter)
              }
              className="bg-[#0D1727] border border-[#26354A] rounded-[9px] px-3 py-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#60A5FA]"
            >
              <option value="all">All Dates</option>
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
            </select>

            <select
              id="history-sort-select"
              aria-label="Sort records"
              value={sortOrder}
              onChange={(e) =>
                setSortOrder(e.target.value as typeof sortOrder)
              }
              className="bg-[#0D1727] border border-[#26354A] rounded-[9px] px-3 py-2 text-xs text-[#F1F5F9] focus:outline-none focus:border-[#60A5FA]"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="score_desc">Highest Synthetic Score</option>
              <option value="score_asc">Lowest Synthetic Score</option>
            </select>
          </div>
        </div>

        <div className="pt-2.5 border-t border-[#1D2A3C] flex flex-wrap items-center justify-between gap-2 text-xs text-[#A3B2C7]">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#34D399]" />
            <span>
              User-scoped metadata only — raw audio is never retained.
            </span>
          </span>
          <span className="font-mono tabular-nums">
            Showing {paginatedRecords.length} of {filteredRecords.length}{' '}
            filtered ({analyses.length} total)
          </span>
        </div>
      </div>

      {/* Records Table / List or Empty State */}
      <div className="bg-[#111B2B] border border-[#26354A] rounded-[12px] p-5 sm:p-6 space-y-4">
        {filteredRecords.length === 0 ? (
          <EmptyState
            testId="history-empty-state"
            icon={<FolderOpen className="w-5 h-5" />}
            title={
              analyses.length === 0
                ? 'No Stored Analyses in Active Session'
                : 'No Records Match Current Filter'
            }
            description={
              analyses.length === 0
                ? 'Analysis History displays genuine completed inference runs only. Analyze an audio file or run a calibration signal to populate this log.'
                : 'Clear your search query or reset the classification, source, or date filters to view all session records.'
            }
            action={
              analyses.length === 0 ? (
                <PrimaryButton
                  size="sm"
                  onClick={onNavigateAnalyze}
                  icon={<AudioWaveform className="w-3.5 h-3.5" />}
                >
                  Analyze Audio File
                </PrimaryButton>
              ) : (
                <SecondaryButton
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setClassificationFilter('all');
                    setSourceFilter('all');
                    setDateFilter('all');
                  }}
                >
                  Reset Filters
                </SecondaryButton>
              )
            }
          />
        ) : (
          <>
            <AnalysisTable
              records={paginatedRecords}
              selectedId={inspectedId}
              onInspect={(rec) =>
                setInspectedId((prev) =>
                  prev === rec.analysis_id ? null : rec.analysis_id
                )
              }
              onRequestDelete={(rec) => onRequestDeleteAnalysis(rec)}
              onNotify={onNotify}
            />

            {totalPages > 1 && (
              <div
                className="pt-3 border-t border-[#1D2A3C] flex items-center justify-between text-xs text-[#A3B2C7]"
                data-testid="history-pagination"
              >
                <span className="font-mono tabular-nums">
                  Page {currentPage} of {totalPages}
                </span>
                <div className="flex items-center gap-2">
                  <SecondaryButton
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    icon={<ChevronLeft className="w-3.5 h-3.5" />}
                  >
                    Previous
                  </SecondaryButton>
                  <SecondaryButton
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() =>
                      setCurrentPage((p) => Math.min(totalPages, p + 1))
                    }
                    icon={<ChevronRight className="w-3.5 h-3.5" />}
                  >
                    Next
                  </SecondaryButton>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Detailed Forensic Inspection Panel */}
      {inspectedRecord && (
        <AnalysisResultView
          record={inspectedRecord}
          onDelete={() => onRequestDeleteAnalysis(inspectedRecord)}
          onRecordUpdated={onRecordUpdated}
          onNotify={onNotify}
        />
      )}
    </div>
  );
};
