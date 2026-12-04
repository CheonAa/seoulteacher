'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Save, SlidersHorizontal } from 'lucide-react';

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
            <div className="text-[11px] font-bold text-indigo-900 flex items-center gap-1">
                <SlidersHorizontal className="w-3 h-3 text-indigo-600" />
                대표 원장 전용: 시작일 · 잔여 회차 직접 설정
            </div>
            <div className="grid grid-cols-2 gap-2">
                <div>
                    <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                        시작일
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
                        현재 잔여 회차
                    </label>
                    <input
                        type="number"
                        value={remaining}
                        onChange={(e) => setRemaining(e.target.value)}
                        className="w-full px-2 py-1 text-xs font-bold border border-slate-300 rounded bg-white text-black"
                    />
                </div>
            </div>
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
