'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
    INSTRUCTOR_MANUAL_SETTING_KEY,
    InstructorManualData,
    ManualSection,
    cloneDefaultInstructorManual,
    serializeInstructorManualConfig
} from './instructorManual';

interface InstructorManualContextValue {
    manual: InstructorManualData;
    isOwner: boolean;
    popupSectionId: string | null;
    isDrawerOpen: boolean;
    drawerFocusSectionId: string | null;
    editorTargetSectionId: string | null;
    isEditorOpen: boolean;
    savingManual: boolean;
    openPopupHelp: (sectionId: string) => void;
    closePopupHelp: () => void;
    openDrawer: (sectionId?: string) => void;
    closeDrawer: () => void;
    openEditor: (sectionId?: string) => void;
    closeEditor: () => void;
    saveManual: (next: InstructorManualData) => Promise<boolean>;
    resetManual: () => Promise<boolean>;
    findSection: (sectionIdOrMenuKey: string) => ManualSection | undefined;
}

const defaultManual = cloneDefaultInstructorManual();

const InstructorManualContext = createContext<InstructorManualContextValue>({
    manual: defaultManual,
    isOwner: false,
    popupSectionId: null,
    isDrawerOpen: false,
    drawerFocusSectionId: null,
    editorTargetSectionId: null,
    isEditorOpen: false,
    savingManual: false,
    openPopupHelp: () => {},
    closePopupHelp: () => {},
    openDrawer: () => {},
    closeDrawer: () => {},
    openEditor: () => {},
    closeEditor: () => {},
    saveManual: async () => false,
    resetManual: async () => false,
    findSection: () => undefined
});

export function InstructorManualProvider({
    manual,
    onManualChange,
    role,
    children
}: {
    manual: InstructorManualData;
    onManualChange: (next: InstructorManualData) => void;
    role: string;
    children: React.ReactNode;
}) {
    const isOwner = role === 'OWNER';

    const [popupSectionId, setPopupSectionId] = useState<string | null>(null);
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [drawerFocusSectionId, setDrawerFocusSectionId] = useState<string | null>(null);
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [editorTargetSectionId, setEditorTargetSectionId] = useState<string | null>(null);
    const [savingManual, setSavingManual] = useState(false);

    const findSection = useCallback(
        (sectionIdOrMenuKey: string): ManualSection | undefined => {
            return (
                manual.sections.find((s) => s.id === sectionIdOrMenuKey) ||
                manual.sections.find((s) => s.menuKey === sectionIdOrMenuKey)
            );
        },
        [manual.sections]
    );

    const openPopupHelp = useCallback((sectionId: string) => {
        setPopupSectionId(sectionId);
    }, []);

    const closePopupHelp = useCallback(() => {
        setPopupSectionId(null);
    }, []);

    const openDrawer = useCallback((sectionId?: string) => {
        if (sectionId) {
            setDrawerFocusSectionId(sectionId);
        }
        setIsDrawerOpen(true);
    }, []);

    const closeDrawer = useCallback(() => {
        setIsDrawerOpen(false);
    }, []);

    const openEditor = useCallback(
        (sectionId?: string) => {
            if (!isOwner) return;
            setEditorTargetSectionId(sectionId || null);
            setIsEditorOpen(true);
        },
        [isOwner]
    );

    const closeEditor = useCallback(() => {
        setIsEditorOpen(false);
        setEditorTargetSectionId(null);
    }, []);

    const saveManual = useCallback(
        async (next: InstructorManualData): Promise<boolean> => {
            if (!isOwner) return false;
            setSavingManual(true);
            try {
                const serialized = serializeInstructorManualConfig(next);
                const res = await fetch('/api/settings', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        [INSTRUCTOR_MANUAL_SETTING_KEY]: serialized
                    })
                });
                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    throw new Error(err.error || '매뉴얼 저장에 실패했습니다.');
                }
                const withTimestamp: InstructorManualData = {
                    ...next,
                    updatedAt: new Date().toISOString()
                };
                onManualChange(withTimestamp);
                window.dispatchEvent(new Event('sidebar-config-updated'));
                return true;
            } catch (error: any) {
                alert(error.message || '매뉴얼 저장 중 오류가 발생했습니다.');
                return false;
            } finally {
                setSavingManual(false);
            }
        },
        [isOwner, onManualChange]
    );

    const resetManual = useCallback(async (): Promise<boolean> => {
        if (!isOwner) return false;
        const fresh = cloneDefaultInstructorManual();
        return saveManual(fresh);
    }, [isOwner, saveManual]);

    const value = useMemo<InstructorManualContextValue>(
        () => ({
            manual,
            isOwner,
            popupSectionId,
            isDrawerOpen,
            drawerFocusSectionId,
            editorTargetSectionId,
            isEditorOpen,
            savingManual,
            openPopupHelp,
            closePopupHelp,
            openDrawer,
            closeDrawer,
            openEditor,
            closeEditor,
            saveManual,
            resetManual,
            findSection
        }),
        [
            manual,
            isOwner,
            popupSectionId,
            isDrawerOpen,
            drawerFocusSectionId,
            editorTargetSectionId,
            isEditorOpen,
            savingManual,
            openPopupHelp,
            closePopupHelp,
            openDrawer,
            closeDrawer,
            openEditor,
            closeEditor,
            saveManual,
            resetManual,
            findSection
        ]
    );

    return (
        <InstructorManualContext.Provider value={value}>
            {children}
        </InstructorManualContext.Provider>
    );
}

export function useInstructorManual() {
    return useContext(InstructorManualContext);
}
