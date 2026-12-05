'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, SlidersHorizontal, Calendar } from 'lucide-react';

export default function OwnerEnrollmentBaseEditor({
    enrollmentId,
    initialStartDate,
    initialRemainingSessions
}: {
    enrollmentId: string;
    initialStartDate: string;
    initialRemainingSessions: number;
}) {
    const router = useRouter();
    const [startDate, setStartDate] = useState(initialStartDate);
    const [remaining, setRemaining] = useState(String(initialRemainingSessions));
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        setStartDate(initialStartDate);
    }, [initialStartDate]);

    useEffect(() => {
        setRemaining(String(initialRemainingSessions));
    }, [initialRemainingSessions]);

    const setToday = () => {
        const now = new Date();
        const shifted = new Date(now.getTime() + 7 * 60 * 60 * 1000);
        const ymd = `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(
            2,
            '0'
        )}-${String(shifted.getUTCDate()).padStart(2, '0')}`;
        setStartDate(ymd);
    };

    const handleSave = async () => {
        setSaving(true);
        try {
            const res = await fetch('/api/admin/enrollment/settlement-base', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    enrollmentId,
                    startDate,
                    remainingSessions: Number(remaining)
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '저장에 실패했습니다.');
            router.refresh();
        } catch (err: any) {
            alert(err.message || '저장 중 오류가 발생했습니다.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="mt-2 pt-2.5 border-t border-indigo-100 bg-indigo-50/40 rounded-md p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1">
                <div className="text-[11px] font-bold text-indigo-900 flex items-center gap-1">
                    <SlidersHorizontal className="w-3 h-3 text-indigo-600" />
                    강의 시작일 · 잔여 회차 수동 설정 (새로 시작)
                </div>
                <button
                    type="button"
                    onClick={setToday}
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                    title="강의 시작일을 오늘 날짜로 설정"
                >
                    <Calendar className="w-2.5 h-2.5" />
                    오늘
                </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
                <div>
                    <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                        강의 시작일 (기준일)
                    </label>
                    <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white text-black"
                    />
                </div>
                <div>
                    <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                        시작 잔여 회차 (회)
                    </label>
                    <input
                        type="number"
                        value={remaining}
                        onChange={(e) => setRemaining(e.target.value)}
                        className="w-full px-2 py-1 text-xs font-bold border border-slate-300 rounded bg-white text-black"
                    />
                </div>
            </div>

            <p className="text-[10px] text-indigo-900/80 leading-snug">
                입력한 시작일부터 해당 회차로 다시 시작되며, 시작일 이후 출결 체크 시마다 1회씩 자동 차감됩니다.
            </p>

            <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="w-full inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
            >
                <Save className="w-3 h-3" />
                {saving ? '반영 중...' : '시작일·잔여회차 저장'}
            </button>
        </div>
    );
}
