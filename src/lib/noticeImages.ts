export interface NoticeImageItem {
    src: string;
    alt: string;
}

interface AttachmentLike {
    name: string;
    url: string;
}

const IMAGE_EXT_REGEX = /\.(jpeg|jpg|gif|png|webp|svg|bmp|avif)(\?.*)?$/i;

export function isImageAttachment(att: AttachmentLike): boolean {
    if (!att?.url) return false;
    return (
        att.url.startsWith("data:image/") ||
        IMAGE_EXT_REGEX.test(att.url) ||
        IMAGE_EXT_REGEX.test(att.name || "")
    );
}

/**
 * 공지사항 본문(HTML) 및 첨부파일에서 모든 이미지를 순서대로 추출 (중복 제거)
 */
export function extractNoticeImages(
    content: string,
    attachments: AttachmentLike[] = [],
    fallbackAlt = "공지사항 이미지"
): NoticeImageItem[] {
    const images: NoticeImageItem[] = [];
    const seen = new Set<string>();

    const addImage = (src: string, alt?: string) => {
        const trimmed = src.trim();
        if (!trimmed || seen.has(trimmed)) return;
        seen.add(trimmed);
        images.push({
            src: trimmed,
            alt: alt?.trim() || fallbackAlt,
        });
    };

    // 1. 본문 HTML 내 <img> 태그 추출
    if (content) {
        const imgTagRegex = /<img\b[^>]*>/gi;
        const srcRegex = /\bsrc\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/i;
        const altRegex = /\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i;

        let match: RegExpExecArray | null;
        while ((match = imgTagRegex.exec(content)) !== null) {
            const tag = match[0];
            const srcMatch = tag.match(srcRegex);
            const src = srcMatch?.[1] || srcMatch?.[2] || srcMatch?.[3];
            if (src) {
                const altMatch = tag.match(altRegex);
                const alt = altMatch?.[1] || altMatch?.[2] || fallbackAlt;
                addImage(src, alt);
            }
        }
    }

    // 2. 첨부파일 중 이미지 파일 추출
    for (const att of attachments) {
        if (isImageAttachment(att)) {
            addImage(att.url, att.name || fallbackAlt);
        }
    }

    return images;
}

/**
 * 슬라이더로 추출된 <img> 태그를 본문 HTML에서 제거하고, 그로 인해 비어 버린 <p> 태그를 정리
 */
export function stripImagesFromNoticeHtml(html: string): string {
    if (!html) return "";
    return html
        .replace(/<img\b[^>]*>/gi, "")
        .replace(/<p[^>]*>\s*(?:<br\s*\/?>|\u00a0|&nbsp;|\s)*<\/p>/gi, "")
        .trim();
}
