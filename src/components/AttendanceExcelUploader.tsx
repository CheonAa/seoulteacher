"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload, X, CheckCircle2, AlertCircle } from "lucide-react";

type InstructorOption = {
    id: string;
    name: string;
};

type FileResult = {
    fileName: string;
    instructorName: string;
    matchedStudentCount: number;
    presentCount: number;
    absentCount: number;
    excusedCount: number;
    totalSavedDays: number;
    skippedStudentNames: string[];
    sheetsProcessed: string[];
};

export default function AttendanceExcelUploader({
    instructors
}: {
    instructors: InstructorOption[];
}) {
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [files, setFiles] = useState<File[]>([]);
    const [instructorId, setInstructorId] = useState<string>("");
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [results, setResults] = useState<FileResult[] | null>(null);
    const [summaryMessage, setSummaryMessage] = useState<string | null>(null);

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selected = e.target.files ? Array.from(e.target.files) : [];
        setFiles(selected);
        setError(null);
        setResults(null);
        setSummaryMessage(null);
    };

    const handleUpload = async (e: React.FormEvent) => {
        e.preventDefault();
        if (files.length === 0) {
            setError("업로드할 강사 출결 엑셀 파일(.xlsx)을 선택해주세요.");
            return;
        }

        setUploading(true);
        setError(null);
        setResults(null);

        try {
            const fd = new FormData();
            files.forEach((f) => fd.append("files", f));
            if (files.length === 1 && instructorId) {
                fd.append("instructorId", instructorId);
            }

            const res = await fetch("/api/admin/attendance/upload-excel", {
                method: "POST",
                body: fd
            });
            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || "업로드 처리에 실패했습니다.");
            }

            setSummaryMessage(data.message);
            setResults(data.results || []);
            router.refresh();
        } catch (err: any) {
            setError(err.message || "업로드 중 오류가 발생했습니다.");
        } finally {
            setUploading(false);
        }
    };

    const handleClose = () => {
        setOpen(false);
        setFiles([]);
        setInstructorId("");
        setError(null);
        setResults(null);
        setSummaryMessage(null);
    };

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="inline-flex items-center px-4 py-2 border border-emerald-600 shadow-sm text-sm font-semibold rounded-md text-white bg-emerald-600 hover:bg-emerald-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-emerald-500 transition-colors"
            >
                <FileSpreadsheet className="w-4 h-4 mr-2" />
                출결 엑셀 업로드 (대표원장 전용)
            </button>

            {open && (
                <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
                    <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
                            <div className="flex items-center gap-2">
                                <FileSpreadsheet className="w-5 h-5 text-emerald-600" />
                                <h2 className="text-lg font-bold text-slate-900">
                                    강사별 출결 엑셀 업로드 (출결 전용 반영)
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={handleClose}
                                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-md hover:bg-slate-200/60"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleUpload} className="p-6 space-y-5">
                            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3.5 text-xs text-blue-900 space-y-1">
                                <p className="font-semibold">안내사항 (출결 데이터만 안전하게 반영됩니다)</p>
                                <ul className="list-disc list-inside space-y-0.5 text-blue-800">
                                    <li>
                                        엑셀 내 월별 시트(`25년 12월`, `26년 1월` ~ `26년 12월` 등)의 일자별(`1~31일`) 출석(`1`)/결석(`0`)만 추출하여 반영합니다.
                                    </li>
                                    <li>
                                        학생 인적사항, 수업료/입금내역, 과목명, 강사 급여 비율 등 다른 데이터는 일절 변경하거나 추가하지 않습니다.
                                    </li>
                                    <li>
                                        여러 강사의 엑셀 파일을 한 번에 다중 선택하여 동시에 업로드할 수 있습니다.
                                    </li>
                                </ul>
                            </div>

                            <div>
                                <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                                    출결 엑셀 파일 선택 (.xlsx, .xls)
                                </label>
                                <input
                                    type="file"
                                    accept=".xlsx,.xls"
                                    multiple
                                    onChange={handleFileSelect}
                                    className="block w-full text-sm text-black bg-white border border-slate-300 rounded-lg p-2 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
                                />
                                {files.length > 0 && (
                                    <p className="text-xs text-slate-600 mt-1.5">
                                        선택된 파일 ({files.length}개):{" "}
                                        {files.map((f) => f.name).join(", ")}
                                    </p>
                                )}
                            </div>

                            {files.length <= 1 && (
                                <div>
                                    <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                                        담당 강사 지정 (선택사항 · 미선택 시 파일명/시트에서 자동 인식)
                                    </label>
                                    <select
                                        value={instructorId}
                                        onChange={(e) => setInstructorId(e.target.value)}
                                        className="block w-full bg-white text-black border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                    >
                                        <option value="">자동 인식 (권장)</option>
                                        {instructors.map((inst) => (
                                            <option key={inst.id} value={inst.id}>
                                                {inst.name}
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            {error && (
                                <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-700 p-3.5 rounded-lg text-sm">
                                    <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                                    <span>{error}</span>
                                </div>
                            )}

                            {summaryMessage && (
                                <div className="space-y-3">
                                    <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 p-3.5 rounded-lg text-sm font-semibold">
                                        <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-600" />
                                        <span>{summaryMessage}</span>
                                    </div>

                                    {results && results.length > 0 && (
                                        <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                                            {results.map((r, idx) => (
                                                <div key={idx} className="p-3 space-y-1 bg-slate-50/60">
                                                    <div className="flex flex-wrap justify-between gap-2 font-semibold text-slate-900">
                                                        <span>
                                                            {r.fileName} → 강사: {r.instructorName}
                                                        </span>
                                                        <span className="text-emerald-700">
                                                            매칭 {r.matchedStudentCount}명 · 총{" "}
                                                            {r.totalSavedDays.toLocaleString()}일 반영
                                                            (출석 {r.presentCount} / 결석 {r.absentCount}
                                                            {r.excusedCount > 0
                                                                ? ` / 공결 ${r.excusedCount}`
                                                                : ""}
                                                            )
                                                        </span>
                                                    </div>
                                                    <div className="text-slate-500">
                                                        반영 시트: {r.sheetsProcessed.join(", ") || "없음"}
                                                    </div>
                                                    {r.skippedStudentNames.length > 0 && (
                                                        <div className="text-amber-700">
                                                            미등록(해당 강사 수강 미배정) 건너뜀:{" "}
                                                            {r.skippedStudentNames.join(", ")}
                                                        </div>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                                <button
                                    type="button"
                                    onClick={handleClose}
                                    className="px-4 py-2 border border-slate-300 rounded-md text-sm font-medium text-slate-700 bg-white hover:bg-slate-50"
                                >
                                    닫기
                                </button>
                                <button
                                    type="submit"
                                    disabled={uploading || files.length === 0}
                                    className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    <Upload className="w-4 h-4 mr-1.5" />
                                    {uploading ? "출결 데이터 반영 중..." : "출결 반영하기"}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </>
    );
}
