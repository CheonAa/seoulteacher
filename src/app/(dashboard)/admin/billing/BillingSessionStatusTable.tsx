'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as XLSX from 'xlsx';
import {
    CheckCircle2,
    AlertCircle,
    Search,
    Download,
    Save,
    CalendarCheck,
    Clock
} from 'lucide-react';

export interface BillingSessionItem {
    id: string;
    enrollmentId: string;
    year: number;
    month: number;
    prevCarryOver: number;
    targetSessions: number;
    attendedSessions: number;
    carryOverSessions: number;
    effectiveRemaining: number;
    paidAmount: number;
    isPaid: boolean;
    paidAt: string | null;
    startDate: string; // YYYY-MM-DD
    hasManualBaseline: boolean;
    attendanceDates: string[];
    student: {
        id: string;
        name: string;
        school: string | null;
        grade: string | null;
    };
    instructor: {
        id: string;
        name: string;
    };
    subjectName: string;
    feePerSession: number;
    targetSessionsMonth: number;
    enrollmentStatus: string;
}

interface Props {
    initialBillings: BillingSessionItem[];
    instructors: { id: string; name: string }[];
    role: string;
    canEdit?: boolean;
    unpaidOnlyMode?: boolean;
}

export default function BillingSessionStatusTable({
    initialBillings,
    instructors,
    role,
    canEdit,
    unpaidOnlyMode = false
}: Props) {
    const router = useRouter();
    const canManage = canEdit !== undefined ? canEdit : role === 'OWNER' || role === 'ADMIN';
    const isOwner = role === 'OWNER' && canManage;

    const availableMonths = useMemo(() => {
        const set = new Set<string>();
        initialBillings.forEach((b) => {
            set.add(`${b.year}-${String(b.month).padStart(2, '0')}`);
        });
        return Array.from(set).sort((a, b) => b.localeCompare(a));
    }, [initialBillings]);

    const [selectedYm, setSelectedYm] = useState<string>(() => {
        if (unpaidOnlyMode) return 'ALL';
        return availableMonths[0] || 'ALL';
    });
    const [selectedInstructor, setSelectedInstructor] = useState<string>('ALL');
    const [statusFilter, setStatusFilter] = useState<'ALL' | 'PAID' | 'UNPAID' | 'CARRYOVER'>(
        unpaidOnlyMode ? 'UNPAID' : 'ALL'
    );
    const [searchTerm, setSearchTerm] = useState('');

    // Inline row edit state map
    const [edits, setEdits] = useState<
        Record<
            string,
            {
                feePerSession: string;
                targetSessions: string;
                attendedSessions: string;
                startDate: string;
                remainingSessions: string;
            }
        >
    >({});
    const [savingId, setSavingId] = useState<string | null>(null);

    const getBillingStatusType = (b: BillingSessionItem): 'PAID' | 'UNPAID' | 'CARRYOVER' => {
        if (b.isPaid) return 'PAID';
        if (b.targetSessions === 0) return 'CARRYOVER';
        return 'UNPAID';
    };

    const getEffectiveRemainingPaidSessions = (b: BillingSessionItem): number => {
        return b.effectiveRemaining;
    };

    const filtered = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return initialBillings.filter((b) => {
            const ym = `${b.year}-${String(b.month).padStart(2, '0')}`;
            if (selectedYm !== 'ALL' && ym !== selectedYm) return false;
            if (selectedInstructor !== 'ALL' && b.instructor.id !== selectedInstructor) return false;

            const stType = getBillingStatusType(b);
            if (unpaidOnlyMode) {
                const effRem = getEffectiveRemainingPaidSessions(b);
                if (stType !== 'UNPAID' && effRem >= 0) return false;
            } else if (statusFilter !== 'ALL' && stType !== statusFilter) {
                return false;
            }

            if (q) {
                const matchStudent = b.student.name.toLowerCase().includes(q);
                const matchSubj = b.subjectName.toLowerCase().includes(q);
                const matchInst = b.instructor.name.toLowerCase().includes(q);
                if (!matchStudent && !matchSubj && !matchInst) return false;
            }
            return true;
        });
    }, [initialBillings, selectedYm, selectedInstructor, statusFilter, unpaidOnlyMode, searchTerm]);

    const stats = useMemo(() => {
        let totalBilled = 0;
        let paidCount = 0;
        let paidSum = 0;
        let unpaidCount = 0;
        let unpaidSum = 0;
        let lowSessionCount = 0;

        filtered.forEach((b) => {
            const billedAmt = b.feePerSession * b.targetSessions;
            totalBilled += billedAmt;
            const stType = getBillingStatusType(b);

            if (stType === 'PAID') {
                paidCount += 1;
                paidSum += b.paidAmount > 0 ? b.paidAmount : billedAmt;
            } else if (stType === 'UNPAID') {
                unpaidCount += 1;
                unpaidSum += billedAmt;
            }

            const effRem = getEffectiveRemainingPaidSessions(b);
            if (effRem <= 1) {
                lowSessionCount += 1;
            }
        });

        return {
            totalCount: filtered.length,
            totalBilled,
            paidCount,
            paidSum,
            unpaidCount,
            unpaidSum,
            lowSessionCount
        };
    }, [filtered]);

    const getEditValues = (b: BillingSessionItem) => {
        return (
            edits[b.id] || {
                feePerSession: String(b.feePerSession),
                targetSessions: String(b.targetSessions),
                attendedSessions: String(b.attendedSessions),
                startDate: b.startDate || '',
                remainingSessions: String(b.effectiveRemaining)
            }
        );
    };

    const handleFieldChange = (
        b: BillingSessionItem,
        field:
            | 'feePerSession'
            | 'targetSessions'
            | 'attendedSessions'
            | 'startDate'
            | 'remainingSessions',
        val: string
    ) => {
        const current = getEditValues(b);
        setEdits((prev) => ({
            ...prev,
            [b.id]: {
                ...current,
                [field]: val
            }
        }));
    };

    const handleSaveRow = async (b: BillingSessionItem, overrideIsPaid?: boolean) => {
        const vals = getEditValues(b);
        const feeNum = Number(String(vals.feePerSession).replace(/[^0-9]/g, ''));
        const targetNum = Number(String(vals.targetSessions).replace(/[^0-9]/g, ''));
        const attendedNum = Number(String(vals.attendedSessions).replace(/[^0-9]/g, ''));

        const payload: any = {
            billingId: b.id,
            feePerSession: feeNum,
            targetSessions: targetNum,
            attendedSessions: attendedNum,
            ...(overrideIsPaid !== undefined ? { isPaid: overrideIsPaid } : {})
        };

        // 대표 원장이 시작일 또는 잔여 회차를 변경한 경우 함께 전송
        if (isOwner) {
            if (vals.startDate !== (b.startDate || '')) {
                payload.startDate = vals.startDate;
            }
            if (vals.remainingSessions !== String(b.effectiveRemaining)) {
                payload.remainingSessions = Number(vals.remainingSessions);
            }
        }

        setSavingId(b.id);
        try {
            const res = await fetch('/api/admin/billing/manage', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '저장에 실패했습니다.');

            setEdits((prev) => {
                const next = { ...prev };
                delete next[b.id];
                return next;
            });
            router.refresh();
        } catch (err: any) {
            alert(err.message || '저장 중 오류가 발생했습니다.');
        } finally {
            setSavingId(null);
        }
    };

    const handleExcelExport = () => {
        if (filtered.length === 0) {
            alert('다운로드할 청구/회차 내역이 없습니다.');
            return;
        }

        const rows = filtered.map((b) => {
            const stType = getBillingStatusType(b);
            const billedAmt = b.feePerSession * b.targetSessions;
            const effRem = getEffectiveRemainingPaidSessions(b);
            return {
                '청구연월': `${b.year}-${String(b.month).padStart(2, '0')}`,
                '수강생': b.student.name,
                '담당강사': b.instructor.name,
                '수강과목': b.subjectName,
                '시작일': b.startDate || '-',
                '1회단가(VND)': b.feePerSession,
                '전월이월(회)': b.prevCarryOver,
                '당월목표(회)': b.targetSessions,
                '당월출석(회)': b.attendedSessions,
                '실질잔여회차(회)': effRem,
                '출석일자': b.attendanceDates.join(', '),
                '청구금액(VND)': billedAmt,
                '실수납금액(VND)': b.paidAmount,
                '납부상태':
                    stType === 'PAID' ? '납부완료' : stType === 'CARRYOVER' ? '이월대체' : '미납',
                '입금확인일': b.paidAt ? b.paidAt.slice(0, 10) : '-'
            };
        });

        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, unpaidOnlyMode ? '미납내역' : '청구및회차현황');
        XLSX.writeFile(
            wb,
            `SeoulTeacher_${unpaidOnlyMode ? '미납내역' : '청구납부_출결회차'}_${new Date()
                .toISOString()
                .slice(0, 10)}.xlsx`
        );
    };

    return (
        <div className="space-y-4 p-4 sm:p-6">
            {/* Summary KPI Cards */}
            {!unpaidOnlyMode && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                        <div className="text-xs font-medium text-slate-500">조회 대상 / 청구 총액</div>
                        <div className="mt-1 text-xl font-bold text-slate-900">
                            {stats.totalCount}건 · {stats.totalBilled.toLocaleString()}₫
                        </div>
                        <div className="mt-1 text-xs text-slate-500">출결 연동 회차 실시간 집계</div>
                    </div>

                    <button
                        type="button"
                        onClick={() => setStatusFilter(statusFilter === 'PAID' ? 'ALL' : 'PAID')}
                        className={`text-left rounded-lg p-4 border transition-all ${
                            statusFilter === 'PAID'
                                ? 'ring-2 ring-emerald-500 bg-emerald-50 border-emerald-300'
                                : 'bg-emerald-50/60 border-emerald-200 hover:bg-emerald-50'
                        }`}
                    >
                        <div className="text-xs font-semibold text-emerald-700">납부 완료 (수납액)</div>
                        <div className="mt-1 text-xl font-bold text-emerald-800">
                            {stats.paidSum.toLocaleString()}₫
                        </div>
                        <div className="mt-1 text-xs text-emerald-600">
                            {stats.paidCount}명 납부 확인됨 (클릭 필터)
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => setStatusFilter(statusFilter === 'UNPAID' ? 'ALL' : 'UNPAID')}
                        className={`text-left rounded-lg p-4 border transition-all ${
                            statusFilter === 'UNPAID'
                                ? 'ring-2 ring-red-500 bg-red-50 border-red-300'
                                : 'bg-red-50/60 border-red-200 hover:bg-red-50'
                        }`}
                    >
                        <div className="text-xs font-semibold text-red-700">미납 내역 (미수금)</div>
                        <div className="mt-1 text-xl font-bold text-red-700">
                            {stats.unpaidSum.toLocaleString()}₫
                        </div>
                        <div className="mt-1 text-xs text-red-600">
                            {stats.unpaidCount}명 미납 (클릭하여 미납만 보기)
                        </div>
                    </button>

                    <div className="bg-amber-50/60 border border-amber-200 rounded-lg p-4">
                        <div className="text-xs font-semibold text-amber-700">
                            잔여 회차 소진 / 재등록 대상
                        </div>
                        <div className="mt-1 text-xl font-bold text-amber-800">
                            {stats.lowSessionCount}명
                        </div>
                        <div className="mt-1 text-xs text-amber-600">
                            납부 기준 잔여 1회 이하 또는 미납 수강
                        </div>
                    </div>
                </div>
            )}

            {/* Filter Bar */}
            <div className="flex flex-col lg:flex-row gap-3 justify-between items-stretch lg:items-center bg-slate-50/80 p-3 rounded-lg border border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={selectedYm}
                        onChange={(e) => setSelectedYm(e.target.value)}
                        className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                        <option value="ALL">전체 청구 연월</option>
                        {availableMonths.map((ym) => (
                            <option key={ym} value={ym}>
                                {ym.replace('-', '년 ')}월
                            </option>
                        ))}
                    </select>

                    <select
                        value={selectedInstructor}
                        onChange={(e) => setSelectedInstructor(e.target.value)}
                        className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                        <option value="ALL">전체 담당 강사</option>
                        {instructors.map((inst) => (
                            <option key={inst.id} value={inst.id}>
                                {inst.name}
                            </option>
                        ))}
                    </select>

                    {!unpaidOnlyMode && (
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as any)}
                            className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black focus:outline-none focus:ring-1 focus:ring-blue-500"
                        >
                            <option value="ALL">전체 납부 상태</option>
                            <option value="PAID">납부완료</option>
                            <option value="UNPAID">미납 (납부 필요)</option>
                            <option value="CARRYOVER">이월 대체 (잔여회차 수강)</option>
                        </select>
                    )}

                    <button
                        type="button"
                        onClick={handleExcelExport}
                        className="inline-flex items-center px-3 py-1.5 text-xs font-semibold rounded-md text-white bg-emerald-700 hover:bg-emerald-800 shadow-sm gap-1.5"
                    >
                        <Download className="w-3.5 h-3.5" />
                        엑셀 다운로드
                    </button>
                </div>

                <div className="relative w-full lg:w-72">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Search className="h-4 w-4 text-slate-400" />
                    </div>
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="수강생명, 과목명, 강사명 검색..."
                        className="block w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-black placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                </div>
            </div>

            {/* Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                                청구 연월
                            </th>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                                수강생
                            </th>
                            <th className="px-3 py-3 text-left text-xs font-semibold text-slate-600 whitespace-nowrap">
                                과목 / 강사 / 시작일
                            </th>
                            <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600 whitespace-nowrap">
                                1회 단가(VND)
                            </th>
                            <th className="px-3 py-3 text-center text-xs font-semibold text-blue-800 whitespace-nowrap bg-blue-50/50">
                                출결 연동 · 회차 확인 (이월 / 목표 / 출석 / 잔여)
                            </th>
                            <th className="px-3 py-3 text-right text-xs font-semibold text-slate-600 whitespace-nowrap">
                                청구 금액 / 실수납액
                            </th>
                            <th className="px-3 py-3 text-center text-xs font-semibold text-slate-600 whitespace-nowrap">
                                납부 상태
                            </th>
                            {canManage && (
                                <th className="px-3 py-3 text-center text-xs font-semibold text-slate-600 whitespace-nowrap">
                                    저장 · 납부관리
                                </th>
                            )}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                        {filtered.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={canManage ? 8 : 7}
                                    className="px-6 py-10 text-center text-sm text-slate-500"
                                >
                                    조회 조건에 해당하는 청구/회차 내역이 없습니다.
                                </td>
                            </tr>
                        ) : (
                            filtered.map((b) => {
                                const stType = getBillingStatusType(b);
                                const vals = getEditValues(b);
                                const feeVal = Number(vals.feePerSession) || 0;
                                const targetVal = Number(vals.targetSessions) || 0;
                                const attendedVal = Number(vals.attendedSessions) || 0;
                                const billedAmt = feeVal * targetVal;
                                const remChangedByOwner =
                                    isOwner && vals.remainingSessions !== String(b.effectiveRemaining);
                                const displayRem = remChangedByOwner
                                    ? Number(vals.remainingSessions) || 0
                                    : b.prevCarryOver + (b.isPaid ? targetVal : 0) - attendedVal;

                                return (
                                    <tr
                                        key={b.id}
                                        className={`hover:bg-slate-50 transition-colors ${
                                            stType === 'UNPAID' ? 'bg-red-50/20' : ''
                                        }`}
                                    >
                                        <td className="px-3 py-3 whitespace-nowrap text-xs sm:text-sm font-medium text-slate-700">
                                            <div>
                                                {b.year}년 {b.month}월
                                            </div>
                                            {b.hasManualBaseline && (
                                                <span className="inline-block mt-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700">
                                                    원장 기준설정
                                                </span>
                                            )}
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap">
                                            <Link
                                                href={`/admin/students/${b.student.id}`}
                                                className="text-sm font-bold text-blue-600 hover:text-blue-800 hover:underline"
                                            >
                                                {b.student.name}
                                            </Link>
                                            {(b.student.school || b.student.grade) && (
                                                <div className="text-[11px] text-slate-400">
                                                    {b.student.school || ''}{' '}
                                                    {b.student.grade ? `${b.student.grade}학년` : ''}
                                                </div>
                                            )}
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap">
                                            <div className="text-xs sm:text-sm font-semibold text-slate-800">
                                                {b.subjectName}{' '}
                                                <span className="text-xs font-normal text-slate-500">
                                                    ({b.instructor.name})
                                                </span>
                                            </div>
                                            <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-600">
                                                <span className="text-slate-400">시작일:</span>
                                                {isOwner ? (
                                                    <input
                                                        type="date"
                                                        value={vals.startDate}
                                                        onChange={(e) =>
                                                            handleFieldChange(
                                                                b,
                                                                'startDate',
                                                                e.target.value
                                                            )
                                                        }
                                                        className="text-[11px] px-1.5 py-0.5 border border-slate-300 rounded bg-white text-black"
                                                    />
                                                ) : (
                                                    <span className="font-mono text-slate-700">
                                                        {b.startDate || '-'}
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap text-right">
                                            {canManage ? (
                                                <input
                                                    type="text"
                                                    value={Number(vals.feePerSession || 0).toLocaleString()}
                                                    onChange={(e) =>
                                                        handleFieldChange(
                                                            b,
                                                            'feePerSession',
                                                            e.target.value.replace(/[^0-9]/g, '')
                                                        )
                                                    }
                                                    className="w-24 text-right text-xs font-mono px-2 py-1 border border-slate-300 rounded bg-white text-black"
                                                />
                                            ) : (
                                                <span className="text-xs font-mono text-slate-700">
                                                    {b.feePerSession.toLocaleString()}₫
                                                </span>
                                            )}
                                        </td>

                                        {/* 출결 연동 회차 확인 */}
                                        <td className="px-3 py-3 bg-blue-50/20">
                                            <div className="flex items-center justify-center gap-2 text-xs whitespace-nowrap">
                                                <span
                                                    className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200"
                                                    title="전월에서 넘어온 잔여 이월 회차"
                                                >
                                                    전월이월 <strong>{b.prevCarryOver}</strong>
                                                </span>

                                                <span className="text-slate-400">+</span>

                                                <label className="inline-flex items-center gap-1 text-slate-700">
                                                    목표
                                                    {canManage ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            value={vals.targetSessions}
                                                            onChange={(e) =>
                                                                handleFieldChange(
                                                                    b,
                                                                    'targetSessions',
                                                                    e.target.value
                                                                )
                                                            }
                                                            className="w-12 text-center text-xs font-bold px-1 py-0.5 border border-slate-300 rounded bg-white text-black"
                                                        />
                                                    ) : (
                                                        <strong>{b.targetSessions}</strong>
                                                    )}
                                                </label>

                                                <span className="text-slate-400">-</span>

                                                <label className="inline-flex items-center gap-1 text-blue-700">
                                                    <CalendarCheck className="w-3.5 h-3.5" />
                                                    출석
                                                    {canManage ? (
                                                        <input
                                                            type="number"
                                                            min={0}
                                                            value={vals.attendedSessions}
                                                            onChange={(e) =>
                                                                handleFieldChange(
                                                                    b,
                                                                    'attendedSessions',
                                                                    e.target.value
                                                                )
                                                            }
                                                            className="w-12 text-center text-xs font-bold px-1 py-0.5 border border-blue-300 rounded bg-white text-black"
                                                        />
                                                    ) : (
                                                        <strong>{b.attendedSessions}</strong>
                                                    )}
                                                </label>

                                                <span className="text-slate-400">=</span>

                                                {isOwner ? (
                                                    <label
                                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-bold ${
                                                            displayRem >= 2
                                                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                                : displayRem === 1
                                                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                                : 'bg-red-50 text-red-800 border-red-300'
                                                        }`}
                                                        title="대표 원장 전용: 이 달의 잔여 회차를 직접 입력 후 [저장]하면 정산 기준이 즉시 반영됩니다"
                                                    >
                                                        잔여
                                                        <input
                                                            type="number"
                                                            value={vals.remainingSessions}
                                                            onChange={(e) =>
                                                                handleFieldChange(
                                                                    b,
                                                                    'remainingSessions',
                                                                    e.target.value
                                                                )
                                                            }
                                                            className="w-12 text-center text-xs font-bold px-1 py-0.5 border border-slate-300 rounded bg-white text-black"
                                                        />
                                                        회
                                                    </label>
                                                ) : (
                                                    <span
                                                        className={`px-2.5 py-0.5 rounded-full font-bold border ${
                                                            displayRem >= 2
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : displayRem === 1
                                                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                : 'bg-red-50 text-red-700 border-red-200'
                                                        }`}
                                                        title="납부 확인된 회차 기준 실제 남은 수업 가능 회차"
                                                    >
                                                        잔여 {displayRem}회
                                                    </span>
                                                )}
                                            </div>

                                            {b.attendanceDates.length > 0 && (
                                                <div className="mt-1.5 text-[11px] text-slate-500 text-center flex items-center justify-center gap-1 flex-wrap">
                                                    <Clock className="w-3 h-3 text-blue-500 shrink-0" />
                                                    <span>출결일: {b.attendanceDates.join(', ')}</span>
                                                </div>
                                            )}
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap text-right">
                                            <div className="text-xs text-slate-500">
                                                청구:{' '}
                                                <span className="font-semibold text-slate-800">
                                                    {billedAmt.toLocaleString()}₫
                                                </span>
                                            </div>
                                            <div className="text-xs mt-0.5">
                                                수납:{' '}
                                                <span
                                                    className={`font-bold ${
                                                        b.paidAmount > 0
                                                            ? 'text-emerald-700'
                                                            : 'text-slate-400'
                                                    }`}
                                                >
                                                    {b.paidAmount.toLocaleString()}₫
                                                </span>
                                            </div>
                                        </td>

                                        <td className="px-3 py-3 whitespace-nowrap text-center">
                                            {stType === 'PAID' ? (
                                                <div className="flex flex-col items-center">
                                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                                                        <CheckCircle2 className="w-3.5 h-3.5" />
                                                        납부완료
                                                    </span>
                                                    {b.paidAt && (
                                                        <span className="text-[10px] text-emerald-600 mt-0.5 font-mono">
                                                            {b.paidAt.slice(0, 10)}
                                                        </span>
                                                    )}
                                                </div>
                                            ) : stType === 'CARRYOVER' ? (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                                                    이월 대체
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200">
                                                    <AlertCircle className="w-3.5 h-3.5" />
                                                    미납
                                                </span>
                                            )}
                                        </td>

                                        {canManage && (
                                            <td className="px-3 py-3 whitespace-nowrap text-center">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={savingId === b.id}
                                                        onClick={() => handleSaveRow(b)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                                                        title="변경사항 저장 및 월별 회차 재계산"
                                                    >
                                                        <Save className="w-3 h-3" />
                                                        저장
                                                    </button>

                                                    {stType === 'UNPAID' ? (
                                                        <button
                                                            type="button"
                                                            disabled={savingId === b.id}
                                                            onClick={() => handleSaveRow(b, true)}
                                                            className="px-2 py-1 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                                                        >
                                                            납부확인
                                                        </button>
                                                    ) : stType === 'PAID' ? (
                                                        <button
                                                            type="button"
                                                            disabled={savingId === b.id}
                                                            onClick={() => handleSaveRow(b, false)}
                                                            className="px-2 py-1 text-[11px] font-medium rounded border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                                        >
                                                            미납전환
                                                        </button>
                                                    ) : null}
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
        </div>
    );
}
