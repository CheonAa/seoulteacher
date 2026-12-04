'use client';

import { useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
    Landmark,
    Receipt,
    AlertTriangle,
    Upload,
    PenSquare,
    RefreshCw,
    CheckCircle2,
    SlidersHorizontal
} from 'lucide-react';
import DepositReconciliationTable, { DepositRecordItem } from './DepositReconciliationTable';
import BillingSessionStatusTable, { BillingSessionItem } from './BillingSessionStatusTable';
import SettlementBaselineTable, { EnrollmentBaselineItem } from './SettlementBaselineTable';

interface Props {
    deposits: DepositRecordItem[];
    billings: BillingSessionItem[];
    enrollmentBaselines: EnrollmentBaselineItem[];
    instructors: { id: string; name: string }[];
    students: { id: string; name: string }[];
    role: string;
    canEdit?: boolean;
}

export default function BillingClientTabs({
    deposits,
    billings,
    enrollmentBaselines,
    instructors,
    students,
    role,
    canEdit = true
}: Props) {
    const router = useRouter();
    const canManage = canEdit;

    const [activeTab, setActiveTab] = useState<'deposits' | 'billings' | 'unpaid' | 'baseline'>(
        'billings'
    );
    const [manualModalTrigger, setManualModalTrigger] = useState(0);

    const shbFileRef = useRef<HTMLInputElement>(null);
    const [uploadingShb, setUploadingShb] = useState(false);

    const now = new Date();
    const [syncYear, setSyncYear] = useState<number>(now.getFullYear());
    const [syncMonth, setSyncMonth] = useState<number>(now.getMonth() + 1);
    const [syncingBilling, setSyncingBilling] = useState(false);

    const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    const unpaidCount = billings.filter((b) => {
        if (b.isPaid) return false;
        if (b.targetSessions === 0) {
            return b.effectiveRemaining < 0;
        }
        return true;
    }).length;

    const handleShbUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        const file = shbFileRef.current?.files?.[0];
        if (!file) {
            alert('신한은행 입금내역 엑셀 파일(.xlsx, .xls, .csv)을 먼저 선택해주세요.');
            return;
        }

        setUploadingShb(true);
        setBanner(null);
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await fetch('/api/admin/deposits/upload-shb', {
                method: 'POST',
                body: fd
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '업로드 실패');

            setBanner({ type: 'success', text: data.message });
            if (shbFileRef.current) shbFileRef.current.value = '';
            router.refresh();
        } catch (err: any) {
            setBanner({
                type: 'error',
                text: err.message || '신한은행 엑셀 업로드 중 오류가 발생했습니다.'
            });
        } finally {
            setUploadingShb(false);
        }
    };

    const handleSyncMonth = async () => {
        setSyncingBilling(true);
        setBanner(null);
        try {
            const res = await fetch('/api/admin/billing/manage', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ year: syncYear, month: syncMonth, forceAllActive: true })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '동기화 실패');

            setBanner({ type: 'success', text: data.message });
            setActiveTab('billings');
            router.refresh();
        } catch (err: any) {
            setBanner({
                type: 'error',
                text: err.message || '출결 및 청구 회차 동기화 중 오류가 발생했습니다.'
            });
        } finally {
            setSyncingBilling(false);
        }
    };

    return (
        <div className="space-y-5">
            {banner && (
                <div
                    className={`p-4 rounded-lg border text-sm font-medium flex items-center gap-2 ${
                        banner.type === 'success'
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                            : 'bg-red-50 border-red-300 text-red-900'
                    }`}
                >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{banner.text}</span>
                </div>
            )}

            {/* Top Action Zone */}
            {canManage && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <form
                        onSubmit={handleShbUpload}
                        className="bg-white rounded-lg border-2 border-dashed border-sky-300 border-l-4 border-l-sky-600 p-4 flex flex-col justify-between shadow-sm"
                    >
                        <div>
                            <h3 className="text-sm font-bold text-sky-900 flex items-center gap-1.5">
                                <Upload className="w-4 h-4 text-sky-600" />
                                1. [신한은행(SHB) 입금내역] 누적 대사
                            </h3>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                                신한은행 엑셀(.xlsx/.xls)을 올리면{' '}
                                <strong>기존 내역은 보존하고 신규 입금만 자동 학생 매칭 및 청구·회차 반영</strong>
                                합니다.
                            </p>
                        </div>
                        <div className="mt-3 space-y-2">
                            <input
                                ref={shbFileRef}
                                type="file"
                                accept=".xlsx,.xls,.csv"
                                className="block w-full text-xs text-black file:mr-2 file:py-1 file:px-2.5 file:rounded file:border-0 file:text-xs file:font-semibold file:bg-sky-50 file:text-sky-700 hover:file:bg-sky-100"
                            />
                            <button
                                type="submit"
                                disabled={uploadingShb}
                                className="w-full py-2 px-3 rounded-md text-xs font-bold text-white bg-sky-600 hover:bg-sky-700 disabled:opacity-50 transition-colors"
                            >
                                {uploadingShb
                                    ? '업로드 및 자동 매칭 중...'
                                    : '🏦 은행 엑셀 업로드 및 학생 매칭'}
                            </button>
                        </div>
                    </form>

                    <div className="bg-purple-50/40 rounded-lg border-2 border-dashed border-purple-300 border-l-4 border-l-purple-600 p-4 flex flex-col justify-between shadow-sm">
                        <div>
                            <h3 className="text-sm font-bold text-purple-900 flex items-center gap-1.5">
                                <PenSquare className="w-4 h-4 text-purple-600" />
                                2. [현금 / 외부 이체 수동 입력]
                            </h3>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                                현금 수납이나 한국 계좌 등 외부 이체 내역을{' '}
                                <strong>단일 또는 2과목 이상 합산 분할</strong>로 직접 등록합니다.
                            </p>
                        </div>
                        <div className="mt-3">
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab('deposits');
                                    setManualModalTrigger((c) => c + 1);
                                }}
                                className="w-full py-2 px-3 rounded-md text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 transition-colors"
                            >
                                ✍️ 현금 / 외부 이체 수동 입력하기
                            </button>
                        </div>
                    </div>

                    <div className="bg-emerald-50/40 rounded-lg border-2 border-dashed border-emerald-300 border-l-4 border-l-emerald-600 p-4 flex flex-col justify-between shadow-sm">
                        <div>
                            <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-1.5">
                                <RefreshCw className="w-4 h-4 text-emerald-600" />
                                3. [출결 연동 · 월별 청구/미납/회차 갱신]
                            </h3>
                            <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                                선택한 연월 기준으로{' '}
                                <strong>원장 설정 기준·입금 내역·일별 출결을 연동</strong>해 납부·미납 및 잔여 회차를 최신화합니다.
                            </p>
                        </div>
                        <div className="mt-3 space-y-2">
                            <div className="flex items-center gap-2">
                                <select
                                    value={syncYear}
                                    onChange={(e) => setSyncYear(Number(e.target.value))}
                                    className="flex-1 border border-slate-300 rounded px-2 py-1 text-xs bg-white text-black"
                                >
                                    {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map(
                                        (y) => (
                                            <option key={y} value={y}>
                                                {y}년
                                            </option>
                                        )
                                    )}
                                </select>
                                <select
                                    value={syncMonth}
                                    onChange={(e) => setSyncMonth(Number(e.target.value))}
                                    className="flex-1 border border-slate-300 rounded px-2 py-1 text-xs bg-white text-black"
                                >
                                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                                        <option key={m} value={m}>
                                            {m}월
                                        </option>
                                    ))}
                                </select>
                            </div>
                            <button
                                type="button"
                                disabled={syncingBilling}
                                onClick={handleSyncMonth}
                                className="w-full py-2 px-3 rounded-md text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                            >
                                {syncingBilling
                                    ? '출결·청구 동기화 중...'
                                    : '🔄 선택 연월 청구·미납·회차 동기화'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Main Tabbed Container */}
            <div className="bg-white shadow rounded-lg border border-slate-200 overflow-hidden">
                <div className="border-b border-slate-200 bg-slate-50/60 px-4 sm:px-6 pt-3 overflow-x-auto">
                    <nav className="-mb-px flex space-x-6 min-w-max" aria-label="Tabs">
                        <button
                            type="button"
                            onClick={() => setActiveTab('billings')}
                            className={`inline-flex items-center gap-2 pb-3 px-1 border-b-2 text-sm font-semibold transition-colors ${
                                activeTab === 'billings'
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                            }`}
                        >
                            <Receipt className="w-4 h-4" />
                            청구 · 납부 및 잔여 회차 정산
                            <span
                                className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                                    activeTab === 'billings'
                                        ? 'bg-blue-100 text-blue-700'
                                        : 'bg-slate-200 text-slate-600'
                                }`}
                            >
                                {billings.length.toLocaleString()}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setActiveTab('baseline')}
                            className={`inline-flex items-center gap-2 pb-3 px-1 border-b-2 text-sm font-semibold transition-colors ${
                                activeTab === 'baseline'
                                    ? 'border-indigo-600 text-indigo-600'
                                    : 'border-transparent text-slate-500 hover:text-indigo-700 hover:border-indigo-300'
                            }`}
                        >
                            <SlidersHorizontal className="w-4 h-4" />
                            {role === 'OWNER'
                                ? '시작일 · 잔여회차 기준 설정'
                                : '수강생별 잔여회차 현황'}
                            <span
                                className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                                    activeTab === 'baseline'
                                        ? 'bg-indigo-100 text-indigo-700'
                                        : 'bg-slate-200 text-slate-600'
                                }`}
                            >
                                {enrollmentBaselines.length.toLocaleString()}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setActiveTab('unpaid')}
                            className={`inline-flex items-center gap-2 pb-3 px-1 border-b-2 text-sm font-semibold transition-colors ${
                                activeTab === 'unpaid'
                                    ? 'border-red-600 text-red-600'
                                    : 'border-transparent text-slate-500 hover:text-red-600 hover:border-red-200'
                            }`}
                        >
                            <AlertTriangle className="w-4 h-4" />
                            미납 내역 확인
                            <span
                                className={`ml-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                                    unpaidCount > 0
                                        ? 'bg-red-100 text-red-700'
                                        : 'bg-slate-200 text-slate-600'
                                }`}
                            >
                                {unpaidCount.toLocaleString()}
                            </span>
                        </button>

                        <button
                            type="button"
                            onClick={() => setActiveTab('deposits')}
                            className={`inline-flex items-center gap-2 pb-3 px-1 border-b-2 text-sm font-semibold transition-colors ${
                                activeTab === 'deposits'
                                    ? 'border-blue-600 text-blue-600'
                                    : 'border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300'
                            }`}
                        >
                            <Landmark className="w-4 h-4" />
                            신한은행/현금 입금 대사
                            <span
                                className={`ml-1 rounded-full px-2 py-0.5 text-xs ${
                                    activeTab === 'deposits'
                                        ? 'bg-blue-100 text-blue-700'
                                        : 'bg-slate-200 text-slate-600'
                                }`}
                            >
                                {deposits.length.toLocaleString()}
                            </span>
                        </button>
                    </nav>
                </div>

                {activeTab === 'billings' && (
                    <div>
                        <div className="px-4 py-4 sm:px-6 border-b border-slate-100">
                            <h3 className="text-base font-semibold text-slate-900">
                                월별 청구 · 납부 내역 및 잔여 회차 정산표
                            </h3>
                            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                                {role === 'OWNER'
                                    ? '대표 원장은 각 행에서 시작일과 잔여 회차를 직접 입력하여 저장할 수 있으며, 이후 출결·입금이 월별로 자동 정산됩니다.'
                                    : '통장 입금 매칭 결과와 일별 출결 기록이 연동된 전월 이월, 당월 목표, 출석 및 실질 잔여 회차 현황입니다.'}
                            </p>
                        </div>
                        <BillingSessionStatusTable
                            initialBillings={billings}
                            instructors={instructors}
                            role={role}
                            canEdit={canManage}
                            unpaidOnlyMode={false}
                        />
                    </div>
                )}

                {activeTab === 'baseline' && (
                    <SettlementBaselineTable
                        enrollments={enrollmentBaselines}
                        instructors={instructors}
                        role={role}
                        canEdit={canManage}
                        currentYear={now.getFullYear()}
                        currentMonth={now.getMonth() + 1}
                    />
                )}

                {activeTab === 'unpaid' && (
                    <div>
                        <div className="px-4 py-4 sm:px-6 border-b border-red-100 bg-red-50/30">
                            <h3 className="text-base font-bold text-red-900">
                                미납 수강생 및 회차 초과 확인 목록
                            </h3>
                            <p className="mt-0.5 text-xs sm:text-sm text-red-700">
                                당월 수강료가 아직 입금 매칭되지 않았거나 납부된 회차를 초과하여 출석한 학생 목록입니다.
                            </p>
                        </div>
                        <BillingSessionStatusTable
                            initialBillings={billings}
                            instructors={instructors}
                            role={role}
                            canEdit={canManage}
                            unpaidOnlyMode={true}
                        />
                    </div>
                )}

                {activeTab === 'deposits' && (
                    <div>
                        <div className="px-4 py-4 sm:px-6 border-b border-slate-100">
                            <h3 className="text-base font-semibold text-slate-900">
                                신한은행(SHB) 및 현금/외부이체 입금 대조 목록
                            </h3>
                            <p className="mt-0.5 text-xs sm:text-sm text-slate-500">
                                행에서 수강생명·담당 강사를 직접 입력 후 [저장]하거나 [✂ 분할]로 다과목·형제 합산 입금을 배정하면 청구 및 회차에 즉시 반영됩니다.
                            </p>
                        </div>
                        <DepositReconciliationTable
                            initialDeposits={deposits}
                            instructors={instructors}
                            students={students}
                            role={role}
                            canEdit={canManage}
                            externalManualTrigger={manualModalTrigger}
                        />
                    </div>
                )}
            </div>
        </div>
    );
}
