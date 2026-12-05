'use client';

import { useMemo, useState } from 'react';
import {
    BookOpen,
    Search,
    Printer,
    Pencil,
    Pin,
    Lightbulb,
    HelpCircle,
    PanelRightOpen
} from 'lucide-react';
import { useInstructorManual } from '@/lib/InstructorManualContext';

export default function InstructorFullManualPage() {
    const { manual, isOwner, openEditor, openDrawer } = useInstructorManual();
    const [searchTerm, setSearchTerm] = useState('');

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

    return (
        <div className="max-w-5xl mx-auto space-y-6 pb-12 print:max-w-none print:space-y-4 print:pb-0">
            {/* Top Banner Header */}
            <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-indigo-900 text-white rounded-2xl p-6 sm:p-8 shadow-md print:bg-white print:text-slate-900 print:border-b-2 print:border-slate-900 print:rounded-none print:shadow-none print:p-2">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-2">
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-400 text-slate-950 print:border print:border-slate-400">
                            <BookOpen className="w-3.5 h-3.5" />
                            INSTRUCTOR GUIDE
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                            {manual.manualTitle}
                        </h1>
                        <p className="text-sm text-blue-100 print:text-slate-600 max-w-2xl leading-relaxed">
                            {manual.manualSubtitle}
                        </p>
                        {manual.updatedAt && (
                            <p className="text-[11px] text-blue-300 print:text-slate-500">
                                최근 업데이트:{' '}
                                {new Date(manual.updatedAt).toLocaleDateString('ko-KR')}
                            </p>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
                        <button
                            type="button"
                            onClick={() => openDrawer()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-blue-800/80 hover:bg-blue-700 text-white border border-blue-600 transition-colors"
                        >
                            <PanelRightOpen className="w-4 h-4" />
                            우측 패널로 띄우기
                        </button>

                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold bg-white hover:bg-slate-100 text-slate-900 shadow-xs transition-colors"
                        >
                            <Printer className="w-4 h-4 text-blue-700" />
                            인쇄 / PDF 저장
                        </button>

                        {isOwner && (
                            <button
                                type="button"
                                onClick={() => openEditor()}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-sm transition-colors"
                            >
                                <Pencil className="w-4 h-4" />
                                매뉴얼 편집 (원장)
                            </button>
                        )}
                    </div>
                </div>
            </div>

            {/* Search & Quick Table of Contents */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 sm:p-5 space-y-4 print:hidden">
                <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="찾고 싶은 기능을 검색하세요 (예: 일별 출결, 잔여 회차, QR, 상담 기록, 차량 인쇄...)"
                        className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-300 bg-white text-black placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>

                {!searchTerm.trim() && (
                    <div className="space-y-2">
                        <div className="text-xs font-bold text-slate-500">목차 바로가기</div>
                        <div className="flex flex-wrap gap-2">
                            {manual.sections.map((sec, idx) => (
                                <a
                                    key={sec.id}
                                    href={`#${sec.id}`}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 hover:border-blue-200 transition-colors"
                                >
                                    <span className="text-blue-600 font-bold">{idx + 1}.</span>
                                    {sec.title}
                                </a>
                            ))}
                            {manual.faqs.length > 0 && (
                                <a
                                    href="#manual-faq"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 transition-colors"
                                >
                                    자주 묻는 질문 (FAQ)
                                </a>
                            )}
                        </div>
                    </div>
                )}
            </div>

            {/* Pinned Academy Operating Rules */}
            {manual.academyRules.visible && manual.academyRules.items.length > 0 && (
                <div className="bg-amber-50/90 border border-amber-300 rounded-xl p-5 sm:p-6 shadow-xs space-y-3 print:break-inside-avoid">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base sm:text-lg font-extrabold text-amber-950 flex items-center gap-2">
                            <Pin className="w-4 h-4 text-amber-600 shrink-0" />
                            {manual.academyRules.title}
                        </h2>
                        {isOwner && (
                            <button
                                type="button"
                                onClick={() => openEditor()}
                                className="text-xs font-bold text-purple-700 hover:underline inline-flex items-center gap-1 print:hidden"
                            >
                                <Pencil className="w-3.5 h-3.5" />
                                수칙 편집
                            </button>
                        )}
                    </div>
                    <ol className="space-y-2 text-xs sm:text-sm text-amber-950 pl-5 list-decimal leading-relaxed font-medium">
                        {manual.academyRules.items.map((rule, idx) => (
                            <li key={idx}>{rule}</li>
                        ))}
                    </ol>
                </div>
            )}

            {/* All Sections */}
            <div className="space-y-5">
                {filteredSections.length === 0 ? (
                    <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                        검색어와 일치하는 매뉴얼 항목이 없습니다.
                    </div>
                ) : (
                    filteredSections.map((sec, idx) => (
                        <section
                            key={sec.id}
                            id={sec.id}
                            className="scroll-mt-6 bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden print:break-inside-avoid print:shadow-none"
                        >
                            <div className="px-5 py-4 sm:px-6 bg-slate-50/80 border-b border-slate-200 flex items-start justify-between gap-3">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-blue-800">
                                            CHAPTER {idx + 1} · {sec.badge}
                                        </span>
                                    </div>
                                    <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                                        {sec.title}
                                    </h2>
                                    {sec.subtitle && (
                                        <p className="text-xs sm:text-sm text-slate-600">
                                            {sec.subtitle}
                                        </p>
                                    )}
                                </div>

                                {isOwner && (
                                    <button
                                        type="button"
                                        onClick={() => openEditor(sec.id)}
                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 shrink-0 print:hidden"
                                    >
                                        <Pencil className="w-3.5 h-3.5" />
                                        항목 편집
                                    </button>
                                )}
                            </div>

                            <div className="p-5 sm:p-6 space-y-4">
                                <div className="grid grid-cols-1 gap-3">
                                    {sec.steps.map((step, sIdx) => (
                                        <div
                                            key={sIdx}
                                            className="flex items-start gap-3.5 p-4 rounded-xl bg-slate-50/80 border border-slate-200/80"
                                        >
                                            <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                                                {sIdx + 1}
                                            </span>
                                            <div className="space-y-1 min-w-0">
                                                <h3 className="text-sm font-bold text-slate-900">
                                                    {step.title}
                                                </h3>
                                                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                                                    {step.description}
                                                </p>
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                {sec.tips.length > 0 && (
                                    <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                                        <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                                            <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
                                            참고 및 유의사항
                                        </div>
                                        <ul className="space-y-1 text-xs sm:text-sm text-amber-950 pl-5 list-disc leading-relaxed">
                                            {sec.tips.map((tip, tIdx) => (
                                                <li key={tIdx}>{tip}</li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </div>
                        </section>
                    ))
                )}
            </div>

            {/* FAQ Section */}
            {filteredFaqs.length > 0 && (
                <section
                    id="manual-faq"
                    className="scroll-mt-6 bg-white rounded-2xl border border-indigo-200 shadow-xs overflow-hidden print:break-inside-avoid print:shadow-none"
                >
                    <div className="px-5 py-4 sm:px-6 bg-indigo-50/70 border-b border-indigo-100 flex items-center justify-between gap-2">
                        <h2 className="text-lg font-bold text-indigo-950 flex items-center gap-2">
                            <HelpCircle className="w-5 h-5 text-indigo-600" />
                            자주 묻는 질문 (FAQ)
                        </h2>
                        {isOwner && (
                            <button
                                type="button"
                                onClick={() => openEditor()}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-white hover:bg-indigo-50 text-indigo-800 border border-indigo-200 print:hidden"
                            >
                                <Pencil className="w-3.5 h-3.5" />
                                FAQ 편집
                            </button>
                        )}
                    </div>
                    <div className="p-5 sm:p-6 divide-y divide-slate-100">
                        {filteredFaqs.map((faq, idx) => (
                            <div key={faq.id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                                <div className="text-sm font-bold text-slate-900">
                                    Q{idx + 1}. {faq.question}
                                </div>
                                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line pl-4 border-l-2 border-indigo-200">
                                    {faq.answer}
                                </p>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
