'use client';

import { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
    Search,
    CheckCircle2,
    AlertCircle,
    Plus,
    Trash2,
    Download,
    X,
    ChevronLeft,
    ChevronRight,
    Scissors,
    ArrowUpDown,
    Save
} from 'lucide-react';

export interface SplitRowItem {
    studentId?: string;
    studentName: string;
    instructorId?: string;
    instructorName: string;
    amount: number;
}

export interface DepositRecordItem {
    id: string;
    depositDate: string; // ISO string (UTC midnight)
    amount: number;
    description: string;
    matchedStudentName: string | null;
    studentId: string | null;
    instructorId: string | null;
    reconciliationStatus: string;
    isManual: boolean;
    splitJson: string | null;
    billingYear: number | null;
    billingMonth: number | null;
    instructor: { id: string; name: string } | null;
    student: { id: string; name: string } | null;
}

interface Props {
    initialDeposits: DepositRecordItem[];
    instructors: { id: string; name: string }[];
    students: { id: string; name: string }[];
    role: string;
    canEdit?: boolean;
    externalManualTrigger?: number;
}

function toUtcDateStr(isoStr: string): string {
    if (!isoStr) return '';
    return new Date(isoStr).toISOString().slice(0, 10);
}

function toDmyStr(isoStr: string): string {
    const ymd = toUtcDateStr(isoStr);
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-');
    return `${d}/${m}/${y}`;
}

function toUtcYearMonth(isoStr: string): string {
    if (!isoStr) return '';
    return new Date(isoStr).toISOString().slice(0, 7);
}

