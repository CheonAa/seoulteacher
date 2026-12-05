'use client';

import Link from 'next/link';
import { X, BookOpen, PanelRightOpen, Pencil, Lightbulb, HelpCircle } from 'lucide-react';
import { useInstructorManual } from '@/lib/InstructorManualContext';

export default function ManualHelpPopupModal() {
    const {
        popupSectionId,
        closePopupHelp,
        openDrawer,
        openEditor,
        isOwner,
        findSection
    } = useInstructorManual();

    if (!popupSectionId) return null;

    const section = findSection(popupSectionId);
    if (!section) return null;

    return (
        <div
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 print:hidden"
            onClick={closePopupHelp}
        >
            <div
                className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]"
                onClick={(e) => e.stopPropagation()}
            >
                {/* Header */}
                <div className="px-5 py-4 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-start justify-between gap-3">
                    <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-400 text-slate-950">
                            <HelpCircle className="w-3.5 h-3.5" />
                            {section.badge || '기능 도움말'}
                        </div>
                        <h3 className="text-lg font-bold leading-snug">{section.title}</h3>
                        {section.subtitle && (
                            <p className="text-xs text-blue-100 leading-relaxed">
                                {section.subtitle}
                            </p>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={closePopupHelp}
                        className="p-1.5 rounded-lg text-blue-200 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                        aria-label="닫기"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="p-5 overflow-y-auto space-y-4">
                    {section.steps.length > 0 && (
                        <div className="space-y-2.5">
                            <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                단계별 사용 방법
                            </div>
                            {section.steps.map((step, idx) => (
                                <div
                                    key={idx}
                                    className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80"
                                >
                                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                                        {idx + 1}
                                    </span>
                                    <div className="space-y-1 min-w-0">
                                        <div className="text-sm font-bold text-slate-900">
                                            {step.title}
                                        </div>
                                        <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                                            {step.description}
                                        </p>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {section.tips.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-amber-50/80 border border-amber-200 space-y-1.5">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                                <Lightbulb className="w-4 h-4 text-amber-600 shrink-0" />
                                참고 및 유의사항
                            </div>
                            <ul className="space-y-1 text-xs text-amber-950/90 pl-5 list-disc leading-relaxed">
                                {section.tips.map((tip, i) => (
                                    <li key={i}>{tip}</li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                const id = section.id;
                                closePopupHelp();
                                openDrawer(id);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 transition-colors"
                        >
                            <PanelRightOpen className="w-3.5 h-3.5" />
                            화면 옆에 띄워 보기
                        </button>
                        <Link
                            href={`/instructor/manual#${section.id}`}
                            onClick={closePopupHelp}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 transition-colors"
                        >
                            <BookOpen className="w-3.5 h-3.5" />
                            전체 매뉴얼 이동
                        </Link>
                    </div>

                    <div className="flex items-center gap-2">
                        {isOwner && (
                            <button
                                type="button"
                                onClick={() => {
                                    const id = section.id;
                                    closePopupHelp();
                                    openEditor(id);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-xs transition-colors"
                            >
                                <Pencil className="w-3.5 h-3.5" />
                                이 도움말 편집
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={closePopupHelp}
                            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-900 text-white transition-colors"
                        >
                            닫기
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
