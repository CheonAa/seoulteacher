"use client";

import { useState, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { Save, AlertCircle, Paperclip, X, Link as LinkIcon, Image as ImageIcon } from 'lucide-react';
import 'react-quill-new/dist/quill.snow.css';

// Dynamically import ReactQuill to prevent SSR issues
const BaseQuill = dynamic(
    () => import('react-quill-new'),
    {
        ssr: false,
        loading: () => (
            <div className="h-64 bg-slate-50 border border-slate-200 rounded flex items-center justify-center text-slate-400">
                에디터 로딩 중...
            </div>
        )
    }
);

// Cast to any to avoid strict props checking errors
const ReactQuill = BaseQuill as any;

interface NoticeFormProps {
    initialData?: {
        id: string;
        title: string;
        content: string;
        isImportant: boolean;
        externalLink?: string | null;
        attachments?: { id: string; name: string; url: string }[];
    };
    isEdit?: boolean;
}

/**
 * 서버 응답을 안전하게 파싱 (Vercel 413 "Request Entity Too Large" 등 비-JSON 응답 방어)
 */
async function parseJsonResponseSafe(res: Response, defaultErrorMsg: string): Promise<any> {
    const rawText = await res.text();

    if (res.status === 413 || /^Request Entity Too Large/i.test(rawText.trim())) {
        throw new Error(
            '본문 이미지 또는 첨부파일 전체 용량이 서버 전송 한도(약 4.5MB)를 초과했습니다. 너무 큰 파일이 여러 개 포함된 경우 용량을 줄이거나 나누어 등록해 주세요.'
        );
    }

    let parsed: any = null;
    if (rawText) {
        try {
            parsed = JSON.parse(rawText);
        } catch {
            if (!res.ok) {
                throw new Error(`${defaultErrorMsg} (오류 코드: ${res.status})`);
            }
            throw new Error('서버 응답을 처리하는 중 오류가 발생했습니다.');
        }
    }

    if (!res.ok) {
        throw new Error(parsed?.error || defaultErrorMsg);
    }

    return parsed;
}

/**
 * 이미지 URL(data URL 또는 Object URL)을 캔버스로 리사이즈 및 WebP/JPEG 고화질 압축
 */
function renderCompressedImageDataUrl(
    imgSrc: string,
    maxDimension = 1600,
    quality = 0.84
): Promise<string> {
    return new Promise((resolve, reject) => {
        const img = new window.Image();
        img.onload = () => {
            try {
                let width = img.naturalWidth || img.width;
                let height = img.naturalHeight || img.height;

                if (width > maxDimension || height > maxDimension) {
                    if (width >= height) {
                        height = Math.round((height * maxDimension) / width);
                        width = maxDimension;
                    } else {
                        width = Math.round((width * maxDimension) / height);
                        height = maxDimension;
                    }
                }

                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, width);
                canvas.height = Math.max(1, height);
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve(imgSrc);
                    return;
                }

                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

                // 투명도를 유지하면서 압축률이 뛰어난 WebP 우선 시도
                const webpUrl = canvas.toDataURL('image/webp', quality);
                if (webpUrl.startsWith('data:image/webp')) {
                    resolve(webpUrl);
                    return;
                }

                // 구형 브라우저 폴백: 흰색 배경 후 JPEG 변환
                const jpgCanvas = document.createElement('canvas');
                jpgCanvas.width = canvas.width;
                jpgCanvas.height = canvas.height;
                const jpgCtx = jpgCanvas.getContext('2d');
                if (jpgCtx) {
                    jpgCtx.fillStyle = '#ffffff';
                    jpgCtx.fillRect(0, 0, jpgCanvas.width, jpgCanvas.height);
                    jpgCtx.drawImage(img, 0, 0, jpgCanvas.width, jpgCanvas.height);
                    resolve(jpgCanvas.toDataURL('image/jpeg', quality));
                } else {
                    resolve(imgSrc);
                }
            } catch (e) {
                reject(e);
            }
        };
        img.onerror = () => reject(new Error('이미지 파일을 읽을 수 없습니다.'));
        img.src = imgSrc;
    });
}

