"use client";

import { useRef, useState } from "react";
import { Image as ImageIcon, Loader2, UploadCloud, X, Link as LinkIcon } from "lucide-react";

interface CourseThumbnailUploaderProps {
    value: string;
    onChange: (url: string) => void;
    label?: string;
}

/**
 * 업로드 전 브라우저에서 썸네일 이미지를 1280px 이하 WebP/JPEG로 최적화
 */
async function compressThumbnailFile(file: File): Promise<File> {
    if (file.type === "image/gif" && file.size < 1.5 * 1024 * 1024) {
        return file;
    }

    const objectUrl = URL.createObjectURL(file);
    try {
        const dataUrl = await new Promise<string>((resolve, reject) => {
            const img = new window.Image();
            img.onload = () => {
                try {
                    const maxDim = 1280;
                    let width = img.naturalWidth || img.width;
                    let height = img.naturalHeight || img.height;

                    if (width > maxDim || height > maxDim) {
                        if (width >= height) {
                            height = Math.round((height * maxDim) / width);
                            width = maxDim;
                        } else {
                            width = Math.round((width * maxDim) / height);
                            height = maxDim;
                        }
                    }

                    const canvas = document.createElement("canvas");
                    canvas.width = Math.max(1, width);
                    canvas.height = Math.max(1, height);
                    const ctx = canvas.getContext("2d");
                    if (!ctx) {
                        reject(new Error("이미지 캔버스를 생성할 수 없습니다."));
                        return;
                    }
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                    const webp = canvas.toDataURL("image/webp", 0.84);
                    if (webp.startsWith("data:image/webp")) {
                        resolve(webp);
                        return;
                    }

                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, canvas.width, canvas.height);
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                    resolve(canvas.toDataURL("image/jpeg", 0.84));
                } catch (err) {
                    reject(err);
                }
            };
            img.onerror = () => reject(new Error("이미지 파일을 읽을 수 없습니다."));
            img.src = objectUrl;
        });

        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const ext = blob.type === "image/webp" ? ".webp" : ".jpg";
        const baseName = file.name.replace(/\.[^.]+$/, "") || "thumbnail";
        return new File([blob], `${baseName}${ext}`, { type: blob.type });
    } catch {
        return file;
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

export default function CourseThumbnailUploader({
    value,
    onChange,
    label = "대표 썸네일 이미지 (선택)",
}: CourseThumbnailUploaderProps) {
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [uploading, setUploading] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const [uploadError, setUploadError] = useState("");
    const [showUrlInput, setShowUrlInput] = useState(false);

    const handleFileSelected = async (file: File | undefined | null) => {
        if (!file) return;
        setUploadError("");

        if (!file.type.startsWith("image/")) {
            setUploadError("이미지 파일(JPG, PNG, WebP, GIF)만 업로드할 수 있습니다.");
            return;
        }

        try {
            setUploading(true);
            const optimized = await compressThumbnailFile(file);

            if (optimized.size > 4 * 1024 * 1024) {
                setUploadError("이미지 용량이 너무 큽니다. 4MB 이하의 이미지를 선택해 주세요.");
                return;
            }

            const formData = new FormData();
            formData.append("folder", "courses");
            formData.append("files", optimized);

            const res = await fetch("/api/upload", {
                method: "POST",
                body: formData,
            });

            const rawText = await res.text();
            if (res.status === 413 || /^Request Entity Too Large/i.test(rawText.trim())) {
                throw new Error("이미지 용량이 서버 한도를 초과했습니다. 더 작은 이미지를 선택해 주세요.");
            }

            let data: any = null;
            try {
                data = rawText ? JSON.parse(rawText) : null;
            } catch {
                throw new Error("서버 응답을 처리할 수 없습니다.");
            }

            if (!res.ok) {
                throw new Error(data?.error || "썸네일 업로드에 실패했습니다.");
            }

            const uploadedUrl = data?.files?.[0]?.url;
            if (!uploadedUrl) {
                throw new Error("업로드된 이미지 URL을 받지 못했습니다.");
            }

            onChange(uploadedUrl);
        } catch (err: any) {
            setUploadError(err?.message || "썸네일 업로드 중 오류가 발생했습니다.");
        } finally {
            setUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = "";
            }
        }
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) {
            handleFileSelected(file);
        }
    };

    const isDataUrl = value.startsWith("data:image/");

    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
                <label className="text-xs sm:text-sm font-bold text-slate-700 block">
                    {label}
                </label>
                <button
                    type="button"
                    onClick={() => setShowUrlInput((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-blue-600 transition-colors"
                >
                    <LinkIcon className="w-3 h-3" />
                    {showUrlInput ? "URL 입력 닫기" : "URL 직접 입력"}
                </button>
            </div>

            {/* 16:9 썸네일 미리보기 또는 드래그앤드롭 업로드 영역 */}
            <div
                onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                className={`relative aspect-video w-full rounded-lg border-2 border-dashed overflow-hidden flex items-center justify-center transition-colors ${
                    dragOver
                        ? "border-blue-500 bg-blue-50"
                        : value
                        ? "border-slate-200 bg-slate-100"
                        : "border-slate-300 bg-slate-50 hover:border-blue-400 hover:bg-blue-50/40"
                }`}
            >
                {uploading ? (
                    <div className="flex flex-col items-center gap-2 text-blue-600">
                        <Loader2 className="w-7 h-7 animate-spin" />
                        <span className="text-xs font-semibold">썸네일 최적화 및 업로드 중...</span>
                    </div>
                ) : value ? (
                    <>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={value}
                            alt="대표 썸네일 미리보기"
                            className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-slate-900/0 hover:bg-slate-900/45 transition-colors flex items-center justify-center gap-2 opacity-0 hover:opacity-100">
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white text-slate-800 text-xs font-bold shadow hover:bg-slate-100 transition-colors"
                            >
                                <UploadCloud className="w-3.5 h-3.5 text-blue-600" />
                                이미지 변경
                            </button>
                            <button
                                type="button"
                                onClick={() => onChange("")}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-red-600 text-white text-xs font-bold shadow hover:bg-red-700 transition-colors"
                            >
                                <X className="w-3.5 h-3.5" />
                                삭제
                            </button>
                        </div>
                    </>
                ) : (
                    <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-500 p-4 cursor-pointer"
                    >
                        <UploadCloud className="w-7 h-7 text-blue-500" />
                        <span className="text-xs font-bold text-slate-700">
                            클릭하거나 이미지를 드래그해 업로드
                        </span>
                        <span className="text-[11px] text-slate-400">
                            JPG, PNG, WebP (16:9 권장 · 자동 용량 최적화)
                        </span>
                    </button>
                )}
            </div>

            {/* 모바일/터치 환경에서도 쉽게 변경·삭제할 수 있도록 하단 버튼 제공 */}
            <div className="flex items-center gap-2">
                <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors disabled:opacity-50"
                >
                    <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                    {value ? "다른 파일 선택" : "이미지 파일 업로드"}
                </button>
                {value && (
                    <button
                        type="button"
                        disabled={uploading}
                        onClick={() => onChange("")}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 text-xs font-semibold text-red-600 transition-colors disabled:opacity-50"
                    >
                        <X className="w-3.5 h-3.5" />
                        썸네일 제거
                    </button>
                )}
            </div>

            <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
            />

            {/* 선택적 URL 직접 입력 */}
            {showUrlInput && (
                <input
                    type="text"
                    placeholder="https://example.com/thumbnail.png"
                    value={isDataUrl ? "" : value}
                    onChange={(e) => onChange(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-black focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none text-xs sm:text-sm"
                />
            )}

            {uploadError && (
                <p className="text-xs font-semibold text-red-600">{uploadError}</p>
            )}
        </div>
    );
}
