'use client';

import { useState, useEffect } from 'react';
import { SlidersHorizontal, Save, RotateCcw, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import {
    DEFAULT_MENU_ITEMS,
    MenuConfigItem,
    SIDEBAR_CONFIG_SETTING_KEY,
    StaffRole,
    parseSidebarMenuConfig,
    serializeSidebarMenuConfig
} from '@/lib/menuConfig';

const ROLE_LABELS: { role: StaffRole; label: string; badgeClass: string }[] = [
    { role: 'OWNER', label: '대표원장', badgeClass: 'bg-purple-50 text-purple-800 border-purple-200' },
    { role: 'ADMIN', label: '관리자', badgeClass: 'bg-blue-50 text-blue-800 border-blue-200' },
    { role: 'INSTRUCTOR', label: '강사', badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
];

export default function SidebarMenuSettingsSection() {
    const [menuItems, setMenuItems] = useState<MenuConfigItem[]>(
        DEFAULT_MENU_ITEMS.map((i) => ({ ...i, roles: [...i.roles] }))
    );
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [previewRole, setPreviewRole] = useState<StaffRole>('ADMIN');
    const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    useEffect(() => {
        const load = async () => {
            try {
                const res = await fetch('/api/settings');
                if (res.ok) {
                    const data = await res.json();
                    setMenuItems(parseSidebarMenuConfig(data[SIDEBAR_CONFIG_SETTING_KEY]));
                }
            } catch (err) {
                console.error('Failed to load sidebar menu config', err);
            } finally {
                setLoading(false);
            }
        };
        load();
    }, []);

    const toggleVisible = (index: number) => {
        setMenuItems((prev) => {
            const next = [...prev];
            const item = { ...next[index] };
            if (item.lockOwner) return prev;
            item.visible = !item.visible;
            next[index] = item;
            return next;
        });
    };

    const toggleRole = (index: number, role: StaffRole) => {
        setMenuItems((prev) => {
            const next = [...prev];
            const item = { ...next[index], roles: [...next[index].roles] };
            if (item.lockOwner && role === 'OWNER') return prev;

            if (item.roles.includes(role)) {
                item.roles = item.roles.filter((r) => r !== role);
            } else {
                item.roles.push(role);
            }
            next[index] = item;
            return next;
        });
    };

    const handleResetDefaults = () => {
        if (!confirm('왼쪽 메뉴 노출 및 권한 설정을 초기 기본값으로 되돌리시겠습니까?')) return;
        setMenuItems(DEFAULT_MENU_ITEMS.map((i) => ({ ...i, roles: [...i.roles] })));
        setNotice(null);
    };

    const handleSave = async () => {
        setSaving(true);
        setNotice(null);
        try {
            const serialized = serializeSidebarMenuConfig(menuItems);
            const res = await fetch('/api/settings', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    [SIDEBAR_CONFIG_SETTING_KEY]: serialized
                })
            });

            if (!res.ok) throw new Error('저장에 실패했습니다.');

            window.dispatchEvent(new Event('sidebar-config-updated'));
            setNotice({
                type: 'success',
                text: '왼쪽 메뉴 노출 여부 및 역할별(강사·관리자·대표원장) 권한 설정이 즉시 반영되었습니다.'
            });
        } catch (err: any) {
            setNotice({
                type: 'error',
                text: err.message || '메뉴 설정 저장 중 오류가 발생했습니다.'
            });
        } finally {
            setSaving(false);
        }
    };

    const previewMenus = menuItems.filter(
        (m) => m.visible && m.roles.includes(previewRole)
    );

    return (
        <div
            id="menu-config"
            className="bg-white shadow rounded-lg border border-blue-200 overflow-hidden scroll-mt-6"
        >
            <div className="px-4 py-5 sm:px-6 border-b border-slate-200 bg-blue-50/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                    <h3 className="text-lg leading-6 font-bold text-slate-900 flex items-center gap-2">
                        <SlidersHorizontal className="w-5 h-5 text-blue-600" />
                        좌측 메뉴 노출 및 역할별 권한 설정 (대표원장 전용)
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600">
                        왼쪽 사이드바의 각 메뉴 항목을 체크해 보이기/숨기기를 전환하고, <strong>강사 · 관리자 · 대표원장</strong> 중 누구에게 보여질지 설정합니다.
                    </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                    <button
                        type="button"
                        onClick={handleResetDefaults}
                        className="inline-flex items-center px-3 py-2 border border-slate-300 text-xs sm:text-sm font-medium rounded-md text-slate-700 bg-white hover:bg-slate-50 gap-1.5"
                    >
                        <RotateCcw className="w-4 h-4 text-slate-500" />
                        기본값 복원
                    </button>
                    <button
                        type="button"
                        disabled={saving || loading}
                        onClick={handleSave}
                        className="inline-flex items-center px-4 py-2 border border-transparent text-xs sm:text-sm font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 shadow-sm gap-1.5"
                    >
                        <Save className="w-4 h-4" />
                        {saving ? '저장 중...' : '메뉴 설정 저장'}
                    </button>
                </div>
            </div>

            {notice && (
                <div
                    className={`mx-4 sm:mx-6 mt-4 p-3 rounded-md text-sm font-medium border ${
                        notice.type === 'success'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-red-50 text-red-800 border-red-200'
                    }`}
                >
                    {notice.text}
                </div>
            )}

            <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Table: Checkboxes */}
                <div className="lg:col-span-9 overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50">
                            <tr>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-slate-600 whitespace-nowrap w-24">
                                    메뉴 표시
                                </th>
                                <th className="px-4 py-3 text-left text-xs font-semibold text-slate-600">
                                    왼쪽 메뉴 항목
                                </th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-purple-700 whitespace-nowrap">
                                    대표원장 (OWNER)
                                </th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-blue-700 whitespace-nowrap">
                                    관리자 (ADMIN)
                                </th>
                                <th className="px-4 py-3 text-center text-xs font-semibold text-emerald-700 whitespace-nowrap">
                                    강사 (INSTRUCTOR)
                                </th>
                            </tr>
                        </thead>
                        <tbody className="bg-white divide-y divide-slate-200">
                            {menuItems.map((item, idx) => (
                                <tr
                                    key={item.key}
                                    className={`transition-colors ${
                                        !item.visible ? 'bg-slate-50/80 opacity-60' : 'hover:bg-slate-50/50'
                                    }`}
                                >
                                    <td className="px-4 py-3 text-center whitespace-nowrap">
                                        <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                            <input
                                                type="checkbox"
                                                checked={item.visible}
                                                disabled={item.lockOwner}
                                                onChange={() => toggleVisible(idx)}
                                                className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                                            />
                                            {item.visible ? (
                                                <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-700">
                                                    <Eye className="w-3.5 h-3.5" /> 표시
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-0.5 text-xs font-medium text-slate-500">
                                                    <EyeOff className="w-3.5 h-3.5" /> 숨김
                                                </span>
                                            )}
                                        </label>
                                    </td>

                                    <td className="px-4 py-3">
                                        <div className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                                            {item.label}
                                            {item.lockOwner && (
                                                <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                                                    원장 필수 고정
                                                </span>
                                            )}
                                        </div>
                                        <div className="text-xs text-slate-500 mt-0.5">{item.description}</div>
                                    </td>

                                    {ROLE_LABELS.map(({ role, label }) => {
                                        const checked = item.roles.includes(role);
                                        const locked = Boolean(item.lockOwner && role === 'OWNER');
                                        return (
                                            <td key={role} className="px-4 py-3 text-center whitespace-nowrap">
                                                <label className="inline-flex items-center justify-center gap-1.5 cursor-pointer select-none">
                                                    <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        disabled={!item.visible || locked}
                                                        onChange={() => toggleRole(idx, role)}
                                                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                                                    />
                                                    <span className="text-xs text-slate-700">{label}</span>
                                                </label>
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>

                {/* Right Column: Live Role Sidebar Preview */}
                <div className="lg:col-span-3 flex flex-col">
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex-1">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-3">
                            <ShieldCheck className="w-4 h-4 text-blue-600" />
                            역할별 노출 메뉴 미리보기
                        </div>

                        <div className="grid grid-cols-3 gap-1 mb-4 bg-slate-200/70 p-1 rounded-md">
                            {ROLE_LABELS.map(({ role, label }) => (
                                <button
                                    key={role}
                                    type="button"
                                    onClick={() => setPreviewRole(role)}
                                    className={`py-1.5 text-xs font-semibold rounded transition-colors ${
                                        previewRole === role
                                            ? 'bg-white text-blue-700 shadow-sm'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        <div className="bg-blue-900 text-white rounded-lg p-3 space-y-1 shadow-inner min-h-[260px]">
                            <div className="text-[11px] font-semibold text-blue-300 px-2 pb-2 border-b border-blue-800 mb-2">
                                {ROLE_LABELS.find((r) => r.role === previewRole)?.label} 로그인 시 좌측 메뉴 ({previewMenus.length}개)
                            </div>
                            {previewMenus.length === 0 ? (
                                <div className="text-xs text-blue-200/70 py-8 text-center">
                                    표시될 메뉴가 없습니다.
                                </div>
                            ) : (
                                previewMenus.map((m) => (
                                    <div
                                        key={m.key}
                                        className="px-2.5 py-1.5 rounded text-xs font-medium bg-blue-800/60 text-blue-50 flex items-center gap-2"
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-300" />
                                        {m.label}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
