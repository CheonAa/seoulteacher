'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';

export type StudentEnrollmentStatus = 'ENROLLED' | 'PAUSED' | 'WITHDRAWN';

const STATUS_OPTIONS: {
    value: StudentEnrollmentStatus;
    label: string;
    activeClass: string;
    badgeClass: string;
}[] = [
    {
        value: 'ENROLLED',
        label: '재원',
        activeClass: 'bg-emerald-600 text-white border-emerald-600 shadow-sm',
        badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200'
    },
    {
        value: 'PAUSED',
        label: '휴원',
        activeClass: 'bg-amber-500 text-white border-amber-500 shadow-sm',
        badgeClass: 'bg-amber-100 text-amber-800 border-amber-200'
    },
    {
        value: 'WITHDRAWN',
        label: '퇴원',
        activeClass: 'bg-rose-600 text-white border-rose-600 shadow-sm',
        badgeClass: 'bg-rose-100 text-rose-700 border-rose-200'
    }
];

export function normalizeStudentStatus(raw?: string | null): StudentEnrollmentStatus {
    if (raw === 'PAUSED') return 'PAUSED';
    if (raw === 'WITHDRAWN' || raw === 'CLOSED') return 'WITHDRAWN';
    return 'ENROLLED';
}

export default function StudentStatusSelector({
    studentId,
    initialStatus,
    canEdit
}: {
    studentId: string;
    initialStatus?: string | null;
    canEdit: boolean;
}) {
    const router = useRouter();
    const [status, setStatus] = useState<StudentEnrollmentStatus>(() =>
        normalizeStudentStatus(initialStatus)
    );
    const [saving, setSaving] = useState(false);
    const [savedFeedback, setSavedFeedback] = useState(false);

    useEffect(() => {
        setStatus(normalizeStudentStatus(initialStatus));
    }, [initialStatus]);

    const currentOption =
        STATUS_OPTIONS.find((opt) => opt.value === status) || STATUS_OPTIONS[0];

    if (!canEdit) {
        return (
            <span
                className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${currentOption.badgeClass}`}
            >
                {currentOption.label}
            </span>
        );
    }

    const handleSelect = async (next: StudentEnrollmentStatus) => {
        if (next === status || saving) return;
        const prev = status;
        setStatus(next);
        setSaving(true);
        setSavedFeedback(false);

        try {
            const res = await fetch(`/api/admin/students/${studentId}/status`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ enrollmentStatus: next })
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || '재원 상태 저장에 실패했습니다.');
            }
            setSavedFeedback(true);
            setTimeout(() => setSavedFeedback(false), 2000);
            router.refresh();
        } catch (err: any) {
            setStatus(prev);
            alert(err.message || '재원 상태 변경 중 오류가 발생했습니다.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {STATUS_OPTIONS.map((opt) => {
                    const isActive = status === opt.value;
                    return (
                        <button
                            key={opt.value}
                            type="button"
                            disabled={saving}
                            onClick={() => handleSelect(opt.value)}
                            className={`inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs font-bold border transition-all ${
                                isActive
                                    ? opt.activeClass
                                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white'
                            } disabled:opacity-50`}
                        >
                            {isActive && <Check className="w-3 h-3" />}
                            {opt.label}
                        </button>
                    );
                })}
            </div>
            {saving && <span className="text-[11px] text-slate-400">저장 중...</span>}
            {savedFeedback && !saving && (
                <span className="text-[11px] font-semibold text-emerald-600">변경됨</span>
            )}
        </div>
    );
}
