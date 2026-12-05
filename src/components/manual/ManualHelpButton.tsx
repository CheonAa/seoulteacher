'use client';

import { useInstructorManual } from '@/lib/InstructorManualContext';

export default function ManualHelpButton({
    sectionId,
    label,
    variant = 'default',
    className = ''
}: {
    sectionId: string;
    label?: string;
    variant?: 'default' | 'sidebar' | 'header';
    className?: string;
}) {
    const { openPopupHelp, findSection } = useInstructorManual();
    const section = findSection(sectionId);
    if (!section) return null;

    if (variant === 'sidebar') {
        return (
            <button
                type="button"
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openPopupHelp(section.id);
                }}
                title={`${section.title} 도움말 보기`}
                aria-label={`${section.title} 도움말`}
                className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[11px] font-extrabold bg-blue-800/80 hover:bg-amber-400 text-blue-200 hover:text-slate-950 border border-blue-600/80 hover:border-amber-300 transition-colors shrink-0 ${className}`}
            >
                ?
            </button>
        );
    }

    if (label) {
        return (
            <button
                type="button"
                onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    openPopupHelp(section.id);
                }}
                title={`${section.title} 도움말 팝업 열기`}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 shadow-xs transition-colors ${className}`}
            >
                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-amber-500 text-white text-[11px] font-black">
                    ?
                </span>
                <span>{label}</span>
            </button>
        );
    }

    return (
        <button
            type="button"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openPopupHelp(section.id);
            }}
            title={`${section.title} 도움말 보기`}
            aria-label={`${section.title} 도움말`}
            className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-black bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 shadow-xs transition-colors shrink-0 ${className}`}
        >
            ?
        </button>
    );
}
