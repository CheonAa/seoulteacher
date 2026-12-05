'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, Save, RotateCcw, SlidersHorizontal, CheckCircle2 } from 'lucide-react';

export interface EnrollmentBaselineItem {
    enrollmentId: string;
    studentId: string;
    studentName: string;
    school: string | null;
    grade: string | null;
    instructorId: string;
    instructorName: string;
    subjectName: string;
    feePerSession: number;
    targetSessionsMonth: number;
    startDate: string; // YYYY-MM-DD
    currentRemainingSessions: number;
    currentMonthAttended: number;
    hasManualBaseline: boolean;
    settlementBaseYear: number | null;
    settlementBaseMonth: number | null;
}

interface Props {
    enrollments: EnrollmentBaselineItem[];
    instructors: { id: string; name: string }[];
    role: string;
    canEdit?: boolean;
    currentYear: number;
    currentMonth: number;
}

export default function SettlementBaselineTable({
    enrollments,
    instructors,
    role,
    canEdit = true,
    currentYear,
    currentMonth
}: Props) {
    const router = useRouter();
    const isOwner = (role === 'OWNER' || role === 'INSTRUCTOR') && canEdit;

    const [selectedInstructor, setSelectedInstructor] = useState<string>('ALL');
    const [remFilter, setRemFilter] = useState<'ALL' | 'LOW' | 'MANUAL'>('ALL');
    const [searchTerm, setSearchTerm] = useState<string>('');

    const [baseYear, setBaseYear] = useState<number>(currentYear);
    const [baseMonth, setBaseMonth] = useState<number>(currentMonth);

    // enrollmentId -> { startDate, remainingSessions }
    const [drafts, setDrafts] = useState<
        Record<string, { startDate: string; remainingSessions: string }>
    >({});
    const [savingId, setSavingId] = useState<string | null>(null);
    const [bulkSaving, setBulkSaving] = useState(false);
    const [notice, setNotice] = useState<string | null>(null);

    const filtered = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        return enrollments.filter((item) => {
            if (selectedInstructor !== 'ALL' && item.instructorId !== selectedInstructor) {
                return false;
            }
            if (remFilter === 'LOW' && item.currentRemainingSessions > 1) {
                return false;
            }
            if (remFilter === 'MANUAL' && !item.hasManualBaseline) {
                return false;
            }
            if (q) {
                const hit =
                    item.studentName.toLowerCase().includes(q) ||
                    item.subjectName.toLowerCase().includes(q) ||
                    item.instructorName.toLowerCase().includes(q);
                if (!hit) return false;
            }
            return true;
        });
    }, [enrollments, selectedInstructor, remFilter, searchTerm]);

    const getRowDraft = (item: EnrollmentBaselineItem) => {
        return (
            drafts[item.enrollmentId] || {
                startDate: item.startDate,
                remainingSessions: String(item.currentRemainingSessions)
            }
        );
    };

    const isRowDirty = (item: EnrollmentBaselineItem) => {
        const d = drafts[item.enrollmentId];
        if (!d) return false;
        return (
            d.startDate !== item.startDate ||
            d.remainingSessions !== String(item.currentRemainingSessions)
        );
    };

    const dirtyItems = useMemo(
        () => enrollments.filter((item) => isRowDirty(item)),
        [enrollments, drafts]
    );

    const handleChange = (
        item: EnrollmentBaselineItem,
        field: 'startDate' | 'remainingSessions',
        val: string
    ) => {
        const cur = getRowDraft(item);
        setDrafts((prev) => ({
            ...prev,
            [item.enrollmentId]: {
                ...cur,
                [field]: val
            }
        }));
    };

    const handleSaveSingle = async (item: EnrollmentBaselineItem, resetAuto = false) => {
        if (!isOwner) return;
        const d = getRowDraft(item);
        setSavingId(item.enrollmentId);
        setNotice(null);

        try {
            const payload = resetAuto
                ? { enrollmentId: item.enrollmentId, resetAuto: true }
                : {
                      enrollmentId: item.enrollmentId,
                      startDate: d.startDate,
                      remainingSessions: Number(d.remainingSessions),
                      year: baseYear,
                      month: baseMonth
                  };

            const res = await fetch('/api/admin/enrollment/settlement-base', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '저장에 실패했습니다.');

            setDrafts((prev) => {
                const copy = { ...prev };
                delete copy[item.enrollmentId];
                return copy;
            });
            setNotice(`${item.studentName} 학생의 시작일·잔여 회차 정산 기준이 저장되었습니다.`);
            router.refresh();
        } catch (err: any) {
            alert(err.message || '저장 중 오류가 발생했습니다.');
        } finally {
            setSavingId(null);
        }
    };

    const handleSaveAllDirty = async () => {
        if (!isOwner || dirtyItems.length === 0) return;
        setBulkSaving(true);
        setNotice(null);

        try {
            const itemsPayload = dirtyItems.map((item) => {
                const d = getRowDraft(item);
                return {
                    enrollmentId: item.enrollmentId,
                    startDate: d.startDate,
                    remainingSessions: Number(d.remainingSessions),
                    year: baseYear,
                    month: baseMonth
                };
            });

            const res = await fetch('/api/admin/enrollment/settlement-base', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items: itemsPayload })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '일괄 저장에 실패했습니다.');

            setDrafts({});
            setNotice(
                `총 ${itemsPayload.length}건의 시작일 및 잔여 회차 기준이 일괄 반영되었습니다.`
            );
            router.refresh();
        } catch (err: any) {
            alert(err.message || '일괄 저장 중 오류가 발생했습니다.');
        } finally {
            setBulkSaving(false);
        }
    };

    return (
        <div className="space-y-4 p-4 sm:p-6">
            {notice && (
                <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{notice}</span>
                </div>
            )}

            {/* 상단 안내 및 일괄 저장 바 */}
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3 bg-indigo-50/60 border border-indigo-200 rounded-lg p-4">
                <div className="space-y-1">
                    <h4 className="text-sm font-bold text-indigo-950 flex items-center gap-1.5">
                        <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                        {isOwner
                            ? '강의 시작일 · 잔여 회차 수동 기준 설정 (새로 시작)'
                            : '전체 수강생 시작일 · 현재 잔여 회차 현황 조회'}
                    </h4>
                    <p className="text-xs text-indigo-900/80 leading-relaxed">
                        {isOwner
                            ? '수강생별 강의 시작일과 시작 잔여 회차를 입력 후 저장하면, 해당 강의 시작일부터 선택한 회차로 새롭게 다시 시작되며 이후 출결 차감 및 신규 입금 충전이 실시간 연동됩니다.'
                            : '설정된 강의 시작일 기준과 실시간 입금·출결 내역이 반영된 각 수강생의 현재 잔여 회차입니다.'}
                    </p>
                </div>

                {isOwner && (
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold text-indigo-900">정산 기준월:</span>
                        <select
                            value={baseYear}
                            onChange={(e) => setBaseYear(Number(e.target.value))}
                            className="text-xs border border-indigo-300 rounded px-2.5 py-1.5 bg-white text-black font-medium"
                        >
                            {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                                <option key={y} value={y}>
                                    {y}년
                                </option>
                            ))}
                        </select>
                        <select
                            value={baseMonth}
                            onChange={(e) => setBaseMonth(Number(e.target.value))}
                            className="text-xs border border-indigo-300 rounded px-2.5 py-1.5 bg-white text-black font-medium"
                        >
                            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                                <option key={m} value={m}>
                                    {m}월
                                </option>
                            ))}
                        </select>

                        {dirtyItems.length > 0 && (
                            <button
                                type="button"
                                disabled={bulkSaving}
                                onClick={handleSaveAllDirty}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm disabled:opacity-50"
                            >
                                <Save className="w-3.5 h-3.5" />
                                {bulkSaving
                                    ? '일괄 저장 중...'
                                    : `변경된 ${dirtyItems.length}건 일괄 저장`}
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* 필터 바 */}
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 bg-slate-50/80 p-3 rounded-lg border border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                    <select
                        value={selectedInstructor}
                        onChange={(e) => setSelectedInstructor(e.target.value)}
                        className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black"
                    >
                        <option value="ALL">전체 담당 강사 ({enrollments.length}명)</option>
                        {instructors.map((inst) => (
                            <option key={inst.id} value={inst.id}>
                                {inst.name}
                            </option>
                        ))}
                    </select>

                    <select
                        value={remFilter}
                        onChange={(e) => setRemFilter(e.target.value as any)}
                        className="text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white text-black"
                    >
                        <option value="ALL">전체 잔여 상태</option>
                        <option value="LOW">잔여 1회 이하 / 소진 학생만</option>
                        <option value="MANUAL">원장 직접 기준 설정 학생만</option>
                    </select>
                </div>

                <div className="relative w-full sm:w-72">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <Search className="h-4 w-4 text-slate-400" />
                    </div>
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="수강생명, 과목명, 강사명 검색..."
                        className="block w-full pl-9 pr-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-black placeholder-slate-400"
                    />
                </div>
            </div>

            {/* 테이블 */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                                수강생
                            </th>
                            <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                                수강 과목 / 담당 강사
                            </th>
                            <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600">
                                수강 / 정산 시작일
                            </th>
                            <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600">
                                당월 출석
                            </th>
                            <th className="px-4 py-3 text-center text-xs font-semibold text-indigo-800 bg-indigo-50/50">
                                현재 잔여 회차
                            </th>
                            <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600">
                                정산 기준 상태
                            </th>
                            {isOwner && (
                                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600">
                                    저장 / 관리
                                </th>
                            )}
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                        {filtered.length === 0 ? (
                            <tr>
                                <td
                                    colSpan={isOwner ? 7 : 6}
                                    className="px-6 py-10 text-center text-sm text-slate-500"
                                >
                                    조회 조건에 해당하는 수강생이 없습니다.
                                </td>
                            </tr>
                        ) : (
                            filtered.map((item) => {
                                const draft = getRowDraft(item);
                                const dirty = isRowDirty(item);
                                const remNum = Number(draft.remainingSessions);

                                return (
                                    <tr
                                        key={item.enrollmentId}
                                        className={`hover:bg-slate-50 transition-colors ${
                                            dirty ? 'bg-indigo-50/30' : ''
                                        }`}
                                    >
                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <Link
                                                href={`/admin/students/${item.studentId}`}
                                                className="text-sm font-bold text-blue-600 hover:text-blue-800 hover:underline"
                                            >
                                                {item.studentName}
                                            </Link>
                                            {(item.school || item.grade) && (
                                                <div className="text-[11px] text-slate-400">
                                                    {item.school || ''}{' '}
                                                    {item.grade ? `${item.grade}학년` : ''}
                                                </div>
                                            )}
                                        </td>

                                        <td className="px-4 py-3 whitespace-nowrap">
                                            <div className="text-xs sm:text-sm font-semibold text-slate-800">
                                                {item.subjectName}
                                            </div>
                                            <div className="text-xs text-slate-500">
                                                {item.instructorName} 강사 · 월 기준{' '}
                                                {item.targetSessionsMonth}회
                                            </div>
                                        </td>

                                        <td className="px-4 py-3 whitespace-nowrap text-center">
                                            {isOwner ? (
                                                <input
                                                    type="date"
                                                    value={draft.startDate}
                                                    onChange={(e) =>
                                                        handleChange(item, 'startDate', e.target.value)
                                                    }
                                                    className="text-xs px-2.5 py-1 border border-slate-300 rounded-md bg-white text-black font-medium"
                                                />
                                            ) : (
                                                <span className="text-xs font-mono text-slate-700">
                                                    {item.startDate || '-'}
                                                </span>
                                            )}
                                        </td>

                                        <td className="px-4 py-3 whitespace-nowrap text-center text-xs font-semibold text-slate-700">
                                            {item.currentMonthAttended}회
                                        </td>

                                        <td className="px-4 py-3 whitespace-nowrap text-center bg-indigo-50/20">
                                            {isOwner ? (
                                                <div className="inline-flex items-center gap-1.5">
                                                    <input
                                                        type="number"
                                                        value={draft.remainingSessions}
                                                        onChange={(e) =>
                                                            handleChange(
                                                                item,
                                                                'remainingSessions',
                                                                e.target.value
                                                            )
                                                        }
                                                        className={`w-20 text-center text-xs font-bold px-2 py-1 border rounded-md bg-white text-black ${
                                                            remNum <= 0
                                                                ? 'border-red-400'
                                                                : remNum === 1
                                                                ? 'border-amber-400'
                                                                : 'border-indigo-300'
                                                        }`}
                                                    />
                                                    <span className="text-xs font-semibold text-slate-600">
                                                        회
                                                    </span>
                                                </div>
                                            ) : (
                                                <span
                                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                                                        item.currentRemainingSessions >= 2
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : item.currentRemainingSessions === 1
                                                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                            : 'bg-red-50 text-red-700 border-red-200'
                                                    }`}
                                                >
                                                    잔여 {item.currentRemainingSessions}회
                                                </span>
                                            )}
                                        </td>

                                        <td className="px-4 py-3 whitespace-nowrap text-center">
                                            {item.hasManualBaseline ? (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-indigo-100 text-indigo-800 border border-indigo-200">
                                                    원장 기준 ({item.settlementBaseYear}.
                                                    {String(item.settlementBaseMonth).padStart(2, '0')}~)
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600">
                                                    입금·출결 자동누적
                                                </span>
                                            )}
                                        </td>

                                        {isOwner && (
                                            <td className="px-4 py-3 whitespace-nowrap text-center">
                                                <div className="inline-flex items-center gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={savingId === item.enrollmentId}
                                                        onClick={() => handleSaveSingle(item, false)}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                                                    >
                                                        <Save className="w-3 h-3" />
                                                        저장
                                                    </button>
                                                    {item.hasManualBaseline && (
                                                        <button
                                                            type="button"
                                                            disabled={savingId === item.enrollmentId}
                                                            onClick={() => handleSaveSingle(item, true)}
                                                            title="수동 기준을 해제하고 입금·출결 이력 자동 계산으로 복원"
                                                            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                                                        >
                                                            <RotateCcw className="w-3 h-3" />
                                                            초기화
                                                        </button>
                                                    )}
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