async function compressImageFileToDataUrl(
    file: File,
    maxDimension = 1600,
    quality = 0.84
): Promise<string> {
    // 2MB 미만의 GIF는 애니메이션 유지를 위해 원본 Data URL 사용
    if (file.type === 'image/gif' && file.size < 2 * 1024 * 1024) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('파일 읽기에 실패했습니다.'));
            reader.readAsDataURL(file);
        });
    }

    const objectUrl = URL.createObjectURL(file);
    try {
        return await renderCompressedImageDataUrl(objectUrl, maxDimension, quality);
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
}

/**
 * 첨부파일에 대용량 이미지(1.4MB 초과)가 들어온 경우 업로드 전 자동 압축
 */
async function optimizeAttachmentFile(file: File): Promise<File> {
    const isCompressibleImage = /^image\/(png|jpe?g|webp)$/i.test(file.type);
    if (!isCompressibleImage || file.size <= 1.4 * 1024 * 1024) {
        return file;
    }

    try {
        const dataUrl = await compressImageFileToDataUrl(file, 1800, 0.84);
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const ext = blob.type === 'image/webp' ? '.webp' : '.jpg';
        const baseName = file.name.replace(/\.[^.]+$/, '');
        return new File([blob], `${baseName}${ext}`, { type: blob.type });
    } catch {
        return file;
    }
}

/**
 * 복사·붙여넣기나 드래그앤드롭으로 본문에 삽입된 대용량 base64 이미지를 제출 전 자동 최적화
 */
async function optimizeEmbeddedImagesInHtml(
    html: string,
    maxDimension = 1600,
    quality = 0.82
): Promise<string> {
    const imgDataUrlRegex = /src="(data:image\/(?:png|jpe?g|webp|bmp);base64,[^"]+)"/gi;
    const matches = Array.from(html.matchAll(imgDataUrlRegex));
    if (matches.length === 0) return html;

    let updatedHtml = html;
    for (const match of matches) {
        const originalDataUrl = match[1];
        // 약 220KB 이하의 이미지는 재압축 생략
        if (originalDataUrl.length < 300_000) continue;

        try {
            const compressed = await renderCompressedImageDataUrl(
                originalDataUrl,
                maxDimension,
                quality
            );
            if (compressed && compressed.length < originalDataUrl.length) {
                updatedHtml = updatedHtml.replace(originalDataUrl, compressed);
            }
        } catch {
            // 개별 이미지 변환 실패 시 원본 유지
        }
    }

    return updatedHtml;
}

