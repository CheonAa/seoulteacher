'use client';

import { useEffect, useState } from 'react';
import {
    X,
    Save,
    RotateCcw,
    Plus,
    Trash2,
    ArrowUp,
    ArrowDown,
    Pencil
} from 'lucide-react';
import { InstructorManualData, ManualSection } from '@/lib/instructorManual';
import { useInstructorManual } from '@/lib/InstructorManualContext';

export default function InstructorManualEditorModal() {
    const {
        manual,
        isOwner,
        isEditorOpen,
        editorTargetSectionId,
        savingManual,
        closeEditor,
        saveManual,
        resetManual
    } = useInstructorManual();

    const [draft, setDraft] = useState<InstructorManualData>(manual);
    const [activeTab, setActiveTab] = useState<'sections' | 'rules' | 'faqs'>('sections');
    const [selectedSecIdx, setSelectedSecIdx] = useState<number>(0);

    useEffect(() => {
        if (!isEditorOpen) return;
        const cloned: InstructorManualData = JSON.parse(JSON.stringify(manual));
        setDraft(cloned);

        if (editorTargetSectionId) {
            const idx = cloned.sections.findIndex((s) => s.id === editorTargetSectionId);
            if (idx >= 0) {
                setActiveTab('sections');
                setSelectedSecIdx(idx);
                return;
            }
        }
        setSelectedSecIdx(0);
    }, [isEditorOpen, manual, editorTargetSectionId]);

    if (!isOwner || !isEditorOpen) return null;

    const currentSection: ManualSection | undefined = draft.sections[selectedSecIdx];

    const updateCurrentSection = (updater: (sec: ManualSection) => ManualSection) => {
        setDraft((prev) => {
            const nextSections = [...prev.sections];
            if (!nextSections[selectedSecIdx]) return prev;
            nextSections[selectedSecIdx] = updater({
                ...nextSections[selectedSecIdx],
                steps: [...nextSections[selectedSecIdx].steps],
                tips: [...nextSections[selectedSecIdx].tips]
            });
            return { ...prev, sections: nextSections };
        });
    };

    const handleAddSection = () => {
        const newSec: ManualSection = {
            id: `custom-${Date.now()}`,
            badge: '추가 안내',
            title: '새 매뉴얼 항목',
            subtitle: '항목에 대한 한 줄 설명을 입력해 주세요.',
            steps: [{ title: '1단계 제목', description: '상세 안내 내용을 입력해 주세요.' }],
            tips: []
        };
        setDraft((prev) => ({
            ...prev,
            sections: [...prev.sections, newSec]
        }));
        setSelectedSecIdx(draft.sections.length);
    };

    const handleDeleteSection = (idx: number) => {
        if (draft.sections.length <= 1) {
            alert('최소 1개 이상의 매뉴얼 항목이 필요합니다.');
            return;
        }
        if (!confirm(`'${draft.sections[idx].title}' 항목을 삭제하시겠습니까?`)) return;
        setDraft((prev) => {
            const nextSections = prev.sections.filter((_, i) => i !== idx);
            return { ...prev, sections: nextSections };
        });
        setSelectedSecIdx((prevIdx) => Math.max(0, prevIdx - 1));
    };

    const handleMoveSection = (idx: number, dir: -1 | 1) => {
        const target = idx + dir;
        if (target < 0 || target >= draft.sections.length) return;
        setDraft((prev) => {
            const nextSections = [...prev.sections];
            const [moved] = nextSections.splice(idx, 1);
            nextSections.splice(target, 0, moved);
            return { ...prev, sections: nextSections };
        });
        setSelectedSecIdx(target);
    };

    const handleSaveClick = async () => {
        const ok = await saveManual(draft);
        if (ok) {
            closeEditor();
        }
    };

    const handleResetClick = async () => {
        if (
            !confirm(
                '매뉴얼의 모든 항목·수칙·FAQ를 초기 기본 내용으로 되돌리시겠습니까?'
            )
        ) {
            return;
        }
        const ok = await resetManual();
        if (ok) {
            closeEditor();
        }
    };

    return (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 print:hidden">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden">
                {/* Header */}
                <div className="px-6 py-4 bg-purple-950 text-white flex items-center justify-between gap-3 shrink-0">
                    <div className="flex items-center gap-2.5">
                        <Pencil className="w-5 h-5 text-amber-300" />
                        <div>
                            <h2 className="text-base sm:text-lg font-bold">
                                강사 매뉴얼 &amp; ? 도움말 편집 (대표원장 전용)
                            </h2>
                            <p className="text-xs text-purple-200">
                                여기서 수정·저장한 내용은 각 항목의 ? 팝업 도움말, 우측 슬라이드 설명서, 전체 매뉴얼 페이지에 즉시 반영됩니다.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={closeEditor}
                        className="p-1.5 rounded-lg text-purple-200 hover:text-white hover:bg-white/10 transition-colors"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Tabs */}
                <div className="px-6 pt-3 bg-slate-50 border-b border-slate-200 flex gap-2 shrink-0 overflow-x-auto">
                    {(
                        [
                            { id: 'sections', label: `항목별 도움말 · 챕터 (${draft.sections.length})` },
                            { id: 'rules', label: '상단 필수 운영 수칙 · 제목' },
                            { id: 'faqs', label: `자주 묻는 질문 FAQ (${draft.faqs.length})` }
                        ] as const
                    ).map((t) => (
                        <button
                            key={t.id}
                            type="button"
                            onClick={() => setActiveTab(t.id)}
                            className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-t-lg border-b-2 transition-colors whitespace-nowrap ${
                                activeTab === t.id
                                    ? 'bg-white text-purple-800 border-purple-600'
                                    : 'text-slate-600 border-transparent hover:text-slate-900'
                            }`}
                        >
                            {t.label}
                        </button>
                    ))}
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-5 sm:p-6">
                    {/* TAB 1: Sections */}
                    {activeTab === 'sections' && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                            {/* Section List */}
                            <div className="lg:col-span-4 space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/70 h-fit">
                                <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-bold text-slate-700">
                                        편집할 항목 선택
                                    </span>
                                    <button
                                        type="button"
                                        onClick={handleAddSection}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white"
                                    >
                                        <Plus className="w-3.5 h-3.5" /> 항목 추가
                                    </button>
                                </div>

                                <div className="space-y-1.5 max-h-[52vh] overflow-y-auto pr-1">
                                    {draft.sections.map((sec, idx) => (
                                        <div
                                            key={sec.id}
                                            onClick={() => setSelectedSecIdx(idx)}
                                            className={`p-2.5 rounded-lg border cursor-pointer transition-colors flex items-center justify-between gap-2 ${
                                                selectedSecIdx === idx
                                                    ? 'bg-purple-50 border-purple-400 text-purple-950'
                                                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                                            }`}
                                        >
                                            <div className="min-w-0">
                                                <div className="text-[10px] font-bold text-purple-700">
                                                    {sec.badge}
                                                </div>
                                                <div className="text-xs font-bold truncate">
                                                    {sec.title}
                                                </div>
                                            </div>
                                            <div
                                                className="flex items-center gap-0.5 shrink-0"
                                                onClick={(e) => e.stopPropagation()}
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => handleMoveSection(idx, -1)}
                                                    disabled={idx === 0}
                                                    className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                                    title="위로 이동"
                                                >
                                                    <ArrowUp className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleMoveSection(idx, 1)}
                                                    disabled={idx === draft.sections.length - 1}
                                                    className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                                    title="아래로 이동"
                                                >
                                                    <ArrowDown className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleDeleteSection(idx)}
                                                    className="p-1 text-slate-400 hover:text-red-600"
                                                    title="항목 삭제"
                                                >
                                                    <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            {/* Selected Section Form */}
                            {currentSection && (
                                <div className="lg:col-span-8 space-y-5">
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                        <div>
                                            <label className="block text-xs font-bold text-slate-700 mb-1">
                                                구분 배지명
                                            </label>
                                            <input
                                                type="text"
                                                value={currentSection.badge}
                                                onChange={(e) =>
                                                    updateCurrentSection((s) => ({
                                                        ...s,
                                                        badge: e.target.value
                                                    }))
                                                }
                                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-black"
                                            />
                                        </div>
                                        <div className="sm:col-span-2">
                                            <label className="block text-xs font-bold text-slate-700 mb-1">
                                                항목 제목 (? 팝업 및 챕터 제목)
                                            </label>
                                            <input
                                                type="text"
                                                value={currentSection.title}
                                                onChange={(e) =>
                                                    updateCurrentSection((s) => ({
                                                        ...s,
                                                        title: e.target.value
                                                    }))
                                                }
                                                className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg bg-white text-black"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-700 mb-1">
                                            한 줄 요약 설명
                                        </label>
                                        <input
                                            type="text"
                                            value={currentSection.subtitle}
                                            onChange={(e) =>
                                                updateCurrentSection((s) => ({
                                                    ...s,
                                                    subtitle: e.target.value
                                                }))
                                            }
                                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-black"
                                        />
                                    </div>

                                    {/* Steps */}
                                    <div className="space-y-2.5">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-bold text-slate-700">
                                                단계별 상세 안내 ({currentSection.steps.length}단계)
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateCurrentSection((s) => ({
                                                        ...s,
                                                        steps: [
                                                            ...s.steps,
                                                            { title: '', description: '' }
                                                        ]
                                                    }))
                                                }
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100"
                                            >
                                                <Plus className="w-3.5 h-3.5" /> 단계 추가
                                            </button>
                                        </div>

                                        {currentSection.steps.map((step, stIdx) => (
                                            <div
                                                key={stIdx}
                                                className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-bold text-blue-700">
                                                        STEP {stIdx + 1}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            updateCurrentSection((s) => ({
                                                                ...s,
                                                                steps: s.steps.filter(
                                                                    (_, i) => i !== stIdx
                                                                )
                                                            }))
                                                        }
                                                        className="text-xs text-red-600 hover:underline inline-flex items-center gap-0.5"
                                                    >
                                                        <Trash2 className="w-3 h-3" /> 삭제
                                                    </button>
                                                </div>
                                                <input
                                                    type="text"
                                                    placeholder="단계 소제목 (예: 날짜 칸 클릭으로 하루 단위 즉시 체크)"
                                                    value={step.title}
                                                    onChange={(e) =>
                                                        updateCurrentSection((s) => {
                                                            const steps = [...s.steps];
                                                            steps[stIdx] = {
                                                                ...steps[stIdx],
                                                                title: e.target.value
                                                            };
                                                            return { ...s, steps };
                                                        })
                                                    }
                                                    className="w-full px-3 py-1.5 text-xs sm:text-sm font-semibold border border-slate-300 rounded-md bg-white text-black"
                                                />
                                                <textarea
                                                    rows={2}
                                                    placeholder="단계 상세 설명"
                                                    value={step.description}
                                                    onChange={(e) =>
                                                        updateCurrentSection((s) => {
                                                            const steps = [...s.steps];
                                                            steps[stIdx] = {
                                                                ...steps[stIdx],
                                                                description: e.target.value
                                                            };
                                                            return { ...s, steps };
                                                        })
                                                    }
                                                    className="w-full px-3 py-1.5 text-xs sm:text-sm border border-slate-300 rounded-md bg-white text-black"
                                                />
                                            </div>
                                        ))}
                                    </div>

                                    {/* Tips */}
                                    <div className="space-y-2">
                                        <div className="flex items-center justify-between">
                                            <label className="text-xs font-bold text-slate-700">
                                                참고 팁 · 주의사항 ({currentSection.tips.length}개)
                                            </label>
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    updateCurrentSection((s) => ({
                                                        ...s,
                                                        tips: [...s.tips, '']
                                                    }))
                                                }
                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                                            >
                                                <Plus className="w-3.5 h-3.5" /> 팁 추가
                                            </button>
                                        </div>

                                        {currentSection.tips.map((tip, tIdx) => (
                                            <div key={tIdx} className="flex items-center gap-2">
                                                <input
                                                    type="text"
                                                    value={tip}
                                                    placeholder="참고 팁 내용을 입력하세요."
                                                    onChange={(e) =>
                                                        updateCurrentSection((s) => {
                                                            const tips = [...s.tips];
                                                            tips[tIdx] = e.target.value;
                                                            return { ...s, tips };
                                                        })
                                                    }
                                                    className="flex-1 px-3 py-1.5 text-xs sm:text-sm border border-slate-300 rounded-md bg-white text-black"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        updateCurrentSection((s) => ({
                                                            ...s,
                                                            tips: s.tips.filter(
                                                                (_, i) => i !== tIdx
                                                            )
                                                        }))
                                                    }
                                                    className="p-1.5 text-slate-400 hover:text-red-600"
                                                    title="팁 삭제"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* TAB 2: Academy Rules & Title */}
                    {activeTab === 'rules' && (
                        <div className="space-y-6 max-w-3xl">
                            <div className="grid grid-cols-1 gap-4">
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        전체 매뉴얼 메인 제목
                                    </label>
                                    <input
                                        type="text"
                                        value={draft.manualTitle}
                                        onChange={(e) =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                manualTitle: e.target.value
                                            }))
                                        }
                                        className="w-full px-3 py-2 text-sm font-bold border border-slate-300 rounded-lg bg-white text-black"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-700 mb-1">
                                        매뉴얼 상단 안내 문구
                                    </label>
                                    <input
                                        type="text"
                                        value={draft.manualSubtitle}
                                        onChange={(e) =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                manualSubtitle: e.target.value
                                            }))
                                        }
                                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-black"
                                    />
                                </div>
                            </div>

                            <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 space-y-4">
                                <div className="flex items-center justify-between">
                                    <label className="inline-flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={draft.academyRules.visible}
                                            onChange={(e) =>
                                                setDraft((prev) => ({
                                                    ...prev,
                                                    academyRules: {
                                                        ...prev.academyRules,
                                                        visible: e.target.checked
                                                    }
                                                }))
                                            }
                                            className="w-4 h-4 rounded border-slate-300 text-amber-600"
                                        />
                                        <span className="text-sm font-bold text-amber-950">
                                            매뉴얼 상단에 학원 필수 운영 수칙 박스 표시
                                        </span>
                                    </label>

                                    <button
                                        type="button"
                                        onClick={() =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                academyRules: {
                                                    ...prev.academyRules,
                                                    items: [...prev.academyRules.items, '']
                                                }
                                            }))
                                        }
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
                                    >
                                        <Plus className="w-3.5 h-3.5" /> 수칙 추가
                                    </button>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-amber-900 mb-1">
                                        운영 수칙 박스 제목
                                    </label>
                                    <input
                                        type="text"
                                        value={draft.academyRules.title}
                                        onChange={(e) =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                academyRules: {
                                                    ...prev.academyRules,
                                                    title: e.target.value
                                                }
                                            }))
                                        }
                                        className="w-full px-3 py-2 text-sm font-semibold border border-amber-300 rounded-lg bg-white text-black"
                                    />
                                </div>

                                <div className="space-y-2">
                                    {draft.academyRules.items.map((item, idx) => (
                                        <div key={idx} className="flex items-center gap-2">
                                            <span className="text-xs font-bold text-amber-800 w-5">
                                                {idx + 1}.
                                            </span>
                                            <input
                                                type="text"
                                                value={item}
                                                placeholder="강사 운영 수칙 문구를 입력하세요."
                                                onChange={(e) =>
                                                    setDraft((prev) => {
                                                        const items = [
                                                            ...prev.academyRules.items
                                                        ];
                                                        items[idx] = e.target.value;
                                                        return {
                                                            ...prev,
                                                            academyRules: {
                                                                ...prev.academyRules,
                                                                items
                                                            }
                                                        };
                                                    })
                                                }
                                                className="flex-1 px-3 py-1.5 text-xs sm:text-sm border border-amber-300 rounded-md bg-white text-black"
                                            />
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setDraft((prev) => ({
                                                        ...prev,
                                                        academyRules: {
                                                            ...prev.academyRules,
                                                            items: prev.academyRules.items.filter(
                                                                (_, i) => i !== idx
                                                            )
                                                        }
                                                    }))
                                                }
                                                className="p-1.5 text-slate-400 hover:text-red-600"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TAB 3: FAQs */}
                    {activeTab === 'faqs' && (
                        <div className="space-y-4 max-w-3xl">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-slate-600">
                                    강사들이 자주 묻는 질문과 답변을 자유롭게 추가·편집하세요.
                                </span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            faqs: [
                                                ...prev.faqs,
                                                {
                                                    id: `faq-${Date.now()}`,
                                                    question: '',
                                                    answer: ''
                                                }
                                            ]
                                        }))
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
                                >
                                    <Plus className="w-3.5 h-3.5" /> 질문 추가
                                </button>
                            </div>

                            {draft.faqs.map((faq, idx) => (
                                <div
                                    key={faq.id}
                                    className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5"
                                >
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-bold text-indigo-700">
                                            Q{idx + 1}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setDraft((prev) => ({
                                                    ...prev,
                                                    faqs: prev.faqs.filter((_, i) => i !== idx)
                                                }))
                                            }
                                            className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" /> 삭제
                                        </button>
                                    </div>
                                    <input
                                        type="text"
                                        placeholder="질문 (예: 출결 날짜 칸을 잘못 클릭했어요.)"
                                        value={faq.question}
                                        onChange={(e) =>
                                            setDraft((prev) => {
                                                const faqs = [...prev.faqs];
                                                faqs[idx] = {
                                                    ...faqs[idx],
                                                    question: e.target.value
                                                };
                                                return { ...prev, faqs };
                                            })
                                        }
                                        className="w-full px-3 py-2 text-xs sm:text-sm font-semibold border border-slate-300 rounded-lg bg-white text-black"
                                    />
                                    <textarea
                                        rows={3}
                                        placeholder="답변 내용을 입력하세요."
                                        value={faq.answer}
                                        onChange={(e) =>
                                            setDraft((prev) => {
                                                const faqs = [...prev.faqs];
                                                faqs[idx] = {
                                                    ...faqs[idx],
                                                    answer: e.target.value
                                                };
                                                return { ...prev, faqs };
                                            })
                                        }
                                        className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white text-black"
                                    />
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <button
                        type="button"
                        disabled={savingManual}
                        onClick={handleResetClick}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 disabled:opacity-50"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        기본 매뉴얼로 초기화
                    </button>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={closeEditor}
                            className="px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100"
                        >
                            취소
                        </button>
                        <button
                            type="button"
                            disabled={savingManual}
                            onClick={handleSaveClick}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg text-xs sm:text-sm font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-sm disabled:opacity-50"
                        >
                            <Save className="w-4 h-4" />
                            {savingManual ? '저장 중...' : '매뉴얼 저장하기'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