function parseSplitJson(raw: string | null): SplitRowItem[] {
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

export default function DepositReconciliationTable({
    initialDeposits,
    instructors,
    students,
    role,
    canEdit,
    externalManualTrigger = 0
}: Props) {
    const router = useRouter();
    const canManage = canEdit !== undefined ? canEdit : role === 'OWNER' || role === 'ADMIN';

    const [deposits, setDeposits] = useState<DepositRecordItem[]>(initialDeposits);
    useEffect(() => {
        setDeposits(initialDeposits);
    }, [initialDeposits]);

    const [searchTerm, setSearchTerm] = useState('');
    const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
    const [selectedInstructor, setSelectedInstructor] = useState<string>('ALL');
    const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
    const [startDate, setStartDate] = useState<string>('');
    const [endDate, setEndDate] = useState<string>('');
    const [sortBy, setSortBy] = useState<'date' | 'student' | 'teacher'>('date');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
    const [pageSize, setPageSize] = useState<number>(30);
    const [currentPage, setCurrentPage] = useState<number>(1);

    // Inline row edit state: id -> { studentName, instructorName }
    const [inlineEdits, setInlineEdits] = useState<
        Record<string, { studentName: string; instructorName: string }>
    >({});
    const [savingRowId, setSavingRowId] = useState<string | null>(null);

    // Manual Entry Modal (현금/외부이체 수동 입력 - 단일 & 합산분할)
    const [isManualModalOpen, setIsManualModalOpen] = useState(false);
    const [mDate, setMDate] = useState(() => new Date().toISOString().slice(0, 10));
    const [mAmount, setMAmount] = useState('');
    const [mNotes, setMNotes] = useState('');
    const [mStudentName, setMStudentName] = useState('');
    const [mInstructorName, setMInstructorName] = useState('');
    const [mStatus, setMStatus] = useState('입금확인');
    const [mUseSplit, setMUseSplit] = useState(false);
    const [mSplits, setMSplits] = useState<{ studentName: string; instructorName: string; amount: string }[]>([
        { studentName: '', instructorName: '', amount: '' },
        { studentName: '', instructorName: '', amount: '' }
    ]);
    const [isSavingManual, setIsSavingManual] = useState(false);

    // Split Modal for existing bank row (✂ 합산 분할 매칭)
    const [splitTarget, setSplitTarget] = useState<DepositRecordItem | null>(null);
    const [sSplits, setSSplits] = useState<{ studentName: string; instructorName: string; amount: string }[]>([]);
    const [isSavingSplit, setIsSavingSplit] = useState(false);

    useEffect(() => {
        if (externalManualTrigger > 0) {
            openManualModal();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [externalManualTrigger]);

    const availableMonths = useMemo(() => {
        const set = new Set<string>();
        deposits.forEach((d) => {
            const ym = toUtcYearMonth(d.depositDate);
            if (ym) set.add(ym);
        });
        return Array.from(set).sort((a, b) => b.localeCompare(a));
    }, [deposits]);

    const filteredDeposits = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        const filtered = deposits.filter((item) => {
            const ymd = toUtcDateStr(item.depositDate);
            if (selectedMonth !== 'ALL' && toUtcYearMonth(item.depositDate) !== selectedMonth) {
                return false;
            }
            if (startDate && ymd < startDate) return false;
            if (endDate && ymd > endDate) return false;

            if (selectedInstructor === 'UNASSIGNED') {
                if (item.instructorId !== null) return false;
            } else if (selectedInstructor !== 'ALL') {
                const splitItems = parseSplitJson(item.splitJson);
                const inSplit = splitItems.some((sp) => sp.instructorId === selectedInstructor);
                if (item.instructorId !== selectedInstructor && !inSplit) return false;
            }

            if (selectedStatus !== 'ALL' && item.reconciliationStatus !== selectedStatus) {
                return false;
            }

            if (q) {
                const descMatch = item.description.toLowerCase().includes(q);
                const studentMatch = (item.matchedStudentName || item.student?.name || '')
                    .toLowerCase()
                    .includes(q);
                const instMatch = (item.instructor?.name || '').toLowerCase().includes(q);
                if (!descMatch && !studentMatch && !instMatch) return false;
            }
            return true;
        });

        const dir = sortDir === 'asc' ? 1 : -1;
        return [...filtered].sort((a, b) => {
            if (sortBy === 'date') {
                return a.depositDate.localeCompare(b.depositDate) * dir;
            }
            if (sortBy === 'student') {
                const sa = a.matchedStudentName || a.student?.name || '';
                const sb = b.matchedStudentName || b.student?.name || '';
                return sa.localeCompare(sb, 'ko') * dir;
            }
            const ta = a.instructor?.name || '';
            const tb = b.instructor?.name || '';
            return ta.localeCompare(tb, 'ko') * dir;
        });
    }, [
        deposits,
        selectedMonth,
        startDate,
        endDate,
        selectedInstructor,
        selectedStatus,
        searchTerm,
        sortBy,
        sortDir
    ]);

    const summary = useMemo(() => {
        let confirmedCount = 0;
        let confirmedAmount = 0;
        let unconfirmedCount = 0;
        let unconfirmedAmount = 0;

        filteredDeposits.forEach((d) => {
            if (d.reconciliationStatus === '입금확인') {
                confirmedCount += 1;
                confirmedAmount += d.amount;
            } else {
                unconfirmedCount += 1;
                unconfirmedAmount += d.amount;
            }
        });

        return {
            totalCount: filteredDeposits.length,
            totalAmount: confirmedAmount + unconfirmedAmount,
            confirmedCount,
            confirmedAmount,
            unconfirmedCount,
            unconfirmedAmount
        };
    }, [filteredDeposits]);

    const totalPages = pageSize === 0 ? 1 : Math.max(1, Math.ceil(filteredDeposits.length / pageSize));
    const safePage = Math.min(currentPage, totalPages);
    const paginatedDeposits = useMemo(() => {
        if (pageSize === 0) return filteredDeposits;
        const start = (safePage - 1) * pageSize;
        return filteredDeposits.slice(start, start + pageSize);
    }, [filteredDeposits, pageSize, safePage]);

    const toggleSort = (col: 'date' | 'student' | 'teacher') => {
        if (sortBy === col) {
            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortBy(col);
            setSortDir(col === 'date' ? 'desc' : 'asc');
        }
        setCurrentPage(1);
    };

    const getRowEdit = (item: DepositRecordItem) => {
        return (
            inlineEdits[item.id] || {
                studentName: item.matchedStudentName || item.student?.name || '',
                instructorName: item.instructor?.name || ''
            }
        );
    };

    const handleInlineSave = async (item: DepositRecordItem) => {
        const vals = getRowEdit(item);
        setSavingRowId(item.id);
        try {
            const res = await fetch(`/api/admin/deposits/${item.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    studentName: vals.studentName.trim(),
                    instructorName: vals.instructorName.trim()
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '매칭 저장에 실패했습니다.');

            const updatedItem: DepositRecordItem = {
                ...item,
                ...data.deposit,
                depositDate: new Date(data.deposit.depositDate).toISOString()
            };
            setDeposits((prev) => prev.map((d) => (d.id === item.id ? updatedItem : d)));
            setInlineEdits((prev) => {
                const next = { ...prev };
                delete next[item.id];
                return next;
            });
            router.refresh();
        } catch (err: any) {
            alert(err.message || '매칭 저장 중 오류가 발생했습니다.');
        } finally {
            setSavingRowId(null);
        }
    };

    const openManualModal = () => {
        setMDate(new Date().toISOString().slice(0, 10));
        setMAmount('');
        setMNotes('');
        setMStudentName('');
        setMInstructorName('');
        setMStatus('입금확인');
        setMUseSplit(false);
        setMSplits([
            { studentName: '', instructorName: '', amount: '' },
            { studentName: '', instructorName: '', amount: '' }
        ]);
        setIsManualModalOpen(true);
    };

    const handleSaveManual = async (e: React.FormEvent) => {
        e.preventDefault();
        const totalAmt = Number(String(mAmount).replace(/[^0-9]/g, ''));
        if (!mDate || totalAmt <= 0) {
            alert('입금일자와 입금액을 올바르게 입력해주세요.');
            return;
        }

        setIsSavingManual(true);
        try {
            const payload: any = {
                depositDate: `${mDate}T00:00:00.000Z`,
                amount: totalAmt,
                description: mNotes.trim(),
                isManual: true,
                reconciliationStatus: mStatus
            };

            if (mUseSplit) {
                payload.splits = mSplits
                    .filter((s) => s.studentName.trim() && Number(s.amount.replace(/[^0-9]/g, '')) > 0)
                    .map((s) => ({
                        studentName: s.studentName.trim(),
                        instructorName: s.instructorName.trim(),
                        amount: Number(s.amount.replace(/[^0-9]/g, ''))
                    }));
            } else {
                payload.studentName = mStudentName.trim();
                payload.instructorName = mInstructorName.trim();
            }

            const res = await fetch('/api/admin/deposits', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '등록에 실패했습니다.');

            setIsManualModalOpen(false);
            router.refresh();
        } catch (err: any) {
            alert(err.message || '수동 저장 중 오류가 발생했습니다.');
        } finally {
            setIsSavingManual(false);
        }
    };

    const openSplitModal = (item: DepositRecordItem) => {
        setSplitTarget(item);
        const existingSplits = parseSplitJson(item.splitJson);
        if (existingSplits.length > 0) {
            setSSplits(
                existingSplits.map((sp) => ({
                    studentName: sp.studentName,
                    instructorName: sp.instructorName,
                    amount: String(sp.amount)
                }))
            );
        } else {
            setSSplits([
                {
                    studentName: item.student?.name || '',
                    instructorName: item.instructor?.name || '',
                    amount: ''
                },
                { studentName: '', instructorName: '', amount: '' }
            ]);
        }
    };

    const handleSaveSplit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!splitTarget) return;

        const cleaned = sSplits
            .map((s) => ({
                studentName: s.studentName.trim(),
                instructorName: s.instructorName.trim(),
                amount: Number(String(s.amount).replace(/[^0-9]/g, ''))
            }))
            .filter((s) => s.studentName && s.amount > 0);

        if (cleaned.length === 0) {
            alert('최소 1개 이상의 분할 배정(수강생명 및 금액)을 입력해주세요.');
            return;
        }

        setIsSavingSplit(true);
        try {
            const res = await fetch(`/api/admin/deposits/${splitTarget.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ splits: cleaned })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '분할 저장에 실패했습니다.');

            setSplitTarget(null);
            router.refresh();
        } catch (err: any) {
            alert(err.message || '분할 저장 중 오류가 발생했습니다.');
        } finally {
            setIsSavingSplit(false);
        }
    };

    const handleDelete = async (item: DepositRecordItem) => {
        if (
            !confirm(
                `${toUtcDateStr(item.depositDate)} / ${item.amount.toLocaleString()}₫ 입금 내역을 삭제하시겠습니까?`
            )
        ) {
            return;
        }
        try {
            const res = await fetch(`/api/admin/deposits/${item.id}`, { method: 'DELETE' });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '삭제에 실패했습니다.');

            setDeposits((prev) => prev.filter((d) => d.id !== item.id));
            router.refresh();
        } catch (err: any) {
            alert(err.message || '삭제 중 오류가 발생했습니다.');
        }
    };

    const handleExcelExport = (exportAll: boolean) => {
        const source = exportAll ? deposits : filteredDeposits;
        if (source.length === 0) {
            alert('다운로드할 내역이 없습니다.');
            return;
        }

        const rows = source.map((d) => {
            const sp = parseSplitJson(d.splitJson);
            const teacherStr =
                sp.length > 0
                    ? Array.from(new Set(sp.map((x) => x.instructorName).filter(Boolean))).join(' / ')
                    : d.instructor?.name || '-';
            return {
                '입금일자(DD/MM/YYYY)': toDmyStr(d.depositDate),
                '입금일자(YYYY-MM-DD)': toUtcDateStr(d.depositDate),
                '구분': d.isManual ? '수동 저장' : '은행 엑셀',
                '입금액(VND)': d.amount,
                '통장 적요 / 입금자명': d.description,
                '매칭 수강생': d.matchedStudentName || d.student?.name || '-',
                '담당 강사': teacherStr,
                '대사 결과': d.reconciliationStatus
            };
        });

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'SHB_입금대조목록');
        XLSX.writeFile(
            wb,
            `SHB_입금대조목록_${exportAll ? '전체' : '필터선택'}_${new Date()
                .toISOString()
                .slice(0, 10)}.xlsx`
        );
    };

    // Split live totals calculation
    const mTotalNum = Number(String(mAmount).replace(/[^0-9]/g, '')) || 0;
    const mSplitSum = mSplits.reduce(
        (acc, s) => acc + (Number(String(s.amount).replace(/[^0-9]/g, '')) || 0),
        0
    );
    const mSplitDiff = mTotalNum - mSplitSum;

    const sTotalNum = splitTarget?.amount || 0;
    const sSplitSum = sSplits.reduce(
        (acc, s) => acc + (Number(String(s.amount).replace(/[^0-9]/g, '')) || 0),
        0
    );
    const sSplitDiff = sTotalNum - sSplitSum;

    return (
        <div className="space-y-4 p-4 sm:p-6">
            {/* Shared Datalists for Direct Input Autocomplete */}
            <datalist id="dl_students_list">
                {students.map((st) => (
                    <option key={st.id} value={st.name} />
                ))}
            </datalist>
            <datalist id="dl_instructors_list">
                {instructors.map((inst) => (
                    <option key={inst.id} value={inst.name} />
                ))}
            </datalist>

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                    <div className="text-xs font-medium text-slate-500">전체 검색 건수 / 매칭 성공</div>
                    <div className="mt-1 text-xl font-bold text-slate-900">
                        {summary.totalCount.toLocaleString()}건 /{' '}
                        <span className="text-emerald-700">
                            {summary.confirmedCount.toLocaleString()}건 매칭
                        </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500">
                        검색 총액 {summary.totalAmount.toLocaleString()}₫
                    </div>
                </div>

                <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-4">
                    <div className="text-xs font-medium text-emerald-700">입금확인 합계</div>
                    <div className="mt-1 text-xl font-bold text-emerald-800">
                        {summary.confirmedAmount.toLocaleString()}₫
                    </div>
                    <div className="mt-1 text-xs text-emerald-600">
                        {summary.confirmedCount.toLocaleString()}건 확인됨
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() =>
                        setSelectedStatus(selectedStatus === '미확인' ? 'ALL' : '미확인')
                    }
                    className={`text-left rounded-lg p-4 border transition-all ${
                        selectedStatus === '미확인'
                            ? 'ring-2 ring-amber-500 bg-amber-50 border-amber-300'
                            : 'bg-amber-50/70 border-amber-200 hover:bg-amber-50'
                    }`}
                >
                    <div className="text-xs font-medium text-amber-700">미확인 입금 내역</div>
                    <div className="mt-1 text-xl font-bold text-amber-800">
                        {summary.unconfirmedAmount.toLocaleString()}₫
                    </div>
                    <div className="mt-1 text-xs text-amber-600">
                        {summary.unconfirmedCount.toLocaleString()}건 미확인 (클릭 필터)
                    </div>
                </button>

                <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 flex flex-col justify-between">
                    <div className="text-xs font-medium text-blue-700">엑셀 내보내기 / 수동 입력</div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                        <button
                            type="button"
                            onClick={() => handleExcelExport(false)}
                            className="inline-flex items-center px-2.5 py-1.5 text-xs font-semibold rounded-md text-white bg-emerald-700 hover:bg-emerald-800 shadow-sm gap-1"
                        >
                            <Download className="w-3.5 h-3.5" />
                            검색조건 엑셀
                        </button>
                        <button
                            type="button"
                            onClick={() => handleExcelExport(true)}
                            className="inline-flex items-center px-2.5 py-1.5 text-xs font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-sm gap-1"
                        >
                            전체 엑셀
                        </button>
                        {canManage && (
                            <button
                                type="button"
                                onClick={openManualModal}
                                className="inline-flex items-center px-2.5 py-1.5 text-xs font-semibold rounded-md text-white bg-purple-600 hover:bg-purple-700 shadow-sm gap-1"
                            >
                                <Plus className="w-3.5 h-3.5" />
                                수동 입력
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Filters */}
            <div className="flex flex-col gap-3 bg-slate-50/80 p-3 rounded-lg border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <select
                            value={selectedMonth}
                            onChange={(e) => {
                                setSelectedMonth(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                            <option value="ALL">전체 연월</option>
                            {availableMonths.map((ym) => (
                                <option key={ym} value={ym}>
                                    {ym.replace('-', '년 ')}월
                                </option>
                            ))}
                        </select>

                        <select
                            value={selectedInstructor}
                            onChange={(e) => {
                                setSelectedInstructor(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                            <option value="ALL">전체 담당 강사</option>
                            {instructors.map((inst) => (
                                <option key={inst.id} value={inst.id}>
                                    {inst.name}
                                </option>
                            ))}
                            <option value="UNASSIGNED">미지정 (-)</option>
                        </select>

                        <select
                            value={selectedStatus}
                            onChange={(e) => {
                                setSelectedStatus(e.target.value);
                                setCurrentPage(1);
                            }}
                            className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                            <option value="ALL">전체 대사 결과</option>
                            <option value="입금확인">입금확인</option>
                            <option value="미확인">미확인</option>
                        </select>

                        <div className="inline-flex items-center gap-1 text-xs text-slate-600">
                            <span>기간:</span>
                            <input
                                type="date"
                                value={startDate}
                                onChange={(e) => {
                                    setStartDate(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="border border-slate-300 rounded-md px-2 py-1 text-xs bg-white text-black"
                            />
                            <span>~</span>
                            <input
                                type="date"
                                value={endDate}
                                onChange={(e) => {
                                    setEndDate(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="border border-slate-300 rounded-md px-2 py-1 text-xs bg-white text-black"
                            />
                        </div>

                        <select
                            value={pageSize}
                            onChange={(e) => {
                                setPageSize(Number(e.target.value));
                                setCurrentPage(1);
                            }}
                            className="text-sm border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                            <option value={30}>30건씩</option>
                            <option value={50}>50건씩</option>
                            <option value={100}>100건씩</option>
                            <option value={0}>전체 보기</option>
                        </select>
                    </div>

                    <div className="relative w-full sm:w-72">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Search className="h-4 w-4 text-slate-400" />
                        </div>
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => {
                                setSearchTerm(e.target.value);
                                setCurrentPage(1);
                            }}
                            placeholder="수강생, 통장 적요 / 입금자명 검색..."
                            className="block w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-black placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                    </div>
                </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                                <button
                                    type="button"
                                    onClick={() => toggleSort('date')}
                                    className="inline-flex items-center gap-1 hover:text-blue-700"
                                >
                                    입금일자 <ArrowUpDown className="w-3.5 h-3.5" />
                                </button>
                            </th>
                            <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600 whitespace-nowrap">
                                입금액(VND)
                            </th>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600">
                                통장 적요 / 입금자명
                            </th>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                                <button
                                    type="button"
                                    onClick={() => toggleSort('student')}
                                    className="inline-flex items-center gap-1 hover:text-blue-700"
                                >
                                    매칭 수강생 (직접입력) <ArrowUpDown className="w-3.5 h-3.5" />
                                </button>
                            </th>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                                <button
                                    type="button"
                                    onClick={() => toggleSort('teacher')}
                                    className="inline-flex items-center gap-1 hover:text-blue-700"
                                >
                                    담당 강사 (직접입력) <ArrowUpDown className="w-3.5 h-3.5" />
                                </button>
                            </th>
                            <th className="px-3 py-3 text-center text-xs font-semibold text-slate-600 whitespace-nowrap">
                                대사결과
                            </th>
                            {canManage && (
                                <th className="px-3 py-3 text-center text-xs font-semibold text-slate-600 whitespace-nowrap">
                                    매칭저장 · 합산분할 · 삭제
                                </th>
                            )}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                        {paginatedDeposits.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={canManage ? 7 : 6}
                                    className="px-6 py-10 text-center text-sm text-slate-500"
                                >
                                    조건에 맞는 입금 대사 내역이 없습니다.
                                </td>
                            </tr>
                        ) : (
                            paginatedDeposits.map((item) => {
                                const isConfirmed = item.reconciliationStatus === '입금확인';
                                const splitItems = parseSplitJson(item.splitJson);
                                const isSplitRow = splitItems.length > 0;
                                const rowEdit = getRowEdit(item);

                                return (
                                    <tr
                                        key={item.id}
                                        className={`hover:bg-slate-50 transition-colors ${
                                            item.isManual
                                                ? 'bg-purple-50/30'
                                                : !isConfirmed
                                                  ? 'bg-amber-50/30'
                                                  : ''
                                        }`}
                                    >
                                        <td className="px-3 py-3 whitespace-nowrap text-xs sm:text-sm font-mono text-slate-700">
                                            <div>{toUtcDateStr(item.depositDate)}</div>
                                            <div className="text-[10px] text-slate-400">
                                                ({toDmyStr(item.depositDate)})
                                            </div>
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap text-sm font-bold text-right text-blue-950">
                                            {item.amount.toLocaleString()}₫
                                            {item.isManual && (
                                                <div className="mt-0.5">
                                                    <span className="inline-block px-1.5 py-0.5 text-[10px] font-semibold rounded bg-purple-100 text-purple-800 border border-purple-200">
                                                        수동 저장
                                                    </span>
                                                </div>
                                            )}
                                        </td>

                                        <td className="px-3 py-3 text-xs sm:text-sm text-slate-700 max-w-md break-words">
                                            {item.description || '-'}
                                        </td>

                                        {/* 매칭 수강생 (인라인 입력 or 분할 표시) */}
                                        <td className="px-3 py-3 whitespace-nowrap text-sm">
                                            {isSplitRow ? (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-900 border border-amber-300">
                                                    합산 분할 매칭 ({splitItems.length}건)
                                                </span>
                                            ) : canManage ? (
                                                <div className="flex items-center gap-1.5">
                                                    <input
                                                        type="text"
                                                        list="dl_students_list"
                                                        value={rowEdit.studentName}
                                                        onChange={(e) =>
                                                            setInlineEdits((prev) => ({
                                                                ...prev,
                                                                [item.id]: {
                                                                    ...rowEdit,
                                                                    studentName: e.target.value
                                                                }
                                                            }))
                                                        }
                                                        placeholder="수강생명 입력"
                                                        className="w-32 px-2 py-1 text-xs font-semibold border border-slate-300 rounded bg-white text-black focus:ring-1 focus:ring-blue-500"
                                                    />
                                                    {item.studentId && (
                                                        <Link
                                                            href={`/admin/students/${item.studentId}`}
                                                            className="text-[11px] text-blue-600 hover:underline shrink-0"
                                                            title="학생 상세 및 출결 보기"
                                                        >
                                                            상세
                                                        </Link>
                                                    )}
                                                </div>
                                            ) : item.studentId ? (
                                                <Link
                                                    href={`/admin/students/${item.studentId}`}
                                                    className="font-semibold text-blue-600 hover:underline"
                                                >
                                                    {item.matchedStudentName || item.student?.name}
                                                </Link>
                                            ) : (
                                                <span>{item.matchedStudentName || '-'}</span>
                                            )}
                                        </td>

                                        {/* 담당 강사 (인라인 입력 or 분할 상세 표시) */}
                                        <td className="px-3 py-3 whitespace-nowrap text-sm">
                                            {isSplitRow ? (
                                                <div className="text-xs text-amber-900 space-y-0.5">
                                                    {splitItems.map((sp, i) => (
                                                        <div key={i}>
                                                            • {sp.studentName} ({sp.instructorName || '-'}):{' '}
                                                            <strong>{Number(sp.amount).toLocaleString()}₫</strong>
                                                        </div>
                                                    ))}
                                                </div>
                                            ) : canManage ? (
                                                <input
                                                    type="text"
                                                    list="dl_instructors_list"
                                                    value={rowEdit.instructorName}
                                                    onChange={(e) =>
                                                        setInlineEdits((prev) => ({
                                                            ...prev,
                                                            [item.id]: {
                                                                ...rowEdit,
                                                                instructorName: e.target.value
                                                            }
                                                        }))
                                                    }
                                                    placeholder="담당 강사 입력"
                                                    className="w-28 px-2 py-1 text-xs border border-slate-300 rounded bg-white text-black focus:ring-1 focus:ring-blue-500"
                                                />
                                            ) : (
                                                <span>{item.instructor?.name || '-'}</span>
                                            )}
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap text-center">
                                            {isConfirmed ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                                    입금확인
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
                                                    <AlertCircle className="w-3.5 h-3.5" />
                                                    미확인
                                                </span>
                                            )}
                                        </td>

                                        {canManage && (
                                            <td className="px-3 py-3 whitespace-nowrap text-center">
                                                <div className="inline-flex items-center gap-1">
                                                    {!isSplitRow && (
                                                        <button
                                                            type="button"
                                                            disabled={savingRowId === item.id}
                                                            onClick={() => handleInlineSave(item)}
                                                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-blue-800 text-white hover:bg-blue-900 disabled:opacity-50"
                                                        >
                                                            <Save className="w-3 h-3" />
                                                            저장
                                                        </button>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={() => openSplitModal(item)}
                                                        className="inline-flex items-center gap-0.5 px-2 py-1 text-xs font-semibold rounded bg-amber-600 text-white hover:bg-amber-700"
                                                        title="2과목 이상 / 형제 합산 입금 분할 배정"
                                                    >
                                                        <Scissors className="w-3 h-3" />
                                                        분할
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDelete(item)}
                                                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors"
                                                        title="삭제"
                                                    >
                                                        <Trash2 className="w-4 h-4" />
                                                    </button>
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination Footer */}
            {pageSize > 0 && totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-sm text-slate-600">
                    <div>
                        전체 <span className="font-semibold text-slate-900">{filteredDeposits.length}</span>건 중{' '}
                        <span className="font-semibold text-slate-900">{(safePage - 1) * pageSize + 1}</span> -{' '}
                        <span className="font-semibold text-slate-900">
                            {Math.min(safePage * pageSize, filteredDeposits.length)}
                        </span>
                        건 표시
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            disabled={safePage <= 1}
                            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                            className="inline-flex items-center px-2.5 py-1 border border-slate-300 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40"
                        >
                            <ChevronLeft className="w-4 h-4" />
                            이전
                        </button>
                        <span className="px-3 py-1 font-medium">
                            {safePage} / {totalPages}
                        </span>
                        <button
                            type="button"
                            disabled={safePage >= totalPages}
                            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                            className="inline-flex items-center px-2.5 py-1 border border-slate-300 rounded-md bg-white hover:bg-slate-50 disabled:opacity-40"
                        >
                            다음
                            <ChevronRight className="w-4 h-4" />
                        </button>
                    </div>
                </div>
            )}

            {/* Modal 1: 현금 / 외부 이체 수동 입력 모달 */}
            {isManualModalOpen && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl shadow-xl max-w-xl w-full overflow-hidden max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-purple-50">
                            <h3 className="text-base font-bold text-purple-900">
                                ✍️ 현금 / 외부 이체 내역 수동 입력
                            </h3>
                            <button
                                type="button"
                                onClick={() => setIsManualModalOpen(false)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded-md"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveManual} className="p-6 space-y-4">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        입금일자 *
                                    </label>
                                    <input
                                        type="date"
                                        required
                                        value={mDate}
                                        onChange={(e) => setMDate(e.target.value)}
                                        className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white text-black"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                        입금액 (VND) *
                                    </label>
                                    <input
                                        type="text"
                                        required
                                        value={
                                            mAmount
                                                ? Number(mAmount.replace(/[^0-9]/g, '') || 0).toLocaleString()
                                                : ''
                                        }
                                        onChange={(e) =>
                                            setMAmount(e.target.value.replace(/[^0-9]/g, ''))
                                        }
                                        placeholder="예: 10,500,000"
                                        className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm font-bold text-right bg-white text-black"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    통장 적요 / 입금자명 (Notes)
                                </label>
                                <input
                                    type="text"
                                    value={mNotes}
                                    onChange={(e) => setMNotes(e.target.value)}
                                    placeholder="예: 현금 수납 (김하준 12월 수학) / 한국계좌 이체 등"
                                    className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white text-black"
                                />
                            </div>

                            <div className="flex items-center justify-between bg-amber-50/70 border border-amber-200 rounded-md px-3 py-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-bold text-amber-900">
                                    <input
                                        type="checkbox"
                                        checked={mUseSplit}
                                        onChange={(e) => setMUseSplit(e.target.checked)}
                                        className="h-4 w-4 rounded border-amber-400 text-amber-600"
                                    />
                                    ✂ 합산 분할 입력 사용 (2과목 이상 / 형제 합산 입금)
                                </label>

                                {!mUseSplit && (
                                    <select
                                        value={mStatus}
                                        onChange={(e) => setMStatus(e.target.value)}
                                        className="text-xs border border-slate-300 rounded px-2 py-1 bg-white text-black"
                                    >
                                        <option value="입금확인">입금확인</option>
                                        <option value="미확인">미확인</option>
                                    </select>
                                )}
                            </div>

                            {!mUseSplit ? (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                                            매칭 수강생 (선택 또는 새 학생 입력)
                                        </label>
                                        <input
                                            type="text"
                                            list="dl_students_list"
                                            value={mStudentName}
                                            onChange={(e) => setMStudentName(e.target.value)}
                                            placeholder="수강생명 입력"
                                            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white text-black"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                                            담당 강사
                                        </label>
                                        <input
                                            type="text"
                                            list="dl_instructors_list"
                                            value={mInstructorName}
                                            onChange={(e) => setMInstructorName(e.target.value)}
                                            placeholder="담당 강사 선택/입력"
                                            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm bg-white text-black"
                                        />
                                    </div>
                                </div>
                            ) : (
                                <div className="bg-amber-50 border border-amber-300 rounded-lg p-4 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-amber-900">
                                            ✂ 강좌/수강생별 분할 배정
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setMSplits((prev) => [
                                                    ...prev,
                                                    { studentName: '', instructorName: '', amount: '' }
                                                ])
                                            }
                                            className="text-xs font-semibold text-blue-700 hover:underline"
                                        >
                                            + 배정 행 추가
                                        </button>
                                    </div>

                                    {mSplits.map((sp, idx) => (
                                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                                            <input
                                                type="text"
                                                list="dl_students_list"
                                                placeholder={`${idx + 1}차 수강생`}
                                                value={sp.studentName}
                                                onChange={(e) => {
                                                    const next = [...mSplits];
                                                    next[idx] = { ...next[idx], studentName: e.target.value };
                                                    setMSplits(next);
                                                }}
                                                className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-black"
                                            />
                                            <input
                                                type="text"
                                                list="dl_instructors_list"
                                                placeholder="담당 강사"
                                                value={sp.instructorName}
                                                onChange={(e) => {
                                                    const next = [...mSplits];
                                                    next[idx] = {
                                                        ...next[idx],
                                                        instructorName: e.target.value
                                                    };
                                                    setMSplits(next);
                                                }}
                                                className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-black"
                                            />
                                            <input
                                                type="text"
                                                placeholder="금액(VND)"
                                                value={
                                                    sp.amount
                                                        ? Number(
                                                              sp.amount.replace(/[^0-9]/g, '') || 0
                                                          ).toLocaleString()
                                                        : ''
                                                }
                                                onChange={(e) => {
                                                    const next = [...mSplits];
                                                    next[idx] = {
                                                        ...next[idx],
                                                        amount: e.target.value.replace(/[^0-9]/g, '')
                                                    };
                                                    setMSplits(next);
                                                }}
                                                className="col-span-4 px-2.5 py-1.5 text-xs font-semibold text-right border border-slate-300 rounded bg-white text-black"
                                            />
                                        </div>
                                    ))}

                                    <div className="bg-white border border-amber-200 rounded px-3 py-2 flex justify-between text-xs">
                                        <span>
                                            분할 합계:{' '}
                                            <strong className="text-blue-900">
                                                {mSplitSum.toLocaleString()}₫
                                            </strong>
                                        </span>
                                        <span>
                                            잔액(차액):{' '}
                                            <strong
                                                className={
                                                    mSplitDiff === 0 ? 'text-emerald-700' : 'text-red-600'
                                                }
                                            >
                                                {mSplitDiff.toLocaleString()}₫
                                            </strong>
                                        </span>
                                    </div>
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setIsManualModalOpen(false)}
                                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                                >
                                    취소
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSavingManual}
                                    className="px-4 py-2 text-sm font-semibold text-white bg-purple-600 rounded-md hover:bg-purple-700 disabled:opacity-50"
                                >
                                    {isSavingManual ? '저장 중...' : '수동 저장 및 동기화'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Modal 2: ✂ 기존 입금 건 합산 분할 매칭 모달 */}
            {splitTarget && (
                <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl shadow-xl max-w-xl w-full overflow-hidden">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-amber-50">
                            <div>
                                <h3 className="text-base font-bold text-amber-950">
                                    ✂ 입금 합산 분할 매칭
                                </h3>
                                <p className="text-xs text-amber-800 mt-0.5">
                                    입금액 <strong>{splitTarget.amount.toLocaleString()}₫</strong> · 적요:{' '}
                                    {splitTarget.description || '-'}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setSplitTarget(null)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded-md"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveSplit} className="p-6 space-y-4">
                            <div className="flex justify-end">
                                <button
                                    type="button"
                                    onClick={() =>
                                        setSSplits((prev) => [
                                            ...prev,
                                            { studentName: '', instructorName: '', amount: '' }
                                        ])
                                    }
                                    className="text-xs font-semibold text-blue-700 hover:underline"
                                >
                                    + 배정 행 추가
                                </button>
                            </div>

                            <div className="space-y-2.5">
                                {sSplits.map((sp, idx) => (
                                    <div
                                        key={idx}
                                        className="grid grid-cols-12 gap-2 items-center bg-slate-50 p-2.5 rounded border border-slate-200"
                                    >
                                        <input
                                            type="text"
                                            list="dl_students_list"
                                            placeholder={`${idx + 1}차 수강생명`}
                                            value={sp.studentName}
                                            onChange={(e) => {
                                                const next = [...sSplits];
                                                next[idx] = { ...next[idx], studentName: e.target.value };
                                                setSSplits(next);
                                            }}
                                            className="col-span-4 px-2.5 py-1.5 text-xs font-semibold border border-slate-300 rounded bg-white text-black"
                                        />
                                        <input
                                            type="text"
                                            list="dl_instructors_list"
                                            placeholder="담당 강사"
                                            value={sp.instructorName}
                                            onChange={(e) => {
                                                const next = [...sSplits];
                                                next[idx] = {
                                                    ...next[idx],
                                                    instructorName: e.target.value
                                                };
                                                setSSplits(next);
                                            }}
                                            className="col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-black"
                                        />
                                        <div className="col-span-4 flex items-center gap-1">
                                            <input
                                                type="text"
                                                placeholder="금액(VND)"
                                                value={
                                                    sp.amount
                                                        ? Number(
                                                              sp.amount.replace(/[^0-9]/g, '') || 0
                                                          ).toLocaleString()
                                                        : ''
                                                }
                                                onChange={(e) => {
                                                    const next = [...sSplits];
                                                    next[idx] = {
                                                        ...next[idx],
                                                        amount: e.target.value.replace(/[^0-9]/g, '')
                                                    };
                                                    setSSplits(next);
                                                }}
                                                className="w-full px-2.5 py-1.5 text-xs font-bold text-right border border-slate-300 rounded bg-white text-black"
                                            />
                                            {sSplits.length > 2 && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        setSSplits((prev) =>
                                                            prev.filter((_, i) => i !== idx)
                                                        )
                                                    }
                                                    className="text-slate-400 hover:text-red-500"
                                                >
                                                    <X className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            <div className="bg-amber-50 border border-amber-200 rounded-md px-4 py-2.5 flex justify-between text-xs">
                                <span>
                                    분할 합계:{' '}
                                    <strong className="text-blue-900">
                                        {sSplitSum.toLocaleString()}₫
                                    </strong>
                                </span>
                                <span>
                                    입금액 대비 차액:{' '}
                                    <strong
                                        className={
                                            sSplitDiff === 0 ? 'text-emerald-700' : 'text-red-600'
                                        }
                                    >
                                        {sSplitDiff.toLocaleString()}₫
                                    </strong>
                                </span>
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    type="button"
                                    onClick={() => setSplitTarget(null)}
                                    className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                                >
                                    취소
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSavingSplit}
                                    className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 disabled:opacity-50"
                                >
                                    {isSavingSplit ? '저장 중...' : '분할 저장 및 회차 동기화'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
