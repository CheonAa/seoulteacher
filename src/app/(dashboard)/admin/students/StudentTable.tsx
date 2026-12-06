"use client";

import { useState, useEffect } from "react";
import { Search, QrCode, X, Edit2, Trash2, AlertTriangle, User, SlidersHorizontal, Save } from "lucide-react";
import QRCode from "qrcode";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload, Download, List, FileSpreadsheet } from "lucide-react";
import ExcelStudentUploader from "@/components/ExcelStudentUploader";
import * as XLSX from 'xlsx';

type StudentData = {
    id: string;
    name: string;
    gender: string | null;
    school: string | null;
    grade: string | null;
    phone: string | null;
    qrToken: string;
    enrollmentStatus?: string | null;
    enrollments: {
        id: string;
        instructorId: string;
        subjectName: string;
        instructor: { id?: string; name: string };
        feePerSession: number;
        targetSessionsMonth: number;
        depositorName?: string | null;
        status?: string | null;
        startDate?: string | null;
        remainingSessions?: number;
        hasManualBaseline?: boolean;
    }[];
    creatorId: string | null;
};

function getNormalizedStudentStatus(raw?: string | null): 'ENROLLED' | 'PAUSED' | 'WITHDRAWN' {
    if (raw === 'PAUSED') return 'PAUSED';
    if (raw === 'WITHDRAWN' || raw === 'CLOSED') return 'WITHDRAWN';
    return 'ENROLLED';
}

function getStudentStatusLabel(raw?: string | null): string {
    const st = getNormalizedStudentStatus(raw);
    if (st === 'PAUSED') return '휴원';
    if (st === 'WITHDRAWN') return '퇴원';
    return '재원';
}

function getStudentDepositors(student: StudentData): string[] {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const enr of student.enrollments || []) {
        if (!enr.depositorName) continue;
        for (const part of enr.depositorName.split(',')) {
            const trimmed = part.trim();
            const key = trimmed.toLowerCase();
            if (trimmed && !seen.has(key)) {
                seen.add(key);
                list.push(trimmed);
            }
        }
    }
    return list;
}