export default function NoticeForm({ initialData, isEdit = false }: NoticeFormProps) {
    const router = useRouter();

    const [title, setTitle] = useState(initialData?.title || '');
    const [content, setContent] = useState(initialData?.content || '');
    const [isImportant, setIsImportant] = useState(initialData?.isImportant || false);
    const [externalLink, setExternalLink] = useState(initialData?.externalLink || '');

    // Attachments State
    const [existingAttachments, setExistingAttachments] = useState<
        { id: string; name: string; url: string }[]
    >(initialData?.attachments || []);
    const [newFiles, setNewFiles] = useState<File[]>([]);

    const [loading, setLoading] = useState(false);
    const [optimizingImages, setOptimizingImages] = useState(false);
    const [error, setError] = useState('');

    // React Quill Modules with custom image compression handler
    const modules = useMemo(
        () => ({
            toolbar: {
                container: [
                    [{ header: [1, 2, 3, 4, 5, 6, false] }],
                    [{ font: [] }],
                    ['bold', 'italic', 'underline', 'strike'],
                    [{ color: [] }, { background: [] }],
                    [{ list: 'ordered' }, { list: 'bullet' }],
                    [{ align: [] }],
                    ['link', 'image', 'video'],
                    ['clean']
                ],
                handlers: {
                    image: function (this: any) {
                        const quill = this?.quill;
                        const input = document.createElement('input');
                        input.setAttribute('type', 'file');
                        input.setAttribute('accept', 'image/*');
                        input.setAttribute('multiple', 'multiple');

                        input.onchange = async () => {
                            const files = input.files ? Array.from(input.files) : [];
                            if (files.length === 0) return;

                            setError('');
                            setOptimizingImages(true);
                            try {
                                for (const file of files) {
                                    const compressedDataUrl = await compressImageFileToDataUrl(
                                        file,
                                        1600,
                                        0.84
                                    );
                                    if (quill) {
                                        const range = quill.getSelection(true);
                                        const insertIdx = range ? range.index : quill.getLength();
                                        quill.insertEmbed(
                                            insertIdx,
                                            'image',
                                            compressedDataUrl,
                                            'user'
                                        );
                                        quill.setSelection(insertIdx + 1);
                                    } else {
                                        setContent(
                                            (prev) => `${prev}<p><img src="${compressedDataUrl}" /></p>`
                                        );
                                    }
                                }
                            } catch (err: any) {
                                setError(
                                    err?.message || '이미지를 에디터에 삽입하는 중 오류가 발생했습니다.'
                                );
                            } finally {
                                setOptimizingImages(false);
                            }
                        };

                        input.click();
                    }
                }
            }
        }),
        []
    );

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!title.trim()) {
            setError('제목을 입력해주세요.');
            return;
        }

        if (!content.trim() || content === '<p><br></p>') {
            setError('내용을 입력해주세요.');
            return;
        }

        setLoading(true);

        try {
            let finalAttachments: { name: string; url: string }[] = [...existingAttachments];

            // 1. 첨부파일 업로드 (대용량 이미지는 자동 최적화 후 개별/통합 전송)
            if (newFiles.length > 0) {
                const optimizedFiles: File[] = [];
                for (const rawFile of newFiles) {
                    const opt = await optimizeAttachmentFile(rawFile);
                    if (opt.size > 4.2 * 1024 * 1024) {
                        throw new Error(
                            `첨부파일 "${rawFile.name}"의 용량(${(opt.size / 1024 / 1024).toFixed(
                                1
                            )}MB)이 서버 전송 한도(4.2MB)를 초과합니다. 압축하거나 외부 링크로 첨부해 주세요.`
                        );
                    }
                    optimizedFiles.push(opt);
                }

                // 여러 파일 합산 시 4MB 초과 방지를 위해 파일별로 안전하게 업로드
                for (const file of optimizedFiles) {
                    const formData = new FormData();
                    formData.append('files', file);

                    const uploadRes = await fetch('/api/upload', {
                        method: 'POST',
                        body: formData
                    });

                    const uploadedData = await parseJsonResponseSafe(
                        uploadRes,
                        '첨부파일 업로드에 실패했습니다.'
                    );
                    if (Array.isArray(uploadedData?.files)) {
                        finalAttachments = [...finalAttachments, ...uploadedData.files];
                    }
                }
            }

            // 2. 본문 내 붙여넣기/드래그된 대용량 이미지 자동 압축
            let optimizedContent = await optimizeEmbeddedImagesInHtml(content, 1600, 0.82);
            if (optimizedContent.length > 3_400_000) {
                optimizedContent = await optimizeEmbeddedImagesInHtml(optimizedContent, 1280, 0.7);
            }

            // 3. 공지사항 본문 저장
            const url = isEdit ? `/api/notices/${initialData?.id}` : '/api/notices';
            const method = isEdit ? 'PUT' : 'POST';

            const res = await fetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    title,
                    content: optimizedContent,
                    isImportant,
                    externalLink,
                    attachments: finalAttachments
                })
            });

            const data = await parseJsonResponseSafe(res, '공지사항 저장에 실패했습니다.');
            router.push(`/admin/notices/${isEdit ? data.id : ''}`);
            router.refresh();
        } catch (err: any) {
            setError(err.message || '저장 중 오류가 발생했습니다.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-6">
            {error && (
                <div className="bg-red-50 text-red-800 p-4 rounded-md flex items-center text-sm border border-red-200">
                    <AlertCircle className="w-5 h-5 mr-2 shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            <div className="space-y-1">
                <label className="text-sm font-medium text-slate-900">
                    제목 <span className="text-red-500">*</span>
                </label>
                <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="block w-full bg-white text-black border-slate-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm py-2 px-3 border"
                    placeholder="공지사항 제목을 입력하세요"
                />
            </div>

            <div className="flex items-center">
                <input
                    id="isImportant"
                    name="isImportant"
                    type="checkbox"
                    checked={isImportant}
                    onChange={(e) => setIsImportant(e.target.checked)}
                    className="h-4 w-4 text-blue-600 focus:ring-blue-500 border-slate-300 rounded"
                />
                <label htmlFor="isImportant" className="ml-2 block text-sm text-slate-700 font-medium">
                    필독 공지로 상단에 고정
                </label>
            </div>

            <div className="space-y-1.5 pb-12">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="text-sm font-medium text-slate-900">
                        내용 <span className="text-red-500">*</span>
                    </label>
                    <span className="text-xs text-slate-500 flex items-center gap-1">
                        <ImageIcon className="w-3.5 h-3.5 text-blue-600" />
                        {optimizingImages
                            ? '고화질 이미지를 웹 최적화 크기로 변환 중...'
                            : '고용량 포스터·사진 첨부 시 선명도를 유지하며 자동 용량 최적화됩니다.'}
                    </span>
                </div>
                <div className="bg-white rounded-md border border-slate-300 text-slate-900 overflow-hidden">
                    <ReactQuill
                        theme="snow"
                        value={content}
                        onChange={setContent}
                        modules={modules}
                        className="min-h-[400px]"
                    />
                </div>
            </div>

            {/* External Link Section */}
            <div className="space-y-1">
                <label className="text-sm font-medium text-slate-900 flex items-center gap-2">
                    <LinkIcon className="w-4 h-4 text-slate-500" />
                    외부 링크 (선택사항)
                </label>
                <input
                    type="text"
                    value={externalLink}
                    onChange={(e) => setExternalLink(e.target.value)}
                    className="block w-full bg-white text-black border-slate-300 rounded-md shadow-sm focus:ring-blue-500 focus:border-blue-500 sm:text-sm py-2 px-3 border"
                    placeholder="example.com/link (https:// 생략 가능)"
                />
            </div>

            {/* Attachments Section */}
            <div className="space-y-3 pt-6">
                <label className="text-sm font-medium text-slate-900 flex items-center gap-2">
                    <Paperclip className="w-4 h-4" />
                    첨부파일 (최대 2개)
                </label>

                {/* Existing Attachments */}
                {existingAttachments.length > 0 && (
                    <ul className="space-y-2">
                        {existingAttachments.map((att, idx) => (
                            <li
                                key={att.id}
                                className="flex items-center justify-between text-sm py-2 px-3 bg-slate-50 border border-slate-200 rounded-md"
                            >
                                <span className="text-slate-700 truncate">{att.name}</span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setExistingAttachments((prev) =>
                                            prev.filter((_, i) => i !== idx)
                                        )
                                    }
                                    className="text-slate-400 hover:text-red-500"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                {/* New Attachments */}
                {newFiles.length > 0 && (
                    <ul className="space-y-2">
                        {newFiles.map((file, idx) => (
                            <li
                                key={idx}
                                className="flex items-center justify-between text-sm py-2 px-3 bg-blue-50 border border-blue-200 text-blue-700 rounded-md"
                            >
                                <span className="truncate">{file.name} (새 파일)</span>
                                <button
                                    type="button"
                                    onClick={() =>
                                        setNewFiles((prev) => prev.filter((_, i) => i !== idx))
                                    }
                                    className="text-blue-400 hover:text-red-500"
                                >
                                    <X className="w-4 h-4" />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                {/* File Input */}
                {existingAttachments.length + newFiles.length < 2 && (
                    <div>
                        <input
                            type="file"
                            multiple
                            accept="*/*"
                            onChange={(e) => {
                                if (e.target.files) {
                                    const selected = Array.from(e.target.files);
                                    const totalCount =
                                        existingAttachments.length +
                                        newFiles.length +
                                        selected.length;

                                    if (totalCount > 2) {
                                        setError('파일은 총 2개까지만 첨부할 수 있습니다.');
                                    } else {
                                        setNewFiles((prev) => [...prev, ...selected]);
                                        setError('');
                                    }
                                }
                                e.target.value = '';
                            }}
                            className="block w-full text-sm text-slate-500
                                file:mr-4 file:py-2 file:px-4
                                file:rounded-md file:border-0
                                file:text-sm file:font-semibold
                                file:bg-blue-50 file:text-blue-700
                                hover:file:bg-blue-100 cursor-pointer"
                        />
                    </div>
                )}
            </div>

            <div className="flex justify-end pt-4 mt-8 border-t border-slate-200 gap-3">
                <button
                    type="button"
                    onClick={() => router.back()}
                    className="px-4 py-2 border border-slate-300 rounded-md shadow-sm text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                >
                    취소
                </button>
                <button
                    type="submit"
                    disabled={loading || optimizingImages}
                    className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500 disabled:opacity-50"
                >
                    <Save className="w-4 h-4 mr-2" />
                    {loading
                        ? '저장 중...'
                        : optimizingImages
                        ? '이미지 처리 중...'
                        : isEdit
                        ? '수정 완료'
                        : '등록 완료'}
                </button>
            </div>
        </form>
    );
}
