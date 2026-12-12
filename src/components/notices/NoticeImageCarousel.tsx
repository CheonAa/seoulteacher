"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Pause, Play, Maximize2, X } from "lucide-react";
import type { NoticeImageItem } from "@/lib/noticeImages";

interface NoticeImageCarouselProps {
    images: NoticeImageItem[];
    variant?: "card" | "detail";
    /** 카드 모드에서 이미지 클릭 시 이동할 링크 */
    href?: string;
    /** 필독 배지 표시 (카드 모드용) */
    isImportant?: boolean;
    /** 자동 슬라이드 여부 (이미지가 2장 이상일 때만 동작) */
    autoPlay?: boolean;
    /** 자동 슬라이드 간격 (ms) */
    intervalMs?: number;
}

export default function NoticeImageCarousel({
    images,
    variant = "detail",
    href,
    isImportant = false,
    autoPlay = true,
    intervalMs = 4500,
}: NoticeImageCarouselProps) {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isPlaying, setIsPlaying] = useState(autoPlay);
    const [isHovered, setIsHovered] = useState(false);
    const [lightboxOpen, setLightboxOpen] = useState(false);
    const touchStartX = useRef<number | null>(null);

    const total = images.length;
    const isMulti = total > 1;

    const goNext = useCallback(() => {
        if (!isMulti) return;
        setCurrentIndex((prev) => (prev + 1) % total);
    }, [isMulti, total]);

    const goPrev = useCallback(() => {
        if (!isMulti) return;
        setCurrentIndex((prev) => (prev - 1 + total) % total);
    }, [isMulti, total]);

    // 자동 슬라이드 (마우스 오버 또는 라이트박스 열림 시 일시정지)
    useEffect(() => {
        if (!isMulti || !isPlaying || isHovered || lightboxOpen) return;
        const timer = setInterval(goNext, intervalMs);
        return () => clearInterval(timer);
    }, [isMulti, isPlaying, isHovered, lightboxOpen, intervalMs, goNext]);

    // 상세 페이지 및 라이트박스 키보드 좌/우/ESC 지원
    useEffect(() => {
        if (variant !== "detail" && !lightboxOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape" && lightboxOpen) {
                setLightboxOpen(false);
            } else if (e.key === "ArrowRight" && isMulti) {
                goNext();
            } else if (e.key === "ArrowLeft" && isMulti) {
                goPrev();
            }
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [variant, lightboxOpen, isMulti, goNext, goPrev]);

    if (total === 0) return null;

    const handleTouchStart = (e: React.TouchEvent) => {
        touchStartX.current = e.touches[0]?.clientX ?? null;
    };

    const handleTouchEnd = (e: React.TouchEvent) => {
        if (touchStartX.current === null || !isMulti) return;
        const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
        const diff = touchStartX.current - endX;
        if (Math.abs(diff) > 40) {
            if (diff > 0) goNext();
            else goPrev();
        }
        touchStartX.current = null;
    };

    const stopNavEvent = (e: React.MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
    };

    const isCard = variant === "card";
    const stageHeightClass = isCard
        ? "h-[320px] md:h-[480px]"
        : "h-[320px] sm:h-[460px] md:h-[540px]";

    return (
        <div className={isCard ? "relative" : "space-y-3"}>
            {/* 메인 슬라이드 스테이지 */}
            <div
                className={`relative overflow-hidden bg-slate-50 select-none ${
                    isCard
                        ? "border-b border-slate-100"
                        : "rounded-xl border border-slate-200 shadow-inner"
                } ${stageHeightClass}`}
                onMouseEnter={() => setIsHovered(true)}
                onMouseLeave={() => setIsHovered(false)}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
            >
                {/* 슬라이드 트랙 */}
                <div
                    className="flex h-full w-full transition-transform duration-500 ease-out"
                    style={{ transform: `translateX(-${currentIndex * 100}%)` }}
                >
                    {images.map((img, idx) => {
                        const slideImg = (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                                src={img.src}
                                alt={img.alt}
                                className={`max-w-full max-h-full object-contain transition-transform duration-500 ease-out ${
                                    isCard ? "group-hover:scale-[1.01]" : "cursor-zoom-in"
                                }`}
                                onClick={
                                    !isCard
                                        ? () => setLightboxOpen(true)
                                        : undefined
                                }
                            />
                        );

                        return (
                            <div
                                key={`${img.src.slice(0, 48)}-${idx}`}
                                className="w-full h-full flex-shrink-0 flex items-center justify-center p-2"
                            >
                                {isCard && href ? (
                                    <Link
                                        href={href}
                                        className="w-full h-full flex items-center justify-center"
                                    >
                                        {slideImg}
                                    </Link>
                                ) : (
                                    slideImg
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* 필독 배지 (카드 모드) */}
                {isCard && isImportant && (
                    <span className="absolute top-4 left-4 z-10 inline-flex bg-red-600 text-white text-[11px] font-black px-2.5 py-1 rounded-md shadow-md uppercase tracking-wider pointer-events-none">
                        필독
                    </span>
                )}

                {/* 우측 상단 카운터 & 컨트롤 */}
                {(isMulti || !isCard) && (
                    <div className="absolute top-3 right-3 z-10 flex items-center gap-1.5">
                        {isMulti && (
                            <>
                                <button
                                    type="button"
                                    onClick={(e) => {
                                        stopNavEvent(e);
                                        setIsPlaying((prev) => !prev);
                                    }}
                                    title={isPlaying ? "자동 슬라이드 일시정지" : "자동 슬라이드 재생"}
                                    aria-label={isPlaying ? "자동 슬라이드 일시정지" : "자동 슬라이드 재생"}
                                    className="w-7 h-7 rounded-full bg-slate-900/60 hover:bg-slate-900/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                                >
                                    {isPlaying ? (
                                        <Pause className="w-3.5 h-3.5" />
                                    ) : (
                                        <Play className="w-3.5 h-3.5 ml-0.5" />
                                    )}
                                </button>
                                <span className="bg-slate-900/65 text-white text-xs font-bold px-2.5 py-1 rounded-full backdrop-blur-sm tabular-nums">
                                    {currentIndex + 1} / {total}
                                </span>
                            </>
                        )}
                        {!isCard && (
                            <button
                                type="button"
                                onClick={() => setLightboxOpen(true)}
                                title="크게 보기"
                                aria-label="이미지 크게 보기"
                                className="w-7 h-7 rounded-full bg-slate-900/60 hover:bg-slate-900/80 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                            >
                                <Maximize2 className="w-3.5 h-3.5" />
                            </button>
                        )}
                    </div>
                )}

                {/* 좌/우 화살표 */}
                {isMulti && (
                    <>
                        <button
                            type="button"
                            onClick={(e) => {
                                stopNavEvent(e);
                                goPrev();
                            }}
                            aria-label="이전 이미지"
                            className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/85 hover:bg-white text-slate-800 shadow-md border border-slate-200/80 flex items-center justify-center transition-all hover:scale-105"
                        >
                            <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                            type="button"
                            onClick={(e) => {
                                stopNavEvent(e);
                                goNext();
                            }}
                            aria-label="다음 이미지"
                            className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-9 h-9 rounded-full bg-white/85 hover:bg-white text-slate-800 shadow-md border border-slate-200/80 flex items-center justify-center transition-all hover:scale-105"
                        >
                            <ChevronRight className="w-5 h-5" />
                        </button>
                    </>
                )}

                {/* 하단 도트 인디케이터 */}
                {isMulti && (
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 bg-slate-900/45 px-2.5 py-1.5 rounded-full backdrop-blur-sm">
                        {images.map((_, idx) => (
                            <button
                                key={idx}
                                type="button"
                                onClick={(e) => {
                                    stopNavEvent(e);
                                    setCurrentIndex(idx);
                                }}
                                aria-label={`${idx + 1}번 이미지로 이동`}
                                className={`h-2 rounded-full transition-all ${
                                    idx === currentIndex
                                        ? "w-5 bg-white"
                                        : "w-2 bg-white/55 hover:bg-white/80"
                                }`}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* 상세 페이지용 썸네일 스트립 (2장 이상일 때) */}
            {!isCard && isMulti && (
                <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {images.map((img, idx) => (
                        <button
                            key={`thumb-${idx}`}
                            type="button"
                            onClick={() => setCurrentIndex(idx)}
                            className={`relative w-16 h-16 sm:w-20 sm:h-20 flex-shrink-0 rounded-lg overflow-hidden border-2 transition-all bg-slate-100 ${
                                idx === currentIndex
                                    ? "border-blue-600 ring-2 ring-blue-200"
                                    : "border-slate-200 opacity-70 hover:opacity-100"
                            }`}
                        >
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={img.src}
                                alt={`${img.alt} (${idx + 1})`}
                                className="w-full h-full object-cover"
                            />
                        </button>
                    ))}
                </div>
            )}

            {/* 전체화면 라이트박스 (상세 페이지) */}
            {!isCard && lightboxOpen && (
                <div
                    className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-4"
                    onClick={() => setLightboxOpen(false)}
                >
                    <button
                        type="button"
                        onClick={() => setLightboxOpen(false)}
                        aria-label="닫기"
                        className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                    >
                        <X className="w-6 h-6" />
                    </button>

                    {isMulti && (
                        <>
                            <span className="absolute top-5 left-1/2 -translate-x-1/2 z-20 bg-white/15 text-white text-sm font-bold px-3.5 py-1 rounded-full tabular-nums">
                                {currentIndex + 1} / {total}
                            </span>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goPrev();
                                }}
                                aria-label="이전 이미지"
                                className="absolute left-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                            >
                                <ChevronLeft className="w-6 h-6" />
                            </button>
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    goNext();
                                }}
                                aria-label="다음 이미지"
                                className="absolute right-4 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors"
                            >
                                <ChevronRight className="w-6 h-6" />
                            </button>
                        </>
                    )}

                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                        src={images[currentIndex].src}
                        alt={images[currentIndex].alt}
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-[92vw] max-h-[86vh] object-contain rounded-lg shadow-2xl"
                    />
                </div>
            )}
        </div>
    );
}
