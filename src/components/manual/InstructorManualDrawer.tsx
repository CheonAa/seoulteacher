'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    X,
    Search,
    BookOpen,
    ChevronDown,
    ChevronUp,
    Lightbulb,
    Pencil,
    ExternalLink,
    Pin,
    HelpCircle
} from 'lucide-react';
import { useInstructorManual } from '@/lib/InstructorManualContext';

function resolveDefaultSectionForPath(pathname: string): string {
    if (pathname.startsWith('/admin/attendance') || pathname.startsWith('/instructor/attendance')) {
        return 'attendance';
    }
    if (pathname.startsWith('/scanner')) return 'scanner';
    if (pathname.startsWith('/admin/students/') && pathname !== '/admin/students/new') {
        return 'consultations';
    }
    if (pathname.startsWith('/admin/students')) return 'students';
    if (pathname.startsWith('/shuttles') || pathname.startsWith('/admin/shuttles')) return 'shuttles';
    if (pathname.startsWith('/admin/notices')) return 'notices';
    if (pathname.startsWith('/admin/courses')) return 'courses';
    if (pathname.startsWith('/admin/billing')) return 'billing';
    return 'dashboard';
}

export default function InstructorManualDrawer() {
    const pathname = usePathname();
    const {
        manual,
        isOwner,
        isDrawerOpen,
        drawerFocusSectionId,
        closeDrawer,
        openEditor
    } = useInstructorManual();

    const [searchTerm, setSearchTerm] = useState('');
    const [openIds, setOpenIds] = useState<Record<string, boolean>>({});

    useEffect(() => {
        if (!isDrawerOpen) return;
        const targetId = drawerFocusSectionId || resolveDefaultSectionForPath(pathname);
        setOpenIds((prev) => ({
            ...prev,
            [targetId]: true
        }));
    }, [isDrawerOpen, drawerFocusSectionId, pathname]);

    const filteredSections = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return manual.sections;
        return manual.sections.filter((sec) => {
            if (sec.title.toLowerCase().includes(q) || sec.subtitle.toLowerCase().includes(q)) {
                return true;
            }
            if (
                sec.steps.some(
                    (st) =>
                        st.title.toLowerCase().includes(q) ||
                        st.description.toLowerCase().includes(q)
                )
            ) {
                return true;
            }
            return sec.tips.some((t) => t.toLowerCase().includes(q));
        });
    }, [manual.sections, searchTerm]);

    const filteredFaqs = useMemo(() => {
        const q = searchTerm.trim().toLowerCase();
        if (!q) return manual.faqs;
        return manual.faqs.filter(
            (f) =>
                f.question.toLowerCase().includes(q) || f.answer.toLowerCase().includes(q)
        );
    }, [manual.faqs, searchTerm]);

    if (!isDrawerOpen) return null;

    const toggleSection = (id: string) => {
        setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
    };

    return (
        <>
            {/* 모바일에서만 반투명 배경 표시, 데스크탑에서는 화면을 가리지 않고 우측에 도킹 */}
            <div
                className="fixed inset-0 z-40 bg-slate-900/30 sm:hidden print:hidden"
                onClick={closeDrawer}
            />

            <aside className="fixed inset-y-0 right-0 z-50 w-full sm:w-[430px] md:w-[470px] bg-white shadow-2xl border-l border-slate-200 flex flex-col print:hidden animate-in slide-in-from-right duration-200">
                {/* Drawer Header */}
                <div className="px-5 py-4 bg-blue-950 text-white flex items-start justify-between gap-3 shrink-0">
                    <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2">
                            <BookOpen className="w-4 h-4 text-amber-300 shrink-0" />
                            <h2 className="text-base font-bold truncate">
                                {manual.manualTitle}
                            </h2>
                        </div>
                        <p className="text-xs text-blue-200 line-clamp-2">
                            현재 작업 화면을 보면서 바로 따라 할 수 있는 강사 가이드입니다.
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={closeDrawer}
                        className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-blue-800/70 transition-colors shrink-0"
                        title="설명서 닫기"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Action & Search Bar */}
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 space-y-2.5 shrink-0">
                    <div className="flex items-center justify-between gap-2">
                        <Link
                            href="/instructor/manual"
                            onClick={closeDrawer}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 shadow-xs transition-colors"
                        >
                            <ExternalLink className="w-3.5 h-3.5" />
                            전체 매뉴얼 · 인쇄 화면 열기
                        </Link>

                        {isOwner && (
                            <button
                                type="button"
                                onClick={() => openEditor()}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-xs transition-colors"
                            >
                                <Pencil className="w-3.5 h-3.5" />
                                매뉴얼 편집 (원장)
                            </button>
                        )}
                    </div>

                    <div className="relative">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                            type="text"
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            placeholder="출결, 잔여회차, QR, 상담, 차량 등 키워드 검색..."
                            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 bg-white text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                    </div>
                </div>

                {/* Scrollable Manual Content */}
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {/* Academy Rules Box */}
                    {manual.academyRules.visible &&
                        manual.academyRules.items.length > 0 &&
                        !searchTerm.trim() && (
                            <div className="rounded-xl bg-amber-50/90 border border-amber-200 p-3.5 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                    <h3 className="text-xs sm:text-sm font-bold text-amber-950 flex items-center gap-1.5">
                                        <Pin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                        {manual.academyRules.title}
                                    </h3>
                                </div>
                                <ul className="space-y-1.5 text-xs text-amber-900 pl-4 list-disc leading-relaxed">
                                    {manual.academyRules.items.map((rule, idx) => (
                                        <li key={idx}>{rule}</li>
                                    ))}
                                </ul>
                            </div>
                        )}

                    {/* Sections Accordion */}
                    <div className="space-y-2.5">
                        <div className="text-xs font-bold text-slate-500 px-1">
                            항목별 사용 가이드 ({filteredSections.length})
                        </div>

                        {filteredSections.length === 0 ? (
                            <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                                검색어와 일치하는 매뉴얼 항목이 없습니다.
                            </div>
                        ) : (
                            filteredSections.map((sec) => {
                                const isOpen =
                                    Boolean(searchTerm.trim()) || Boolean(openIds[sec.id]);
                                return (
                                    <div
                                        key={sec.id}
                                        className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => toggleSection(sec.id)}
                                            className="w-full px-4 py-3 text-left flex items-center justify-between gap-2 bg-slate-50/70 hover:bg-slate-100/80 transition-colors"
                                        >
                                            <div className="min-w-0">
                                                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 mb-1">
                                                    {sec.badge}
                                                </span>
                                                <div className="text-sm font-bold text-slate-900">
                                                    {sec.title}
                                                </div>
                                            </div>
                                            {isOpen ? (
                                                <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                                            ) : (
                                                <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                                            )}
                                        </button>

                                        {isOpen && (
                                            <div className="p-4 space-y-3 border-t border-slate-100">
                                                {sec.subtitle && (
                                                    <p className="text-xs text-slate-600 leading-relaxed">
                                                        {sec.subtitle}
                                                    </p>
                                                )}

                                                <div className="space-y-2">
                                                    {sec.steps.map((st, sIdx) => (
                                                        <div
                                                            key={sIdx}
                                                            className="flex items-start gap-2.5 p-2.5 rounded-lg bg-slate-50 border border-slate-200/70"
                                                        >
                                                            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                                                                {sIdx + 1}
                                                            </span>
                                                            <div className="space-y-0.5 min-w-0">
                                                                <div className="text-xs font-bold text-slate-900">
                                                                    {st.title}
                                                                </div>
                                                                <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                                                                    {st.description}
                                                                </p>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>

                                                {sec.tips.length > 0 && (
                                                    <div className="p-2.5 rounded-lg bg-amber-50/70 border border-amber-200/80 space-y-1">
                                                        <div className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                                                            <Lightbulb className="w-3.5 h-3.5 text-amber-600" />
                                                            핵심 팁
                                                        </div>
                                                        <ul className="space-y-0.5 text-[11px] text-amber-950 pl-4 list-disc leading-relaxed">
                                                            {sec.tips.map((tip, tIdx) => (
                                                                <li key={tIdx}>{tip}</li>
                                                            ))}
                                                        </ul>
                                                    </div>
                                                )}

                                                {isOwner && (
                                                    <div className="pt-1 flex justify-end">
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditor(sec.id)}
                                                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-purple-700 hover:text-purple-900"
                                                        >
                                                            <Pencil className="w-3 h-3" />이 항목 내용 수정
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* FAQs */}
                    {filteredFaqs.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-slate-200">
                            <div className="text-xs font-bold text-slate-500 px-1 flex items-center gap-1">
                                <HelpCircle className="w-3.5 h-3.5 text-indigo-600" />
                                자주 묻는 질문 (FAQ)
                            </div>
                            {filteredFaqs.map((faq) => (
                                <div
                                    key={faq.id}
                                    className="p-3.5 rounded-xl bg-indigo-50/40 border border-indigo-100 space-y-1.5"
                                >
                                    <div className="text-xs font-bold text-indigo-950">
                                        Q. {faq.question}
                                    </div>
                                    <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                                        {faq.answer}
                                    </p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </aside>
        </>
    );
}