export default function StudentTable({
    initialStudents,
    instructors,
    currentUserId,
    currentUserRole,
    canEdit = true
}: {
    initialStudents: StudentData[];
    instructors: { id: string; name: string }[];
    currentUserId: string;
    currentUserRole: string;
    canEdit?: boolean;
}) {
    const router = useRouter();
    const [searchTerm, setSearchTerm] = useState("");
    const [statusFilter, setStatusFilter] = useState<"ALL" | "ENROLLED" | "PAUSED" | "WITHDRAWN">("ALL");
    const [selectedQrStudent, setSelectedQrStudent] = useState<StudentData | null>(null);
    const [qrImageUrl, setQrImageUrl] = useState<string>("");

    // Delete state
    const [studentToDelete, setStudentToDelete] = useState<StudentData | null>(null);
    const [isDeleting, setIsDeleting] = useState(false);
    
    // Bulk Delete state
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
    const [isBulkDeleting, setIsBulkDeleting] = useState(false);
    
    // Download state
    const [isDownloading, setIsDownloading] = useState(false);
    
    // Excel upload state
    const [isUploading, setIsUploading] = useState(false);

    // Owner quick baseline modal state
    const [editingBaseTarget, setEditingBaseTarget] = useState<{
        studentName: string;
        enrollmentId: string;
        subjectName: string;
        instructorName: string;
        startDate: string;
        remainingSessions: string;
    } | null>(null);
    const [savingBase, setSavingBase] = useState(false);

    const handleSaveOwnerBase = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editingBaseTarget) return;
        setSavingBase(true);
        try {
            const res = await fetch('/api/admin/enrollment/settlement-base', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    enrollmentId: editingBaseTarget.enrollmentId,
                    startDate: editingBaseTarget.startDate,
                    remainingSessions: Number(editingBaseTarget.remainingSessions)
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || '저장 실패');
            setEditingBaseTarget(null);
            router.refresh();
        } catch (err: any) {
            alert(err.message || '시작일·잔여 회차 저장 중 오류가 발생했습니다.');
        } finally {
            setSavingBase(false);
        }
    };

    useEffect(() => {
        if (selectedQrStudent) {
            QRCode.toDataURL(selectedQrStudent.qrToken, { width: 300, margin: 2, color: { dark: "#0f172a", light: "#ffffff" } })
                .then(url => setQrImageUrl(url))
                .catch(err => console.error(err));
        } else {
            setQrImageUrl("");
        }
    }, [selectedQrStudent]);

    const statusCounts = {
        ALL: initialStudents.length,
        ENROLLED: initialStudents.filter((s) => getNormalizedStudentStatus(s.enrollmentStatus) === "ENROLLED").length,
        PAUSED: initialStudents.filter((s) => getNormalizedStudentStatus(s.enrollmentStatus) === "PAUSED").length,
        WITHDRAWN: initialStudents.filter((s) => getNormalizedStudentStatus(s.enrollmentStatus) === "WITHDRAWN").length,
    };

    const filteredStudents = initialStudents.filter((student) => {
        if (statusFilter !== "ALL" && getNormalizedStudentStatus(student.enrollmentStatus) !== statusFilter) {
            return false;
        }
        const q = searchTerm.trim().toLowerCase();
        if (!q) return true;
        const depositorHit = student.enrollments.some(
            (e) => e.depositorName && e.depositorName.toLowerCase().includes(q)
        );
        return (
            student.name.toLowerCase().includes(q) ||
            Boolean(student.school && student.school.toLowerCase().includes(q)) ||
            depositorHit
        );
    });

    const handleDelete = async () => {
        if (!studentToDelete) return;

        setIsDeleting(true);
        try {
            const res = await fetch(`/api/admin/students/${studentToDelete.id}`, {
                method: 'DELETE',
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "삭제에 실패했습니다.");
            }

            setStudentToDelete(null);
            router.refresh();
        } catch (error) {
            console.error(error);
            alert("삭제 중 오류가 발생했습니다.");
        } finally {
            setIsDeleting(false);
        }
    };

    const handleBulkDelete = async () => {
        if (selectedIds.size === 0) return;
        if (!confirm(`선택한 ${selectedIds.size}명의 학생을 삭제하시겠습니까?\n주의: 등록된 학부모, 수강 내역, 출결 및 급여 관련 데이터가 영구 삭제됩니다.`)) return;

        setIsBulkDeleting(true);
        try {
            const res = await fetch(`/api/admin/students/bulk-delete`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: Array.from(selectedIds) })
            });

            if (!res.ok) {
                const data = await res.json();
                throw new Error(data.error || "일괄 삭제에 실패했습니다.");
            }

            const data = await res.json();
            alert(data.message || `${selectedIds.size}명의 학생이 삭제되었습니다.`);
            setSelectedIds(new Set());
            router.refresh();
        } catch (error: any) {
            console.error(error);
            alert(error.message || "삭제 중 오류가 발생했습니다.");
        } finally {
            setIsBulkDeleting(false);
        }
    };

    const toggleSelectAll = () => {
        // filter out students that the current user is not allowed to delete if they are just an ADMIN
        const selectableStudents = filteredStudents.filter(s => 
            currentUserRole === 'OWNER' || (currentUserRole === 'ADMIN' && s.creatorId === currentUserId)
        );

        if (selectedIds.size === selectableStudents.length && selectableStudents.length > 0) {
            setSelectedIds(new Set());
        } else {
            setSelectedIds(new Set(selectableStudents.map(s => s.id)));
        }
    };

    const toggleSelectOne = (id: string) => {
        const newSet = new Set(selectedIds);
        if (newSet.has(id)) {
            newSet.delete(id);
        } else {
            newSet.add(id);
        }
        setSelectedIds(newSet);
    };

    const handleBriefDownload = () => {
        if (filteredStudents.length === 0) {
            alert("다운로드할 결과가 존재하지 않습니다.");
            return;
        }

        const data = filteredStudents.map(student => ({
            "이름": student.name,
            "재원상태": getStudentStatusLabel(student.enrollmentStatus),
            "학교": student.school || "-",
            "학년": student.grade ? `${student.grade}학년` : "-",
            "성별": student.gender === 'M' ? '남' : student.gender === 'F' ? '여' : "-",
            "연락처": student.phone || "-",
            "입금자명": Array.from(new Set(student.enrollments.map(e => e.depositorName).filter(Boolean))).join(", ") || "-",
            "출결 QR코드": student.qrToken,
            "수강 과목 요약": student.enrollments.map(e => `${e.subjectName}(${e.instructor.name} / 잔여:${e.remainingSessions ?? 0}회)`).join(", ") || "내역 없음"
        }));

        const ws = XLSX.utils.json_to_sheet(data);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, "학생 현황 (간략)");
        XLSX.writeFile(wb, `SeoulTeacher_학생현황(간략)_${new Date().toISOString().split('T')[0]}.xlsx`);
    };

    const handleDetailedDownload = async () => {
        if (filteredStudents.length === 0) {
            alert("다운로드할 결과가 존재하지 않습니다.");
            return;
        }

        setIsDownloading(true);
        try {
            const studentIds = filteredStudents.map(s => s.id);
            const res = await fetch('/api/admin/students/export', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: studentIds })
            });

            if (!res.ok) {
                throw new Error("데이터 조회 실패");
            }

            const detailedStudents = await res.json();

            // Flatten data
            const data = detailedStudents.map((student: any) => {
                const parentsInfo = student.parents && student.parents.length > 0 
                    ? student.parents.map((p: any) => `${p.name}(${p.relation || '관계미상'}, ${p.phone})`).join(" / ")
                    : "정보 없음";

                const enrollmentsInfo = student.enrollments && student.enrollments.length > 0
                    ? student.enrollments.map((e: any) => `과목:${e.subjectName}, 강사:${e.instructor.name}, 입금자:${e.depositorName || '-'}, 수강료:${e.feePerSession}`).join(" | ")
                    : "내역 없음";

                return {
                    "이름": student.name,
                    "재원상태": getStudentStatusLabel(student.enrollmentStatus),
                    "영문이름": student.englishName || "-",
                    "성별": student.gender === 'M' ? '남' : student.gender === 'F' ? '여' : "-",
                    "연락처": student.phone || "-",
                    "입금자명": Array.from(new Set((student.enrollments || []).map((e: any) => e.depositorName).filter(Boolean))).join(", ") || "-",
                    "학교": student.school || "-",
                    "학년": student.grade ? `${student.grade}학년` : "-",
                    "셔틀 탑승 정보": student.shuttleStatus === 'BOARDING' ? `탑승 (${student.shuttleLocation || '-'})` : "미탑승",
                    "학부모 정보": parentsInfo,
                    "수강 상세 내역": enrollmentsInfo
                };
            });

            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "학생 상세 정보");
            XLSX.writeFile(wb, `SeoulTeacher_학생상세리스트_${new Date().toISOString().split('T')[0]}.xlsx`);

        } catch (error) {
            console.error(error);
            alert("상세 다운로드 중 오류가 발생했습니다.");
        } finally {
            setIsDownloading(false);
        }
    };

    const handleBulkTemplateDownload = async () => {
        if (filteredStudents.length === 0) {
            alert("다운로드할 결과가 존재하지 않습니다.");
            return;
        }

        setIsDownloading(true);
        try {
            const studentIds = filteredStudents.map(s => s.id);
            const res = await fetch('/api/admin/students/export', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids: studentIds })
            });

            if (!res.ok) {
                throw new Error("데이터 조회 실패");
            }

            const detailedStudents = await res.json();

            // Flat map students to match template format
            const exportRows: any[] = [];
            detailedStudents.forEach((student: any) => {
                const parents = student.parents || [];
                const enrollments = student.enrollments || [];
                const maxRows = Math.max(parents.length, enrollments.length, 1);

                for (let i = 0; i < maxRows; i++) {
                    const parent = parents[i] || {};
                    const enrollment = enrollments[i] || {};
                    const instructor = enrollment.instructor || {};

                    exportRows.push({
                        '이름(한글)': student.name,
                        '이름(영문)': student.englishName || '',
                        '성별': student.gender || '',
                        '학교': student.school || '',
                        '학년': student.grade || '',
                        '학생연락처': student.phone || '',
                        '차량탑승여부': student.shuttleStatus === 'BOARDING' ? 'O' : 'X',
                        '차량탑승지': student.shuttleLocation || '',
                        '학부모이름(한글)': parent.name || '',
                        '학부모이름(영문)': parent.englishName || '',
                        '학부모연락처': parent.phone || '',
                        '관계': parent.relation || '',
                        '담당강사이메일': instructor.email || '',
                        '담당강사명': instructor.name || '',
                        '수강과목명': enrollment.subjectName || '',
                        '교육과정': enrollment.curriculum === 'INTERNATIONAL' ? '해외' : '한국',
                        '기간': enrollment.period === 'VACATION' ? '방학' : '학기',
                        '수강학년': enrollment.gradeGroup === 'G10_12' ? 'G10-12' : 
                                    enrollment.gradeGroup === 'G7_9' ? 'G7-9' : 
                                    enrollment.gradeGroup === 'HIGH' ? '고등' : 
                                    enrollment.gradeGroup === 'MID' ? '중등' : 
                                    enrollment.gradeGroup === 'ELEM' ? '초등' : '',
                        '목표회차': enrollment.targetSessionsMonth || '',
                        '시작일자': enrollment.startDate ? enrollment.startDate.split('T')[0] : '',
                        '입금자명': enrollment.depositorName || '',
                        '입금계좌번호': enrollment.accountNumber || '',
                        '이월 횟수': enrollment.carryOverSessions || 0,
                        '이월 총금액': enrollment.carryOverAmount || 0,
                        '1회차 수강료': enrollment.feePerSession || ''
                    });
                }
            });

            const ws = XLSX.utils.json_to_sheet(exportRows);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "학생일괄업로드");
            XLSX.writeFile(wb, `SeoulTeacher_일괄등록포맷_${new Date().toISOString().split('T')[0]}.xlsx`);

        } catch (error) {
            console.error(error);
            alert("다운로드 중 오류가 발생했습니다.");
        } finally {
            setIsDownloading(false);
        }
    };

    return (
        <div className="flex flex-col w-full">
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto">
                    <div className="relative sm:w-72 w-full">
                        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                            <Search className="h-4 w-4 text-slate-400" />
                        </div>
                        <input
                            type="text"
                            placeholder="이름, 학교명, 입금자명 검색..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="block w-full pl-10 pr-3 py-2 border border-slate-300 rounded-md leading-5 bg-white text-black placeholder-slate-500 focus:outline-none focus:placeholder-slate-400 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 sm:text-sm transition duration-150 ease-in-out"
                        />
                    </div>
                    <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 shadow-sm self-start sm:self-auto">
                        {(
                            [
                                { id: "ALL", label: `전체 (${statusCounts.ALL})` },
                                { id: "ENROLLED", label: `재원 (${statusCounts.ENROLLED})` },
                                { id: "PAUSED", label: `휴원 (${statusCounts.PAUSED})` },
                                { id: "WITHDRAWN", label: `퇴원 (${statusCounts.WITHDRAWN})` }
                            ] as const
                        ).map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setStatusFilter(tab.id)}
                                className={`px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                                    statusFilter === tab.id
                                        ? "bg-slate-900 text-white"
                                        : "text-slate-600 hover:bg-slate-100"
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
                
                {(currentUserRole === 'ADMIN' || currentUserRole === 'OWNER') && (
                    <div className="flex items-center gap-2 flex-wrap justify-end">
                        <div className={`flex items-center gap-2 ${canEdit ? 'border-r border-slate-200 pr-3 mr-1' : ''}`}>
                            <button onClick={handleBriefDownload} disabled={isDownloading} className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-colors gap-1.5" title="현재 표기된 학생 현황만 빠르게 다운로드">
                                <List className="w-4 h-4 text-emerald-600" />
                                <span className="hidden sm:inline">간략 정보 다운로드</span>
                            </button>
                            <button onClick={handleDetailedDownload} disabled={isDownloading} className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-colors gap-1.5 disabled:opacity-50" title="필터링된 학생의 학부모, 수강 정보 등 상세 데이터를 병합하여 다운로드">
                                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                                <span className="hidden sm:inline">{isDownloading ? '생성 중...' : '상세 정보 다운로드'}</span>
                            </button>
                            <button onClick={handleBulkTemplateDownload} disabled={isDownloading} className="inline-flex items-center px-3 py-1.5 text-sm font-medium rounded-md text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 transition-colors gap-1.5 disabled:opacity-50" title="현재 학생 목록을 엑셀 일괄 업로드 양식 형태로 다운로드 (수정 후 재업로드 가능)">
                                <FileSpreadsheet className="w-4 h-4 text-blue-600" />
                                <span className="hidden sm:inline">일괄 업로드 양식으로 다운로드</span>
                            </button>
                        </div>
                        {canEdit && selectedIds.size > 0 && (
                            <button
                                onClick={handleBulkDelete}
                                disabled={isBulkDeleting}
                                className="inline-flex items-center px-3 py-1.5 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50 gap-1.5 transition-colors"
                                title="선택한 학생 기록 영구 삭제"
                            >
                                <Trash2 className="w-4 h-4" />
                                <span className="hidden sm:inline">{selectedIds.size}건 삭제</span>
                                <span className="sm:hidden">{selectedIds.size}건</span>
                            </button>
                        )}
                        {canEdit && <ExcelStudentUploader />}
                    </div>
                )}
            </div>

            {/* 데스크탑(PC & 태블릿) 전용 테이블 뷰 */}
            <div className="hidden md:block overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">
                    <thead className="bg-slate-50">
                        <tr>
                            {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN') && (
                                <th className="px-4 py-3 text-left w-10">
                                    <input
                                        type="checkbox"
                                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                        checked={filteredStudents.length > 0 && selectedIds.size === filteredStudents.filter(s => currentUserRole === 'OWNER' || (currentUserRole === 'ADMIN' && s.creatorId === currentUserId)).length && selectedIds.size > 0}
                                        onChange={toggleSelectAll}
                                        title="현재 검색된 목록 전체 선택"
                                    />
                                </th>
                            )}
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">이름 / 상태</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">학교 / 학년</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">성별</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">연락처 / 입금자명</th>
                            <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">수강 과목 · 시작일 · 잔여 회차</th>
                            <th className="px-6 py-3 text-center text-xs font-medium text-slate-500 uppercase tracking-wider">QR & 관리</th>
                        </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                        {filteredStudents.length === 0 ? (
                            <tr>
                                <td colSpan={canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN') ? 7 : 6} className="px-6 py-12 text-center text-slate-500">
                                    {searchTerm ? '검색 결과가 없습니다.' : '등록된 학생이 없습니다.'}
                                </td>
                            </tr>
                        ) : (
                            filteredStudents.map((student) => (
                                <tr key={student.id} className={`hover:bg-slate-50 transition-colors ${selectedIds.has(student.id) ? 'bg-blue-50/50' : ''}`}>
                                    {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN') && (
                                        <td className="px-4 py-4 whitespace-nowrap">
                                            <input
                                                type="checkbox"
                                                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                                                checked={selectedIds.has(student.id)}
                                                onChange={() => toggleSelectOne(student.id)}
                                                disabled={currentUserRole === 'ADMIN' && student.creatorId !== currentUserId}
                                                title={currentUserRole === 'ADMIN' && student.creatorId !== currentUserId ? "본인이 등록한 학생만 삭제할 수 있습니다." : undefined}
                                            />
                                        </td>
                                    )}
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="flex items-center gap-1.5">
                                            <Link href={`/admin/students/${student.id}`} className="text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline transition-colors">
                                                {student.name}
                                            </Link>
                                            <span
                                                className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                                    getNormalizedStudentStatus(student.enrollmentStatus) === 'ENROLLED'
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        : getNormalizedStudentStatus(student.enrollmentStatus) === 'PAUSED'
                                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                          : 'bg-rose-50 text-rose-700 border-rose-200'
                                                }`}
                                            >
                                                {getStudentStatusLabel(student.enrollmentStatus)}
                                            </span>
                                        </div>
                                        <div className="text-xs text-slate-400 mt-1 font-mono" title="QR Token Prefix">{student.qrToken.split('-')[0]}***</div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <div className="text-sm text-slate-900">{student.school || '-'}</div>
                                        <div className="text-xs text-slate-500">{student.grade ? `${student.grade}학년` : ''}</div>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <span className={`px-2 inline-flex text-xs leading-5 font-semibold rounded-full ${student.gender === 'M' ? 'bg-blue-100 text-blue-800' : student.gender === 'F' ? 'bg-pink-100 text-pink-800' : 'bg-slate-100 text-slate-800'}`}>
                                            {student.gender || '-'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 text-sm text-slate-500">
                                        <div className="text-sm text-slate-900 whitespace-nowrap">{student.phone || "-"}</div>
                                        {getStudentDepositors(student).length > 0 && (
                                            <div className="text-xs font-medium text-blue-700 bg-blue-50 border border-blue-100 rounded px-2 py-0.5 mt-1 w-fit max-w-[240px] truncate" title={getStudentDepositors(student).join(', ')}>
                                                입금자: {getStudentDepositors(student).join(', ')}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4 text-sm text-slate-500">
                                        {student.enrollments.length === 0 ? (
                                            <span className="text-slate-400 text-xs">수강 내역 없음</span>
                                        ) : (
                                            <div className="flex flex-col gap-1.5">
                                                {student.enrollments.map((env) => {
                                                    const rem = env.remainingSessions ?? 0;
                                                    return (
                                                        <div key={env.id} className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-md border border-slate-200 w-fit">
                                                            <span className="font-semibold text-slate-800">{env.subjectName}</span>
                                                            <span className="text-xs text-slate-500 border-l border-slate-300 pl-1.5">{env.instructor.name}</span>
                                                            {env.startDate && (
                                                                <span className="text-[11px] text-slate-500 border-l border-slate-300 pl-1.5 font-mono" title="수강 시작일">
                                                                    시작: {env.startDate.split('T')[0]}
                                                                </span>
                                                            )}
                                                            <span
                                                                className={`px-2 py-0.5 rounded-full text-xs font-bold border ${
                                                                    rem >= 2
                                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                        : rem === 1
                                                                        ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                        : 'bg-red-50 text-red-700 border-red-200'
                                                                }`}
                                                                title="현재 잔여 회차"
                                                            >
                                                                잔여 {rem}회
                                                            </span>
                                                            {canEdit && (currentUserRole === 'OWNER' || (currentUserRole === 'INSTRUCTOR' && env.instructorId === currentUserId)) && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() =>
                                                                        setEditingBaseTarget({
                                                                            studentName: student.name,
                                                                            enrollmentId: env.id,
                                                                            subjectName: env.subjectName,
                                                                            instructorName: env.instructor.name,
                                                                            startDate: env.startDate
                                                                                ? env.startDate.split('T')[0]
                                                                                : new Date().toISOString().slice(0, 10),
                                                                            remainingSessions: String(rem)
                                                                        })
                                                                    }
                                                                    className="ml-0.5 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors"
                                                                    title="강의 시작일 및 잔여 회차 수동 입력 (새로 시작)"
                                                                >
                                                                    기준입력
                                                                </button>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-center">
                                        <div className="flex items-center justify-center space-x-2">
                                            <Link
                                                href={`/admin/students/${student.id}`}
                                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                title="상세 보기"
                                            >
                                                <User className="w-4 h-4" />
                                            </Link>
                                            <button
                                                onClick={() => setSelectedQrStudent(student)}
                                                className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                title="출결 QR 코드 보기"
                                            >
                                                <QrCode className="w-4 h-4" />
                                            </button>
                                            {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN' || student.creatorId === currentUserId || student.enrollments.some(e => e.instructorId === currentUserId)) && (
                                                <Link
                                                    href={`/admin/students/${student.id}/edit`}
                                                    className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-emerald-500"
                                                    title="수정"
                                                >
                                                    <Edit2 className="w-4 h-4" />
                                                </Link>
                                            )}
                                            {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN') && (
                                                <button
                                                    onClick={() => setStudentToDelete(student)}
                                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors focus:outline-none focus:ring-2 focus:ring-red-500"
                                                    title="삭제"
                                                >
                                                    <Trash2 className="w-4 h-4" />
                                                </button>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {/* 모바일 전용 카드 뷰 */}
            <div className="block md:hidden border-t border-slate-100 bg-slate-50/30">
                {filteredStudents.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-sm">
                        {searchTerm ? '검색 결과가 없습니다.' : '등록된 학생이 없습니다.'}
                    </div>
                ) : (
                    <div className="flex flex-col divide-y divide-slate-100">
                        {filteredStudents.map((student) => (
                            <div key={student.id} className={`p-4 bg-white hover:bg-slate-50 transition-colors flex flex-col gap-3 ${selectedIds.has(student.id) ? 'ring-1 ring-blue-500 bg-blue-50/20' : ''}`}>
                                <div className="flex justify-between items-start">
                                    <div className="flex-1 pr-2 flex items-start gap-2">
                                        {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN') && (
                                            <div className="pt-1 select-none">
                                                <input
                                                    type="checkbox"
                                                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                                                    checked={selectedIds.has(student.id)}
                                                    onChange={() => toggleSelectOne(student.id)}
                                                    disabled={currentUserRole === 'ADMIN' && student.creatorId !== currentUserId}
                                                />
                                            </div>
                                        )}
                                        <div>
                                            <div className="flex items-center gap-1.5">
                                                <Link href={`/admin/students/${student.id}`} className="text-base font-bold text-blue-600 hover:text-blue-800 hover:underline">
                                                    {student.name}
                                                </Link>
                                                <span
                                                    className={`px-1.5 py-0.5 text-[10px] font-bold rounded border ${
                                                        getNormalizedStudentStatus(student.enrollmentStatus) === 'ENROLLED'
                                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                            : getNormalizedStudentStatus(student.enrollmentStatus) === 'PAUSED'
                                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                              : 'bg-rose-50 text-rose-700 border-rose-200'
                                                    }`}
                                                >
                                                    {getStudentStatusLabel(student.enrollmentStatus)}
                                                </span>
                                            </div>
                                            <div className="text-[11px] text-slate-400 mt-0.5 font-mono" title="QR Token Prefix">
                                                {student.qrToken.split('-')[0]}***
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0 bg-slate-50 border border-slate-100 rounded-lg p-1 shadow-sm">
                                        <Link
                                            href={`/admin/students/${student.id}`}
                                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded-md transition-colors"
                                            title="상세 보기"
                                        >
                                            <User className="w-4 h-4" />
                                        </Link>
                                        <button
                                            onClick={() => setSelectedQrStudent(student)}
                                            className="p-1.5 text-slate-400 hover:text-blue-600 rounded-md transition-colors"
                                            title="출결 QR 코드 보기"
                                        >
                                            <QrCode className="w-4 h-4" />
                                        </button>
                                        {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN' || student.creatorId === currentUserId || student.enrollments.some(e => e.instructorId === currentUserId)) && (
                                            <Link
                                                href={`/admin/students/${student.id}/edit`}
                                                className="p-1.5 text-slate-400 hover:text-emerald-600 rounded-md transition-colors"
                                                title="수정"
                                            >
                                                <Edit2 className="w-4 h-4" />
                                            </Link>
                                        )}
                                        {canEdit && (currentUserRole === 'OWNER' || currentUserRole === 'ADMIN') && (
                                            <button
                                                onClick={() => setStudentToDelete(student)}
                                                className="p-1.5 text-slate-400 hover:text-red-600 rounded-md transition-colors"
                                                title="삭제"
                                            >
                                                <Trash2 className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>
                                </div>
                                
                                <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600 mt-1">
                                    {student.school && <span className="font-medium text-slate-800">{student.school} <span className="font-normal text-slate-500">{student.grade ? `${student.grade}학년` : ''}</span></span>}
                                    {student.gender && (
                                        <span className={`px-2 py-0.5 inline-flex text-xs leading-5 font-semibold rounded-full ${student.gender === 'M' ? 'bg-blue-100 text-blue-800' : student.gender === 'F' ? 'bg-pink-100 text-pink-800' : 'bg-slate-100 text-slate-800'}`}>
                                            {student.gender}
                                        </span>
                                    )}
                                </div>

                                <div className="flex flex-col gap-1.5 text-sm text-slate-600">
                                    {student.phone ? (
                                        <a href={`tel:${student.phone}`} className="inline-flex items-center gap-1.5 text-blue-600 bg-blue-50/50 hover:bg-blue-100 px-2 py-1.5 rounded-md transition-colors w-fit border border-blue-100">
                                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>
                                            {student.phone}
                                        </a>
                                    ) : (
                                        <span className="text-slate-400 text-xs px-1">등록된 연락처 없음</span>
                                    )}
                                    {getStudentDepositors(student).length > 0 && (
                                        <div className="text-xs text-slate-500 bg-blue-50/60 border border-blue-100 px-2 py-1.5 rounded-md w-fit">
                                            입금자명: <span className="text-blue-800 font-semibold">{getStudentDepositors(student).join(', ')}</span>
                                        </div>
                                    )}
                                </div>

                                <div className="pt-3 border-t border-slate-100 mt-1">
                                    {student.enrollments.length === 0 ? (
                                        <span className="text-slate-400 text-[11px] text-center block w-full bg-slate-50 py-2.5 rounded-md border border-dashed border-slate-200">수강 중인 과목이 없습니다.</span>
                                    ) : (
                                        <div className="flex flex-wrap gap-2">
                                            {student.enrollments.map((env) => {
                                                const rem = env.remainingSessions ?? 0;
                                                return (
                                                    <div key={env.id} className="inline-flex flex-wrap items-center gap-1.5 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-200">
                                                        <span className="font-semibold text-slate-800 text-sm">{env.subjectName}</span>
                                                        <span className="text-[11px] text-slate-500 border-l border-slate-300 pl-1.5">{env.instructor.name} 강사</span>
                                                        {env.startDate && (
                                                            <span className="text-[10px] text-slate-500 border-l border-slate-300 pl-1.5 font-mono" title="수강 시작일">
                                                                시작: {env.startDate.split('T')[0]}
                                                            </span>
                                                        )}
                                                        <span
                                                            className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                                                                rem >= 2
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : rem === 1
                                                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                                                    : 'bg-red-50 text-red-700 border-red-200'
                                                            }`}
                                                        >
                                                            잔여 {rem}회
                                                        </span>
                                                        {canEdit && (currentUserRole === 'OWNER' || (currentUserRole === 'INSTRUCTOR' && env.instructorId === currentUserId)) && (
                                                            <button
                                                                type="button"
                                                                onClick={() =>
                                                                    setEditingBaseTarget({
                                                                        studentName: student.name,
                                                                        enrollmentId: env.id,
                                                                        subjectName: env.subjectName,
                                                                        instructorName: env.instructor.name,
                                                                        startDate: env.startDate
                                                                            ? env.startDate.split('T')[0]
                                                                            : new Date().toISOString().slice(0, 10),
                                                                        remainingSessions: String(rem)
                                                                    })
                                                                }
                                                                className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-indigo-50 text-indigo-700 border border-indigo-200 hover:bg-indigo-100"
                                                            >
                                                                기준입력
                                                            </button>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* QR Modal */}
            {selectedQrStudent && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        <div className="flex justify-between items-center p-4 border-b border-slate-100 bg-slate-50/50">
                            <h3 className="font-semibold text-slate-900 text-lg">
                                {selectedQrStudent.name} 학생
                            </h3>
                            <button
                                onClick={() => setSelectedQrStudent(null)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors focus:outline-none"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-6 flex flex-col items-center justify-center space-y-4">
                            {qrImageUrl ? (
                                <div className="bg-white p-2 text-center flex flex-col items-center">
                                    <img src={qrImageUrl} alt="QR Code" className="w-48 h-48 object-contain" />
                                </div>
                            ) : (
                                <div className="w-48 h-48 flex items-center justify-center text-slate-400 bg-slate-50 rounded-lg border border-slate-100">
                                    QR 로딩 중...
                                </div>
                            )}
                            <p className="text-sm font-medium text-slate-700 mt-2">출결 QR 코드</p>
                            <p className="text-xs text-slate-500 font-mono bg-slate-50 px-3 py-1.5 rounded-md border border-slate-200 text-center break-all w-full select-all">
                                {selectedQrStudent.qrToken}
                            </p>
                        </div>
                        <div className="bg-blue-50/50 px-6 py-4 border-t border-blue-100/50">
                            <div className="text-xs text-blue-800 space-y-1.5">
                                <div className="font-medium flex items-center gap-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-blue-600"></div>
                                    안내사항
                                </div>
                                <p className="pl-3 text-blue-600/90 leading-relaxed text-balance">
                                    태블릿의 QR 스캐너를 통해 이 코드를 스캔하면 해당 학생의 출석이 기록됩니다. 학생에게 화면을 캡처하여 전달해주세요.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Quick Baseline Modal (Owner & Instructor) */}
            {editingBaseTarget && (currentUserRole === 'OWNER' || currentUserRole === 'INSTRUCTOR') && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <form
                        onSubmit={handleSaveOwnerBase}
                        className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden border border-slate-200"
                    >
                        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-indigo-50/60">
                            <div className="flex items-center gap-2">
                                <SlidersHorizontal className="w-4 h-4 text-indigo-600" />
                                <h3 className="font-bold text-slate-900 text-base">
                                    강의 시작일 · 잔여 회차 수동 설정 (새로 시작)
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={() => setEditingBaseTarget(null)}
                                className="p-1 text-slate-400 hover:text-slate-600 rounded"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="p-5 space-y-4">
                            <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                                <div className="font-bold text-slate-900 text-sm">
                                    {editingBaseTarget.studentName} 학생
                                </div>
                                <div className="mt-0.5">
                                    {editingBaseTarget.subjectName} · {editingBaseTarget.instructorName} 강사
                                </div>
                            </div>

                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label className="block text-xs font-semibold text-slate-700">
                                        강의 시작일 (기준 재시작일)
                                    </label>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setEditingBaseTarget({
                                                ...editingBaseTarget,
                                                startDate: new Date(Date.now() + 7 * 60 * 60 * 1000)
                                                    .toISOString()
                                                    .slice(0, 10)
                                            })
                                        }
                                        className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-2 py-0.5 hover:bg-indigo-100"
                                    >
                                        오늘 날짜로 설정
                                    </button>
                                </div>
                                <input
                                    type="date"
                                    required
                                    value={editingBaseTarget.startDate}
                                    onChange={(e) =>
                                        setEditingBaseTarget({
                                            ...editingBaseTarget,
                                            startDate: e.target.value
                                        })
                                    }
                                    className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm bg-white text-black"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                    시작 잔여 회차 (회)
                                </label>
                                <input
                                    type="number"
                                    required
                                    value={editingBaseTarget.remainingSessions}
                                    onChange={(e) =>
                                        setEditingBaseTarget({
                                            ...editingBaseTarget,
                                            remainingSessions: e.target.value
                                        })
                                    }
                                    className="block w-full px-3 py-2 border border-slate-300 rounded-md text-sm font-bold bg-white text-black"
                                />
                                <p className="mt-1.5 text-[11px] text-slate-500 leading-relaxed">
                                    지정한 <strong>강의 시작일</strong>부터 입력한 잔여 회차로 새롭게 다시 시작됩니다. 시작일 이전 출결은 차감되지 않으며, 시작일 당일 및 이후 출석 시 1회씩 차감됩니다.
                                </p>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setEditingBaseTarget(null)}
                                className="px-3.5 py-1.5 border border-slate-300 rounded-md text-xs font-medium text-slate-700 bg-white hover:bg-slate-50"
                            >
                                취소
                            </button>
                            <button
                                type="submit"
                                disabled={savingBase}
                                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-md text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50"
                            >
                                <Save className="w-3.5 h-3.5" />
                                {savingBase ? '저장 중...' : '기준 저장 (새로 시작)'}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {/* Delete Confirmation Modal */}
            {studentToDelete && (
                <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <div className="bg-white rounded-xl shadow-xl max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                        <div className="p-6 sm:p-8">
                            <div className="flex items-center justify-center w-12 h-12 rounded-full bg-red-100 mb-6 mx-auto">
                                <AlertTriangle className="h-6 w-6 text-red-600" />
                            </div>
                            <div className="text-center">
                                <h3 className="text-xl font-bold text-slate-900 mb-2">학생 데이터 삭제</h3>
                                <p className="text-sm text-slate-500 text-balance">
                                    <span className="font-semibold text-slate-900">{studentToDelete.name}</span> 학생의 정보를 완전히 삭제하시겠습니까?<br />
                                    <span className="text-red-600 font-medium">주의: 등록된 학부모, 수강 내역, 출결 및 급여 관련 연결 데이터가 모두 영구적으로 삭제됩니다. </span>
                                    이 작업은 되돌릴 수 없습니다.
                                </p>
                            </div>
                        </div>
                        <div className="bg-slate-50 px-6 py-4 flex flex-col-reverse sm:flex-row justify-end sm:space-x-3 gap-3 sm:gap-0">
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setStudentToDelete(null)}
                                className="w-full sm:w-auto inline-flex justify-center items-center px-4 py-2 border border-slate-300 shadow-sm text-sm font-medium rounded-md text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-slate-500 disabled:opacity-50 transition-colors"
                            >
                                취소
                            </button>
                            <button
                                type="button"
                                disabled={isDeleting}
                                onClick={handleDelete}
                                className="w-full sm:w-auto inline-flex justify-center items-center px-4 py-2 border border-transparent shadow-sm text-sm font-medium rounded-md text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500 disabled:opacity-50 transition-colors"
                            >
                                {isDeleting ? "삭제 중..." : "위험성 확인 및 삭제"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
